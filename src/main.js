import {Input,ALL_FORMATS,BlobSource,Output,Mp4OutputFormat,BufferTarget,StreamTarget,Conversion,Quality,canEncodeVideo,canEncodeAudio} from 'mediabunny';
const $=id=>document.getElementById(id), video=$('video'), photo=$('photo'), file=$('file');
let activeConversion=null;
const ids=['sharp','denoise','bright','contrast','color','glow'];let url=null,raf=0,showingOriginal=false,mediaType='';
const defaults={sharp:15,denoise:0,bright:100,contrast:110,color:110,glow:10};
const presets={gaming:{sharp:35,denoise:0,bright:105,contrast:125,color:135,glow:5},natural:{sharp:18,denoise:0,bright:102,contrast:108,color:108,glow:0},soft:{sharp:10,denoise:1,bright:103,contrast:108,color:112,glow:8}};
$('preset').onchange=()=>{const p=presets[$('preset').value];if(!p)return;Object.entries(p).forEach(([k,v])=>$(k).value=v);showingOriginal=false;$('compare').textContent='Show original';update();setStatus('Preset applied. Fine-tune any slider you like.');};
ids.forEach(id=>$(id).addEventListener('input',()=>{$('preset').value='custom';}));
function filter(){const detail=Number($('sharp').value)*.12;return 'brightness('+ $('bright').value+'%) contrast('+(Number($('contrast').value)+detail)+'%) saturate('+ $('color').value+'%) blur('+ $('denoise').value+'px) drop-shadow(0 0 '+(Number($('glow').value)*.22)+'px rgba(171,132,255,'+(Number($('glow').value)/100*.55)+'))';}
function update(){ids.forEach(id=>$(id+'Val').textContent=$(id).value+(id==='bright'||id==='contrast'||id==='color'||id==='glow'?'%':''));video.style.filter='none';photo.style.filter=showingOriginal?'none':filter();}
ids.forEach(id=>$(id).addEventListener('input',update));
$('reset').onclick=()=>{ids.forEach(id=>$(id).value=defaults[id]);$('preset').value='custom';showingOriginal=false;$('compare').textContent='Show original';update();};
$('compare').onclick=()=>{showingOriginal=!showingOriginal;$('compare').textContent=showingOriginal?'Show enhanced':'Show original';update();};
file.onchange=()=>{const f=file.files[0];if(!f)return;if(!f.type.startsWith('video/')&&!f.type.startsWith('image/')){setStatus('Choose a photo or video file.');return;}if(url)URL.revokeObjectURL(url);url=URL.createObjectURL(f);mediaType=f.type.startsWith('image/')?'image':'video';video.pause();video.removeAttribute('src');video.load();video.style.display='none';photo.style.display='none';$('placeholder').classList.add('hidden');if(mediaType==='image'){photo.onload=()=>{photo.style.display='block';};photo.onerror=()=>setStatus('Could not open this photo format. Try JPG or PNG.');photo.src=url;}else{video.src=url;video.style.display='block';}$('fileInfo').textContent=f.name.length>25?f.name.slice(0,22)+'…':f.name;$('export').disabled=false;$('reset').disabled=false;$('compare').disabled=false;showingOriginal=false;$('compare').textContent='Show original';$('export').textContent=mediaType==='image'?'✦ Download enhanced photo':'✦ Export enhanced video';update();setStatus(mediaType==='image'?'Photo ready. Adjust it and download.':'Loading video…');};
video.addEventListener('loadedmetadata',()=>{if(mediaType==='video'){const d=Number.isFinite(video.duration)?' · '+Math.floor(video.duration/60)+':'+String(Math.floor(video.duration%60)).padStart(2,'0'):'';$('fileInfo').textContent=video.videoWidth+'×'+video.videoHeight+d;setStatus('Video ready. Preview uses original playback for smoother performance.');}});
video.addEventListener('error',()=>{if(mediaType==='video'){setStatus('This video format or codec is not supported by your browser. Try MP4 (H.264) or WebM.');$('export').disabled=true;}});
function setStatus(s){$('status').textContent=s;}
$('screen').addEventListener('dragover',e=>{e.preventDefault();});
$('screen').addEventListener('drop',e=>{e.preventDefault();const f=e.dataTransfer.files[0];if(f){const dt=new DataTransfer();dt.items.add(f);file.files=dt.files;file.onchange();}});
function canvasFilter(){const detail=Number($('sharp').value)*.12;return 'brightness('+ $('bright').value+'%) contrast('+(Number($('contrast').value)+detail)+'%) saturate('+ $('color').value+'%) blur('+ $('denoise').value+'px)';}
$('cancelExport').onclick=()=>{if(activeConversion)activeConversion.cancel().catch(()=>{});};
$('export').onclick=async()=>{
 if(mediaType==='image'){
  if(!photo.naturalWidth){setStatus('Wait for the photo preview to load.');return;}
  const btn=$('export');btn.disabled=true;
  try{
   let w=photo.naturalWidth,h=photo.naturalHeight,choice=$('resolution').value;
   if(choice!=='source'){const scale=Number(choice)/Math.max(w,h);w=Math.round(w*scale);h=Math.round(h*scale);}
   const maxPixels=24e6,down=Math.min(1,Math.sqrt(maxPixels/(w*h)));w=Math.max(1,Math.round(w*down));h=Math.max(1,Math.round(h*down));
   const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;const ctx=canvas.getContext('2d');
   ctx.filter=showingOriginal?'none':canvasFilter();ctx.drawImage(photo,0,0,w,h);ctx.filter='none';
   const glow=showingOriginal?0:Number($('glow').value)/100;
   if(glow>0){const g=document.createElement('canvas');g.width=Math.max(1,Math.round(w/8));g.height=Math.max(1,Math.round(h/8));const gx=g.getContext('2d');gx.filter='blur(2px) brightness(1.35)';gx.drawImage(photo,0,0,g.width,g.height);ctx.save();ctx.globalCompositeOperation='screen';ctx.globalAlpha=glow*.32;ctx.drawImage(g,0,0,w,h);ctx.restore();}
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
   if(!blob)throw new Error('Could not create the photo. Try another image.');
   const out=URL.createObjectURL(blob),a=document.createElement('a');a.href=out;a.download='noizzy-hd-enhanced.png';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(out),60000);
   setStatus('Enhanced photo downloaded!');
  }catch(err){setStatus(err.message||'Photo export failed.');}
  finally{btn.disabled=false;}
  return;
 }
 if(!file.files[0]){setStatus('Choose a video first.');return;}
 const btn=$('export'),cancelBtn=$('cancelExport');btn.disabled=true;cancelBtn.classList.remove('hidden');$('progress').style.display='block';$('bar').style.width='0%';setStatus('Preparing MP4 export…');
 let output=null,saveHandle=null;
 try{
  // Start the native save picker immediately from the button gesture when available.
  let pickerPromise=null;
  if(window.showSaveFilePicker){
   setStatus('Choose where to save your MP4…');
   pickerPromise=window.showSaveFilePicker({
    suggestedName:'noizzy-hd-enhanced.mp4',
    types:[{description:'MP4 video',accept:{'video/mp4':['.mp4']}}]
   });
  }
  if(pickerPromise){
   try{saveHandle=await pickerPromise;}
   catch(pickerError){if(pickerError.name==='AbortError'){setStatus('Save cancelled.');return;}throw pickerError;}
  }
  const sourceFile=file.files[0];
  const input=new Input({source:new BlobSource(sourceFile),formats:ALL_FORMATS});
  const sourceVideoTrack=await input.getPrimaryVideoTrack();
  if(!sourceVideoTrack)throw new Error('No readable video track was found in this file.');
  const sourceAudioTrack=await input.getPrimaryAudioTrack();
  const sourceW=await sourceVideoTrack.getDisplayWidth(),sourceH=await sourceVideoTrack.getDisplayHeight();
  const choice=$('resolution').value;
  let w=sourceW,h=sourceH;
  if(choice!=='source'){const scale=Number(choice)/Math.max(sourceW,sourceH);w=Math.round(sourceW*scale);h=Math.round(sourceH*scale);}
  const maxPixels=1280*720,scaleDown=Math.min(1,Math.sqrt(maxPixels/(w*h)));
  w=Math.max(2,Math.round(w*scaleDown/2)*2);h=Math.max(2,Math.round(h*scaleDown/2)*2);
  const quality=new Quality('medium');
  setStatus('Checking MP4 encoder support…');
  if(!await canEncodeVideo('avc',{width:w,height:h,frameRate:24,quality}))throw new Error('This browser cannot encode H.264 MP4 video. Try the latest Chrome or another supported browser.');
  if(sourceAudioTrack&&!await canEncodeAudio('aac',{numberOfChannels:2,sampleRate:48000,quality}))throw new Error('This browser cannot encode AAC audio for MP4. Try the latest Chrome or another supported browser.');
  const target=saveHandle
   ?new StreamTarget(await saveHandle.createWritable(),{chunked:true,chunkSize:4*1024*1024})
   :new BufferTarget();
  output=new Output({format:new Mp4OutputFormat(),target});
  let fxCanvas=null,fxCtx=null,glowCanvas=null,glowCtx=null;
  const conversion=await Conversion.init({
   input,output,tracks:'primary',
   video:{
    width:w,height:h,fit:'contain',frameRate:24,codec:'avc',
    quality,hardwareAcceleration:'prefer-hardware',
    process:(sample)=>{
     const fw=sample.displayWidth,fh=sample.displayHeight;
     if(!fxCanvas||fxCanvas.width!==fw||fxCanvas.height!==fh){
      fxCanvas=document.createElement('canvas');fxCanvas.width=fw;fxCanvas.height=fh;
      fxCtx=fxCanvas.getContext('2d',{alpha:false});
      glowCanvas=document.createElement('canvas');glowCanvas.width=Math.max(1,Math.round(fw/8));glowCanvas.height=Math.max(1,Math.round(fh/8));
      glowCtx=glowCanvas.getContext('2d');
     }
     fxCtx.clearRect(0,0,fw,fh);
     fxCtx.filter=showingOriginal?'none':canvasFilter();
     sample.draw(fxCtx,0,0);
     fxCtx.filter='none';
     const glow=showingOriginal?0:Number($('glow').value)/100;
     if(glow>0.01){
      glowCtx.clearRect(0,0,glowCanvas.width,glowCanvas.height);
      glowCtx.save();glowCtx.setTransform(glowCanvas.width/fw,0,0,glowCanvas.height/fh,0,0);
      glowCtx.filter='blur(2px) brightness(1.35)';sample.draw(glowCtx,0,0);glowCtx.restore();glowCtx.filter='none';
      fxCtx.save();fxCtx.globalCompositeOperation='screen';fxCtx.globalAlpha=glow*.32;fxCtx.drawImage(glowCanvas,0,0,fw,fh);fxCtx.restore();
     }
     return fxCanvas;
    }
   },
   audio:sourceAudioTrack?{codec:'aac',quality}:undefined
  });
  if(!conversion.isValid){
   const reasons=conversion.discardedTracks.map(t=>t.reason).join(', ');
   throw new Error('MP4 conversion is not supported for this file on this browser ('+(reasons||'unsupported track or codec')+').');
  }
  activeConversion=conversion;
  conversion.onProgress=(progress)=>{$('bar').style.width=Math.round(progress*95)+'%';setStatus('Creating MP4… '+Math.round(progress*100)+'%');};
  await conversion.execute();
  if(saveHandle){
   $('bar').style.width='100%';setStatus('MP4 export complete. Saved to your selected location.');
  }else{
   const buffer=target.buffer;
   if(!buffer||buffer.byteLength<5000)throw new Error('The browser produced an incomplete MP4. Try a shorter clip or use a browser with direct file saving.');
   const blob=new Blob([buffer],{type:'video/mp4'});
   const out=URL.createObjectURL(blob),a=document.createElement('a');a.href=out;a.download='noizzy-hd-enhanced.mp4';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(out),60000);
   $('bar').style.width='100%';setStatus('MP4 export complete! Downloaded with audio when present.');
  }
 }catch(err){
  if(err.name==='ConversionCanceledError'||err.name==='AbortError')setStatus('MP4 export cancelled.');
  else setStatus('MP4 export issue: '+(err.message||'Please try a shorter clip.'));
 }finally{
  activeConversion=null;cancelBtn.classList.add('hidden');btn.disabled=false;
 }

};
update();
const menu=$("mainMenu"),menuToggle=$("menuToggle");
function closeMenu(){menu.classList.remove("open");menuToggle.setAttribute("aria-expanded","false");}
menuToggle.addEventListener("click",()=>{const open=menu.classList.toggle("open");menuToggle.setAttribute("aria-expanded",String(open));});
document.addEventListener("click",e=>{if(!e.target.closest(".menu-wrap"))closeMenu();});
document.addEventListener("keydown",e=>{if(e.key==="Escape")closeMenu();});
$("menuHome").onclick=()=>{window.scrollTo({top:0,behavior:"smooth"});closeMenu();};
$("menuEnhancer").onclick=()=>{document.querySelector(".workspace").scrollIntoView({behavior:"smooth"});closeMenu();};
$("menuAI").onclick=()=>{document.querySelector("#aiCheck").closest(".panel").scrollIntoView({behavior:"smooth"});closeMenu();};