import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = 'https://eudftmxvzbeoeberhbty.supabase.co';
const SUPABASE_KEY = 'sb_publishable_6m8ItoYMROi0NTqGRXZLHg_sLTp4C_I';
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
});
const $ = (id) => document.getElementById(id);
const modal = $('accountModal');
const form = $('accountForm');
const signedIn = $('accountSignedIn');
let mode = 'signup';
let currentUser = null;

function message(text, error = false) {
  $('accountMessage').textContent = text;
  $('accountMessage').style.color = error ? '#ff9aab' : '#9ce8d1';
}
function usernameEmail(username) {
  return username.trim().toLowerCase() + '@accounts.noizzy-hd.app';
}
function validUsername(value) {
  return /^[a-zA-Z0-9_]{3,20}$/.test(value);
}
function setMode(next) {
  mode = next;
  $('accountTitle').textContent = next === 'signup' ? 'Create your account' : 'Welcome back';
  $('accountIntro').textContent = next === 'signup'
    ? 'One-time signup. Use your username and password next time.'
    : 'Log in with the username you registered.';
  $('accountConfirmLabel').classList.toggle('hidden', next !== 'signup');
  $('accountConfirm').classList.toggle('hidden', next !== 'signup');
  $('accountPassword').autocomplete = next === 'signup' ? 'new-password' : 'current-password';
  $('accountSubmit').textContent = next === 'signup' ? 'Create account' : 'Log in';
  $('accountSwitch').textContent = next === 'signup' ? 'Already have an account? Log in' : 'New here? Create an account';
  $('accountConfirm').value = '';
  message('');
}
function showAccount(user) {
  currentUser = user || null;
  const logged = !!user;
  form.classList.toggle('hidden', logged);
  signedIn.classList.toggle('hidden', !logged);
  if (logged) $('accountWelcome').textContent = 'Signed in as @' + (user.user_metadata?.username || user.email?.split('@')[0] || 'user');
  $('accountButton').textContent = logged ? '♙ @' + (user.user_metadata?.username || 'Account') : '♙ Account';
}
$('accountButton').addEventListener('click', async () => {
  const { data } = await supabase.auth.getSession();
  showAccount(data.session?.user || null);
  setMode('signup');
  modal.classList.remove('hidden');
});
$('accountClose').addEventListener('click', () => modal.classList.add('hidden'));
modal.addEventListener('click', (event) => { if (event.target === modal) modal.classList.add('hidden'); });
$('accountSwitch').addEventListener('click', () => setMode(mode === 'signup' ? 'login' : 'signup'));
$('accountSubmit').addEventListener('click', async () => {
  const username = $('accountUsername').value.trim();
  const password = $('accountPassword').value;
  if (!validUsername(username)) return message('Username must be 3–20 characters: letters, numbers or underscore.', true);
  if (password.length < 8) return message('Use a password with at least 8 characters.', true);
  if (mode === 'signup' && password !== $('accountConfirm').value) return message('Passwords do not match.', true);
  const submit = $('accountSubmit');
  submit.disabled = true;
  message(mode === 'signup' ? 'Creating your account…' : 'Logging in…');
  try {
    const email = usernameEmail(username);
    const result = mode === 'signup'
      ? await supabase.auth.signUp({ email, password, options: { data: { username } } })
      : await supabase.auth.signInWithPassword({ email, password });
    if (result.error) throw result.error;
    if (mode === 'signup' && !result.data.session) {
      throw new Error('Signup confirmation is still enabled in the backend. The owner must turn off email confirmations for username-only accounts.');
    }
    showAccount(result.data.user || result.data.session?.user);
    message(mode === 'signup' ? 'Account created. You are signed in!' : 'You are signed in!');
    if (result.data.session) setTimeout(() => modal.classList.add('hidden'), 900);
  } catch (error) {
    const raw = error?.message || 'Something went wrong.';
    const friendly = /already registered|already exists/i.test(raw) ? 'That username is already taken. Try logging in.' : raw;
    message(friendly, true);
  } finally {
    submit.disabled = false;
  }
});
$('accountSignOut').addEventListener('click', async () => {
  const { error } = await supabase.auth.signOut();
  if (error) return message(error.message, true);
  showAccount(null);
  setMode('login');
  message('You have logged out.');
});
supabase.auth.onAuthStateChange((_event, session) => showAccount(session?.user || null));
const { data: initial } = await supabase.auth.getSession();
showAccount(initial.session?.user || null);
setMode('signup');
