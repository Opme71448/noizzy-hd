import { supabase } from './auth.js';

const $ = (id) => document.getElementById(id);
let me = null, username = null, activePrivate = null, activePrivateName = null;
let globalChannel = null, privateChannel = null, roomChannel = null, roomId = null, localStream = null, screenStream = null, muted = false;
const peers = new Map(), seen = new Set();
const escapeHTML = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function status(id, msg, error=false){const el=$(id);if(el){el.textContent=msg;el.style.color=error?'#ff9aab':'';}}
function report(category, reported=null){const details=prompt('Tell us briefly what happened (do not include private information):');if(details===null)return;supabase.from('last_memory_reports').insert({reporter_id:me.id,reported_user_id:reported,category,details:details.slice(0,1000)}).then(({error})=>status('appStatus',error?'Could not send report. Try again.':'Report submitted. Thank you.',!!error));}
function addMessage(target,row){if(seen.has(row.id))return;seen.add(row.id);const el=$(target);if(!el)return;const item=document.createElement('div');item.className='msg'+(row.sender_id===me.id?' mine':'');item.innerHTML='<strong>'+escapeHTML(row.username||'Member')+'</strong><p>'+escapeHTML(row.body)+'</p>';el.appendChild(item);el.scrollTop=el.scrollHeight;}
async function loadGlobal(){const {data,error}=await supabase.from('last_memory_messages').select('id,sender_id,body,created_at').is('recipient_id',null).order('created_at',{ascending:true}).limit(100);if(error){status('globalStatus','Could not load messages. Refresh and try again.',true);return;}for(const row of data||[]){const {data:p}=await supabase.from('onlyfriends_profiles').select('username').eq('id',row.sender_id).maybeSingle();addMessage('globalMessages',{...row,username:p?.username||'Member'});}}
async function startGlobal(){if(globalChannel)return;await loadGlobal();globalChannel=supabase.channel('global-chat');globalChannel.on('postgres_changes',{event:'INSERT',schema:'public',table:'last_memory_messages',filter:'recipient_id=is.null'},async payload=>{const row=payload.new;const {data:p}=await supabase.from('onlyfriends_profiles').select('username').eq('id',row.sender_id).maybeSingle();addMessage('globalMessages',{...row,username:p?.username||'Member'});}).subscribe();}
async function sendMessage(recipient=null){
  const isPrivate = !!recipient;
  const input = $(isPrivate ? 'privateInput' : 'globalInput');
  const button = $(isPrivate ? 'privateSend' : 'globalSend');
  const statusId = isPrivate ? 'privateStatus' : 'globalStatus';
  const body = input.value.trim();
  if (!body || body.length > 500) return;

  button.disabled = true;
  status(statusId, 'Sending…');
  try {
    const { data, error } = await supabase
      .from('last_memory_messages')
      .insert({ sender_id: me.id, recipient_id: recipient, body })
      .select('id,sender_id,body,created_at')
      .single();
    if (error) throw error;

    input.value = '';
    addMessage(isPrivate ? 'privateMessages' : 'globalMessages', {
      ...data,
      username
    });
    status(statusId, 'Message sent.');
  } catch (error) {
    status(statusId, 'Message not sent: ' + (error?.message || 'Please try again.'), true);
    console.error('Last Memory message send failed:', error);
  } finally {
    button.disabled = false;
  }
}
async function findUser(){const name=$('targetUsername').value.trim();if(!/^[a-zA-Z0-9_]{3,20}$/.test(name)){status('privateStatus','Enter an exact username (3–20 letters, numbers or _).',true);return;}status('privateStatus','Looking…');const {data,error}=await supabase.rpc('find_last_memory_user',{p_username:name});if(error||!data?.length){status('privateStatus','No account found with that username.',true);return;}const person=data[0];if(person.user_id===me.id){status('privateStatus','That is your own account.');return;}const {data:blocks}=await supabase.from('last_memory_blocks').select('blocked_id').or('and(blocker_id.eq.'+me.id+',blocked_id.eq.'+person.user_id+'),and(blocker_id.eq.'+person.user_id+',blocked_id.eq.'+me.id+')');if(blocks?.length){status('privateStatus','Private chat unavailable because one account has blocked the other.',true);return;}activePrivate=person.user_id;activePrivateName=person.username;$('privateHeading').textContent='@'+person.username;$('privateChat').classList.remove('hidden');$('privateMessages').innerHTML='';status('privateStatus','Private chat opened.');await loadPrivate();if(privateChannel)await supabase.removeChannel(privateChannel);privateChannel=supabase.channel('dm:'+ [me.id,activePrivate].sort().join(':'),{config:{private:true}});privateChannel.on('postgres_changes',{event:'INSERT',schema:'public',table:'last_memory_messages'},async p=>{const m=p.new;if((m.sender_id===me.id&&m.recipient_id===activePrivate)||(m.sender_id===activePrivate&&m.recipient_id===me.id)){const {data:u}=await supabase.from('onlyfriends_profiles').select('username').eq('id',m.sender_id).maybeSingle();addMessage('privateMessages',{...m,username:u?.username||'Member'});}}).subscribe();}
async function loadPrivate(){const {data,error}=await supabase.from('last_memory_messages').select('id,sender_id,recipient_id,body,created_at').or('and(sender_id.eq.'+me.id+',recipient_id.eq.'+activePrivate+'),and(sender_id.eq.'+activePrivate+',recipient_id.eq.'+me.id+')').order('created_at',{ascending:true}).limit(100);if(error){status('privateStatus','Could not load private messages.',true);return;}for(const m of data||[]){const {data:u}=await supabase.from('onlyfriends_profiles').select('username').eq('id',m.sender_id).maybeSingle();addMessage('privateMessages',{...m,username:u?.username||'Member'});}}
async function blockCurrent(){if(!activePrivate)return;if(!confirm('Block @'+activePrivateName+'? They will not be able to start a private chat with you.'))return;const {error}=await supabase.from('last_memory_blocks').insert({blocker_id:me.id,blocked_id:activePrivate});status('privateStatus',error?'Could not block this account.':'Account blocked. Private chat closed.',!!error);if(!error){$('privateChat').classList.add('hidden');activePrivate=null;}}
async function loadRooms(){const {data,error}=await supabase.from('last_memory_voice_rooms').select('id,name,description').order('name');if(error){$('roomGrid').textContent='Could not load voice rooms.';return;}$('roomGrid').innerHTML='';for(const r of data||[]){const card=document.createElement('div');card.className='roomcard';card.innerHTML='<div class="eyebrow">VOICE ROOM</div><h3>'+escapeHTML(r.name)+'</h3><p>'+escapeHTML(r.description)+'</p><button class="primary">Join room</button>';card.querySelector('button').addEventListener('click',()=>joinRoom(r));$('roomGrid').appendChild(card);}}
function sendSignal(to,kind,data){if(roomChannel)roomChannel.send({type:'broadcast',event:'signal',payload:{from:me.id,to,kind,data}});}
function closePeer(id){const pc=peers.get(id);if(pc){pc.close();peers.delete(id);}}
function peerConnection(id){if(peers.has(id))return peers.get(id);const pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]});for(const track of localStream.getTracks())pc.addTrack(track,localStream);if(screenStream)for(const track of screenStream.getVideoTracks())pc.addTrack(track,screenStream);pc.onicecandidate=e=>{if(e.candidate)sendSignal(id,'ice',e.candidate);};pc.ontrack=e=>{const stream=e.streams[0];if(e.track.kind==='video'){let video=document.getElementById('screen-'+id);if(!video){video=document.createElement('video');video.id='screen-'+id;video.autoplay=true;video.playsInline=true;video.controls=false;video.className='shared-screen';$('screenGallery')?.appendChild(video);}video.srcObject=stream;$('screenGallery')?.classList.remove('hidden');}else{let audio=document.getElementById('audio-'+id);if(!audio){audio=document.createElement('audio');audio.id='audio-'+id;audio.autoplay=true;audio.playsInline=true;document.body.appendChild(audio);}audio.srcObject=stream;}};pc.onconnectionstatechange=()=>{if(['failed','closed'].includes(pc.connectionState))closePeer(id);};peers.set(id,pc);return pc;}
async function offerPeer(id){if(!localStream||peers.has(id)||me.id.localeCompare(id)>0)return;const pc=peerConnection(id);const offer=await pc.createOffer();await pc.setLocalDescription(offer);sendSignal(id,'offer',offer);}
async function handleSignal(p){if(p.to!==me.id||!p.from||p.from===me.id)return;try{if(p.kind==='offer'){let pc=peerConnection(p.from);await pc.setRemoteDescription(p.data);const answer=await pc.createAnswer();await pc.setLocalDescription(answer);sendSignal(p.from,'answer',answer);}else if(p.kind==='answer'){const pc=peers.get(p.from);if(pc)await pc.setRemoteDescription(p.data);}else if(p.kind==='ice'){const pc=peers.get(p.from);if(pc&&p.data)await pc.addIceCandidate(p.data);}}catch(e){console.warn('Voice connection negotiation failed',e);}}
async function renegotiatePeer(id){const pc=peers.get(id);if(!pc||!roomChannel)return;try{const offer=await pc.createOffer();await pc.setLocalDescription(offer);sendSignal(id,'offer',offer);}catch(e){console.warn('Screen share negotiation failed',e);}}
async function startScreenShare(){
  if(!roomChannel||!localStream)return;
  if(!navigator.mediaDevices?.getDisplayMedia){status('voiceStatus','Screen sharing is not supported by this browser. Try desktop Chrome or Edge.',true);return;}
  try{
    screenStream=await navigator.mediaDevices.getDisplayMedia({video:{frameRate:15},audio:false});
    const track=screenStream.getVideoTracks()[0];
    if(!track)throw new Error('No screen video track was provided.');
    let preview=$('localScreen');preview.srcObject=screenStream;preview.classList.remove('hidden');$('screenGallery').classList.remove('hidden');
    track.addEventListener('ended',stopScreenShare,{once:true});
    for(const id of peers.keys()){const pc=peers.get(id);pc.addTrack(track,screenStream);await renegotiatePeer(id);}
    $('shareScreen').classList.add('hidden');$('stopScreen').classList.remove('hidden');
    status('voiceStatus','You are sharing your screen.');
  }catch(e){if(screenStream){screenStream.getTracks().forEach(t=>t.stop());screenStream=null;}status('voiceStatus',e?.name==='NotAllowedError'?'Screen sharing cancelled.':(e?.message||'Could not start screen sharing.'),true);}
}
async function stopScreenShare(){
  if(!screenStream)return;
  const old=screenStream;screenStream=null;
  for(const [id,pc] of peers){for(const sender of pc.getSenders()){if(sender.track&&old.getTracks().includes(sender.track))pc.removeTrack(sender);}await renegotiatePeer(id);}
  old.getTracks().forEach(t=>t.stop());
  const preview=$('localScreen');if(preview){preview.srcObject=null;preview.classList.add('hidden');}
  $('shareScreen')?.classList.remove('hidden');$('stopScreen')?.classList.add('hidden');
  status('voiceStatus','Screen sharing stopped.');
}
async function joinRoom(room){if(roomChannel)await leaveRoom();status('voiceStatus','Requesting microphone permission…');try{localStream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});}catch(e){status('voiceStatus','Microphone permission was not granted. You can still use text chat.',true);return;}roomId=room.id;muted=false;$('muteVoice').textContent='Mute mic';$('voiceRoomName').textContent=room.name;$('voiceActive').classList.remove('hidden');$('screenGallery').classList.add('hidden');status('voiceState','Connecting…');roomChannel=supabase.channel('room:'+room.id,{config:{private:true,presence:{key:me.id}}});roomChannel.on('presence',{event:'sync'},async()=>{const state=roomChannel.presenceState();const ids=Object.keys(state).filter(id=>id!==me.id);const names=Object.values(state).flat().map(p=>p.username).filter(Boolean);$('voicePeople').textContent=names.length?'In this room: '+names.join(', '):'You are the first person here.';for(const id of ids)await offerPeer(id);}).on('presence',{event:'join'},async({key})=>{if(key!==me.id)await offerPeer(key);}).on('presence',{event:'leave'},({key})=>{closePeer(key);document.getElementById('audio-'+key)?.remove();document.getElementById('screen-'+key)?.remove();}).on('broadcast',{event:'signal'},({payload})=>handleSignal(payload));const result=await roomChannel.subscribe(async state=>{if(state==='SUBSCRIBED'){await roomChannel.track({username,joined_at:new Date().toISOString()});status('voiceState','Connected · mic on');status('voiceStatus','');}else if(state==='CHANNEL_ERROR'||state==='TIMED_OUT'){status('voiceState','Connection failed',true);}});}
async function leaveRoom(){if(screenStream)await stopScreenShare();for(const id of [...peers.keys()]){sendSignal(id,'leave',{});closePeer(id);document.getElementById('audio-'+id)?.remove();}if(roomChannel){await roomChannel.untrack();await supabase.removeChannel(roomChannel);roomChannel=null;}if(localStream){localStream.getTracks().forEach(t=>t.stop());localStream=null;}roomId=null;$('voiceActive').classList.add('hidden');status('voiceStatus','You left the voice room.');}
async function boot(user,name){if(me?.id===user.id){username=name;return;}me=user;username=name;$('app').classList.remove('hidden');$('openAccount').classList.add('hidden');$('helloUser').textContent='Signed in as @'+name;await startGlobal();await loadRooms();}
document.addEventListener('DOMContentLoaded',()=>{document.querySelectorAll('[data-view]').forEach(btn=>btn.addEventListener('click',()=>{document.querySelectorAll('[data-view]').forEach(x=>x.classList.toggle('active',x===btn));['global','private','voice'].forEach(v=>$(v+'View').classList.toggle('hidden',v!==btn.dataset.view));}));$('globalSend').onclick=()=>sendMessage();$('globalInput').addEventListener('keydown',e=>{if(e.key==='Enter')sendMessage();});$('findUser').onclick=findUser;$('privateSend').onclick=()=>sendMessage(activePrivate);$('privateInput').addEventListener('keydown',e=>{if(e.key==='Enter')sendMessage(activePrivate);});$('blockUser').onclick=blockCurrent;$('reportUser').onclick=()=>report('harassment',activePrivate);$('reportGlobal').onclick=()=>report('other');$('muteVoice').onclick=()=>{if(!localStream)return;muted=!muted;localStream.getAudioTracks().forEach(t=>t.enabled=!muted);$('muteVoice').textContent=muted?'Unmute mic':'Mute mic';status('voiceState',muted?'Muted':'Mic on');};$('leaveVoice').onclick=leaveRoom;$('shareScreen').onclick=startScreenShare;$('stopScreen').onclick=stopScreenShare;window.addEventListener('beforeunload',()=>{if(localStream)localStream.getTracks().forEach(t=>t.stop());});});
window.addEventListener('lastmemory:ready',e=>boot(e.detail.user,e.detail.username));
// auth.js may finish restoring a saved session before this module attaches
// its event listener. Recover the current account state in that case.
if (window.lastMemoryAccount?.user && window.lastMemoryAccount?.username) {
  boot(window.lastMemoryAccount.user, window.lastMemoryAccount.username)
    .catch(error => status('appStatus', 'Could not open the community. Refresh and try again.', true));
}
