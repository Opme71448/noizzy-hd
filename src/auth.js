import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = 'https://eudftmxvzbeoeberhbty.supabase.co';
const SUPABASE_KEY = 'sb_publishable_6m8ItoYMROi0NTqGRXZLHg_sLTp4C_I';
export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
});

const $ = (id) => document.getElementById(id);
const modal = $('accountModal');
const form = $('accountForm');
const signedIn = $('accountSignedIn');
let currentUser = null;
let currentUsername = null;

function message(text, error = false) {
  $('accountMessage').textContent = text;
  $('accountMessage').style.color = error ? '#ff9aab' : '#9ce8d1';
}
function validUsername(value) {
  return /^[a-zA-Z0-9_]{3,20}$/.test(value);
}
function showAccount(user, username = null) {
  currentUser = user || null;
  currentUsername = username;
  const logged = !!(user && username);
  // Keep the latest account state available so community.js can recover
  // if its module listener starts after this event has already fired.
  window.lastMemoryAccount = logged ? { user, username } : null;
  form.classList.toggle('hidden', logged);
  signedIn.classList.toggle('hidden', !logged);
  $('accountTitle').textContent = logged ? 'You’re in!' : 'Choose your username';
  $('accountIntro').textContent = logged
    ? 'Your Last Memory account is active on this browser.'
    : 'No password. Your username is permanently linked to this browser.';
  if (logged) {
    $('accountWelcome').textContent = 'Signed in as @' + username;
    window.dispatchEvent(new CustomEvent('lastmemory:ready', { detail: { user, username } }));
  }
  $('accountButton').textContent = logged ? '♙ @' + username : '♙ Account';
}
async function getProfile(user) {
  const { data, error } = await supabase
    .from('onlyfriends_profiles')
    .select('username')
    .eq('id', user.id)
    .maybeSingle();
  if (error) throw error;
  return data?.username || null;
}
async function syncCurrentUser(user) {
  if (!user) {
    showAccount(null);
    return;
  }
  try {
    const username = await getProfile(user);
    if (username) {
      showAccount(user, username);
    } else {
      // Retire sessions from the previous password-based account system.
      if (!user.is_anonymous) {
        await supabase.auth.signOut({ scope: 'local' });
        showAccount(null);
        return;
      }
      showAccount(user);
    }
  } catch (error) {
    message('Could not load your account. Please refresh and try again.', true);
    console.error(error);
  }
}

$('openAccount').addEventListener('click', () => {
  // Open immediately; never make the UI wait for a network request.
  modal.classList.remove('hidden');
  if (!(currentUser && currentUsername)) $('accountUsername').focus();
  supabase.auth.getSession()
    .then(({ data, error }) => {
      if (error) throw error;
      return syncCurrentUser(data.session?.user || null);
    })
    .catch(error => message(error?.message || 'Could not check your account. Try again.', true));
});

$('accountButton').addEventListener('click', () => {
  modal.classList.remove('hidden');
  supabase.auth.getSession()
    .then(({ data, error }) => {
      if (error) throw error;
      return syncCurrentUser(data.session?.user || null);
    })
    .catch(error => message(error?.message || 'Could not check your account. Try again.', true));
});
$('accountClose').addEventListener('click', () => modal.classList.add('hidden'));
$('accountDone').addEventListener('click', () => modal.classList.add('hidden'));
modal.addEventListener('click', (event) => {
  if (event.target === modal) modal.classList.add('hidden');
});

$('accountSubmit').addEventListener('click', async () => {
  const username = $('accountUsername').value.trim();
  if (!validUsername(username)) {
    return message('Use 3–20 characters: letters, numbers or underscore.', true);
  }

  const submit = $('accountSubmit');
  submit.disabled = true;
  message('Securing this browser and checking the username…');

  try {
    let user = currentUser;
    if (!user) {
      const { data, error } = await supabase.auth.signInAnonymously();
      if (error) throw error;
      user = data.user;
      currentUser = user;
    }

    if (!user?.is_anonymous) {
      throw new Error('This browser has an older account session. Refresh the page and try again.');
    }

    const { error } = await supabase.from('onlyfriends_profiles').insert({
      id: user.id,
      username
    });

    if (error) {
      if (error.code === '23505') {
        message('Username already exists. Please choose another one.', true);
        return;
      }
      throw error;
    }

    showAccount(user, username);
    message('Username reserved! This browser is now linked to @' + username + '.');
  } catch (error) {
    const raw = error?.message || '';
    if (/anonymous sign.?ins? (are )?disabled|anonymous provider/i.test(raw)) {
      message('Account setup is not enabled yet. The site owner must enable Anonymous Sign-Ins in Supabase Authentication settings.', true);
    } else {
      message(raw || 'Could not create your account. Please try again.', true);
    }
    console.error(error);
  } finally {
    submit.disabled = false;
  }
});

supabase.auth.onAuthStateChange((_event, session) => {
  // Avoid awaiting Supabase calls inside this callback.
  if (session?.user) queueMicrotask(() => syncCurrentUser(session.user));
  else showAccount(null);
});

// Restore the session in the background. Do not use top-level await here:
// it can delay DOMContentLoaded and leave every community button unbound.
supabase.auth.getSession()
  .then(({ data, error }) => {
    if (error) throw error;
    return syncCurrentUser(data.session?.user || null);
  })
  .catch(error => {
    console.error('Last Memory session restore failed:', error);
    message('Could not restore your account. You can still open account setup.', true);
  });
