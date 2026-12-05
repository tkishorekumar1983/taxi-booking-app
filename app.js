// ============================================================
// VERHOEFF ALGORITHM FOR REAL AADHAAR CHECKSUM VALIDATION
// ============================================================
const verhoeffD = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0]
];

const verhoeffP = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
  [7, 0, 4, 6, 9, 1, 3, 2, 5, 8]
];

function validateAadhaarChecksum(aadhaarStr) {
  const clean = (aadhaarStr || '').replace(/\s+/g, '');
  if (!/^[2-9]{1}[0-9]{11}$/.test(clean)) {
    return false;
  }
  let c = 0;
  const reversed = clean.split('').reverse().map(Number);
  for (let i = 0; i < reversed.length; i++) {
    c = verhoeffD[c][verhoeffP[i % 8][reversed[i]]];
  }
  return c === 0;
}

// ============================================================
// DEFAULT STORAGE & SEED DATA
// ============================================================
const STORAGE_KEYS = {
  USERS: 'tba_users_v1',
  CURRENT_USER: 'tba_current_user_v1',
  QUOTA: 'tba_quota_v1',
  QUEUE: 'tba_queue_v1',
  DONATIONS: 'tba_donations_v1',
  THEME: 'tba_theme_v1'
};

const DEFAULT_QUOTA = {
  status: 'closed', // 'closed' | 'open'
  availableTickets: 0,
  opensAt: '09:00:00',
  opensIn: 'open',
  slotTime: '-',
  pending: 0,
  success: 677,
  failed: 2879,
  released: 0
};

let users = [];
let quotaState = JSON.parse(localStorage.getItem(STORAGE_KEYS.QUOTA)) || DEFAULT_QUOTA;
// Reset historical counters once: older builds populated these with simulated, non-TTD metrics.
if (localStorage.getItem('tba_metrics_reset_v2') !== '1') {
  quotaState.success = 0;
  quotaState.failed = 0;
  localStorage.setItem(STORAGE_KEYS.QUOTA, JSON.stringify(quotaState));
  localStorage.setItem('tba_metrics_reset_v2', '1');
}
let bookingQueue = JSON.parse(localStorage.getItem(STORAGE_KEYS.QUEUE)) || [];
let donationsList = JSON.parse(localStorage.getItem(STORAGE_KEYS.DONATIONS)) || [];

// One-time cleanup for earlier localStorage records that may contain full IDs/PANs.
let localStoragePrivacyCleanup = false;
bookingQueue = bookingQueue.map(b => ({
  ...b,
  // Prior local 'success' only reflected a simulated quota check, not TTD confirmation.
  status: b.status === 'success' ? 'awaiting_portal' : b.status,
  pilgrims: (b.pilgrims || []).map(p => {
    if (p.idNumber && !String(p.idNumber).includes('•')) {
      localStoragePrivacyCleanup = true;
      return { ...p, idNumber: '••••' + String(p.idNumber).slice(-4) };
    }
    return p;
  })
}));
donationsList = donationsList.map(d => {
  if (d.status === 'Completed' || d.status === 'Scheduled') {
    localStoragePrivacyCleanup = true;
    d = { ...d, status: 'Prepared' };
  }
  if (d.pan) {
    localStoragePrivacyCleanup = true;
    const { pan, ...safeDonation } = d;
    return { ...safeDonation, panLast4: String(pan).slice(-4) };
  }
  return d;
});
if (localStoragePrivacyCleanup) {
  localStorage.setItem(STORAGE_KEYS.QUEUE, JSON.stringify(bookingQueue));
  localStorage.setItem(STORAGE_KEYS.DONATIONS, JSON.stringify(donationsList));
}
let currentUser = null;
let editingUserId = null;
let bookingCustomers = [];
let selectedCustomerId = '';
const supabaseClient = window.supabase.createClient(window.SUPABASE_URL, window.SUPABASE_ANON_KEY);

// Wizard State
let wizardPilgrims = [
  { name: '', age: '', gender: 'Male', idType: 'Aadhaar Card', idNumber: '' }
];

function saveAllState() {
  // Only non-sensitive display preferences/notes remain browser-local.
  // Customer, booking, pilgrim and donation records belong in owner-scoped Supabase tables.
  localStorage.setItem(STORAGE_KEYS.QUOTA, JSON.stringify(quotaState));
}

// ============================================================
// INITIALIZATION & AUTHENTICATION
// ============================================================
document.addEventListener('DOMContentLoaded', async () => {
  applySavedTheme();
  document.getElementById('login-form').addEventListener('submit', handleLogin);
  document.getElementById('forgot-password-btn').addEventListener('click', handlePasswordResetRequest);
  document.getElementById('password-recovery-form').addEventListener('submit', handlePasswordUpdate);
  supabaseClient.auth.onAuthStateChange((event) => {
    if (event === 'PASSWORD_RECOVERY') showPasswordRecovery();
  });
  const authError = new URLSearchParams(window.location.hash.slice(1)).get('error_code');
  if (authError === 'otp_expired') {
    const errorBox = document.getElementById('login-error');
    errorBox.textContent = 'This password-reset link has expired or was already used. Request a new reset email and open the newest link.';
    errorBox.classList.remove('hidden');
    history.replaceState(null, document.title, window.location.pathname + window.location.search);
  }
  document.getElementById('signout-btn').addEventListener('click', handleSignOut);
  const { data: { session } } = await supabaseClient.auth.getSession();
  if (session) {
    const loaded = await loadSignedInProfile(session.user);
    if (loaded) { await loadBookingWorkspace(); showAppShell(); } else showLoginScreen();
  } else {
    showLoginScreen();
  }

  // Sidebar Navigation
  document.querySelectorAll('.nav-item, #profile-trigger').forEach(btn => {
    btn.addEventListener('click', () => {
      const page = btn.getAttribute('data-page');
      if (page) navigateTo(page);
      closeMobileSidebar();
    });
  });

  // Mobile Menu Toggle
  document.getElementById('menu-toggle').addEventListener('click', () => {
    document.getElementById('sidebar').classList.toggle('open');
    document.getElementById('sidebar-backdrop').classList.toggle('hidden');
  });

  document.getElementById('sidebar-backdrop').addEventListener('click', closeMobileSidebar);

  // Theme Toggle
  document.getElementById('theme-toggle-btn').addEventListener('click', toggleTheme);

  // Donation Form — persist preparation metadata only; never process payment here.
  document.getElementById('donation-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const amt = Number(document.getElementById('don-amount').value);
    const pan = document.getElementById('don-pan').value.trim().toUpperCase();
    const donateAt = document.getElementById('don-at').value;
    if (!amt || amt < 1) { showToast('Enter valid donation amount'); return; }
    if (!/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(pan)) { showToast('Invalid PAN format (e.g. ABCDE1234F)'); return; }
    const { data, error } = await supabaseClient.from('booking_donations').insert({
      owner_id: currentUser.authId,
      amount: amt,
      pan_last4: pan.slice(-4),
      status: 'prepared',
      scheduled_at: donateAt || null
    }).select('id,amount,pan_last4,status,scheduled_at,created_at').single();
    if (error || !data) { console.error('Donation preparation save failed:', error); showToast('Could not save donation details.'); return; }
    donationsList.unshift({
      id: data.id, amount: Number(data.amount), panLast4: data.pan_last4,
      behalf: document.getElementById('don-behalf').value.trim() || currentUser.name,
      donateAt: data.scheduled_at || 'Immediate', status: 'Prepared',
      createdAt: new Date(data.created_at).toLocaleString()
    });
    renderDonations();
    showToast('Donation details saved. Complete payment on the official TTD portal.');
  });

  // Admin Quota Form
  document.getElementById('admin-quota-form').addEventListener('submit', (e) => {
    e.preventDefault();
    quotaState.status = document.getElementById('adm-quota-status').value;
    quotaState.availableTickets = Number(document.getElementById('adm-avail-tickets').value) || 0;
    quotaState.opensAt = document.getElementById('adm-opens-at').value || '09:03:00';
    quotaState.opensIn = document.getElementById('adm-opens-in').value || 'open';
    quotaState.slotTime = document.getElementById('adm-slot-time').value || '-';
    quotaState.success = Number(document.getElementById('adm-success').value) || 0;
    quotaState.failed = Number(document.getElementById('adm-failed').value) || 0;
    quotaState.released = Number(document.getElementById('adm-released').value) || 0;

    saveAllState();
    syncUI();
    showToast('Internal quota notes updated. These values are not live TTD data.');
  });

  // User accounts are created/updated through the protected Supabase Edge Function.
  document.getElementById('user-account-form').addEventListener('submit', handleAdminUserSave);

  // Update the local IST countdown each second; this does not poll or scrape TTD.
  updateQuotaCountdown();
  window.setInterval(updateQuotaCountdown, 1000);

  // Booking preparation is user-initiated; this app does not auto-submit to TTD.
});

async function handleLogin(event) {
  event.preventDefault();
  const loginInput = document.getElementById('login-username').value.trim();
  const password = document.getElementById('login-password').value;
  const errorBox = document.getElementById('login-error');
  if (!loginInput.includes('@')) {
    errorBox.textContent = 'Please sign in using your registered email address.';
    errorBox.classList.remove('hidden');
    return;
  }
  const { data, error } = await supabaseClient.auth.signInWithPassword({ email: loginInput, password });
  if (error || !data.user) {
    errorBox.textContent = 'Sign-in failed. Check your email and password.';
    errorBox.classList.remove('hidden');
    return;
  }
  if (!await loadSignedInProfile(data.user)) {
    await supabaseClient.auth.signOut();
    errorBox.textContent = 'Your profile is not configured. Contact an administrator.';
    errorBox.classList.remove('hidden');
    return;
  }
  errorBox.classList.add('hidden');
  await loadBookingWorkspace();
  showAppShell();
}

async function handlePasswordResetRequest() {
  const email = document.getElementById('login-username').value.trim();
  const errorBox = document.getElementById('login-error');
  if (!email || !email.includes('@')) {
    errorBox.textContent = 'Enter your registered email address first.';
    errorBox.classList.remove('hidden');
    return;
  }
  const { error } = await supabaseClient.auth.resetPasswordForEmail(email, {
    redirectTo: window.location.origin + '/'
  });
  if (error) {
    errorBox.textContent = error.message;
    errorBox.classList.remove('hidden');
    return;
  }
  errorBox.textContent = 'If this email is registered, a password-reset link has been sent. Check your inbox and spam folder, then open the newest email.';
  errorBox.classList.remove('hidden');
}

function showPasswordRecovery() {
  document.getElementById('login-form').classList.add('hidden');
  document.getElementById('password-recovery-view').classList.remove('hidden');
  const footer = document.querySelector('.auth-footer-note');
  if (footer) footer.classList.add('hidden');
  const errorBox = document.getElementById('login-error');
  if (errorBox) errorBox.classList.add('hidden');
}

async function handlePasswordUpdate(event) {
  event.preventDefault();
  const password = document.getElementById('new-password').value;
  const confirm = document.getElementById('confirm-new-password').value;
  const status = document.getElementById('password-recovery-status');
  if (password.length < 8) {
    status.textContent = 'Use a password with at least 8 characters.';
    status.classList.remove('hidden');
    return;
  }
  if (password !== confirm) {
    status.textContent = 'The passwords do not match.';
    status.classList.remove('hidden');
    return;
  }
  const { error } = await supabaseClient.auth.updateUser({ password });
  if (error) {
    status.textContent = error.message;
    status.classList.remove('hidden');
    return;
  }
  status.textContent = 'Password updated successfully. Please sign in with your new password.';
  status.classList.remove('hidden');
  document.getElementById('password-recovery-form').classList.add('hidden');
  await supabaseClient.auth.signOut();
  document.getElementById('login-form').classList.remove('hidden');
  const footer = document.querySelector('.auth-footer-note');
  if (footer) footer.classList.remove('hidden');
  document.getElementById('login-password').value = '';
  document.getElementById('login-username').value = document.getElementById('login-username').value.trim();
}

async function loadSignedInProfile(authUser) {
  // Match the real profiles table schema: id, user_id, full_name, phone, email, role.
  const { data, error } = await supabaseClient.from('profiles')
    .select('id,user_id,full_name,email,role,phone')
    .eq('id', authUser.id).maybeSingle();

  if (error || !data) {
    console.error('Profile loading failed:', error);
    return false;
  }

  currentUser = {
    id: data.user_id || authUser.id,
    authId: data.id,
    name: data.full_name || authUser.email,
    email: data.email || authUser.email,
    role: data.role || 'user',
    mobile: data.phone || '',
    gender: '',
    dob: '',
    age: '',
    address: ''
  };

  if (currentUser.role === 'admin') await loadAdminUsers();
  return true;
}

async function loadAdminUsers() {
  if (currentUser?.role !== 'admin') return;

  // Do not request columns that are not present in the current profiles table.
  const { data, error } = await supabaseClient.from('profiles')
    .select('id,user_id,full_name,email,role,phone');

  if (error) {
    console.error('Admin users loading failed:', error);
    showToast('Could not load user accounts.');
    return;
  }

  users = (data || []).map(p => ({
    authId: p.id,
    id: p.user_id || p.id,
    name: p.full_name || '',
    email: p.email || '',
    role: p.role || 'user',
    mobile: p.phone || '',
    gender: '',
    dob: '',
    age: '',
    address: ''
  }));

  renderAdminUsers();
}
async function handleSignOut() {
  await supabaseClient.auth.signOut();
  currentUser = null; users = [];
  showLoginScreen();
}

async function handleAdminUserSave(event) {
  event.preventDefault();
  if (currentUser?.role !== 'admin') { showToast('Administrator access required.'); return; }
  const payload = {
    action: editingUserId ? 'update' : 'create', userId: editingUserId,
    user_id:document.getElementById('u-form-id').value.trim(),
    full_name:document.getElementById('u-form-name').value.trim(),
    email:document.getElementById('u-form-email').value.trim(),
    password:document.getElementById('u-form-password').value,
    mobile:document.getElementById('u-form-mobile').value.trim(),
    gender:document.getElementById('u-form-gender').value,
    dob:document.getElementById('u-form-dob').value || null,
    age:Number(document.getElementById('u-form-age').value) || null,
    address:document.getElementById('u-form-address').value.trim(),
    role:document.getElementById('u-form-role').value
  };
  if (!payload.email || (!editingUserId && !payload.password)) { showToast('Email and password are required for new accounts.'); return; }
  const { data, error } = await supabaseClient.functions.invoke('admin-create-user', { body:payload });
  if (error || data?.error) { showToast(data?.error || error?.message || 'Could not save account.'); return; }
  closeUserModal();
  editingUserId = null;
  await loadAdminUsers();
  showToast('User account saved.');
}

function showLoginScreen() {
  document.getElementById('login-view').classList.remove('hidden');
  document.getElementById('app-view').classList.add('hidden');
}

function showAppShell() {
  document.querySelectorAll('.nav-item[data-page="admin"]').forEach(el => el.classList.toggle('hidden', currentUser?.role !== 'admin'));
  document.getElementById('login-view').classList.add('hidden');
  document.getElementById('app-view').classList.remove('hidden');
  syncUI();
  renderPilgrimCards();
  navigateTo('dashboard');
}

function closeMobileSidebar() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('sidebar-backdrop').classList.add('hidden');
}

// ============================================================
// THEME & NAVIGATION
// ============================================================
function applySavedTheme() {
  const saved = localStorage.getItem(STORAGE_KEYS.THEME) || 'dark';
  const htmlEl = document.documentElement;
  const btn = document.getElementById('theme-toggle-btn');
  if (saved === 'light') {
    htmlEl.classList.remove('dark');
    htmlEl.classList.add('light');
    if (btn) btn.textContent = 'Dark mode';
  } else {
    htmlEl.classList.remove('light');
    htmlEl.classList.add('dark');
    if (btn) btn.textContent = 'Light mode';
  }
}

function toggleTheme() {
  const isLight = document.documentElement.classList.contains('light');
  localStorage.setItem(STORAGE_KEYS.THEME, isLight ? 'dark' : 'light');
  applySavedTheme();
}


const GOVINDA_PROFILE_KEY = 'tba_govinda_profiles_v2';
let govindaProfilesCache = null;
let govindaVaultKey = null;
const GOVINDA_PBKDF2_ITERATIONS = 310000;
function govindaVaultStorageKey() { return GOVINDA_PROFILE_KEY + ':' + (currentUser?.authId || ''); }
function bytesToBase64(bytes) { return btoa(String.fromCharCode(...new Uint8Array(bytes))); }
function base64ToBytes(value) { return Uint8Array.from(atob(value), c => c.charCodeAt(0)); }
async function deriveGovindaVaultKey(password, salt) {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:GOVINDA_PBKDF2_ITERATIONS,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
async function persistGovindaVault() {
  if (!govindaVaultKey || !Array.isArray(govindaProfilesCache)) throw new Error('Unlock the profile vault first.');
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = new TextEncoder().encode(JSON.stringify(govindaProfilesCache));
  const cipher = await crypto.subtle.encrypt({name:'AES-GCM',iv},govindaVaultKey,plain);
  const old = JSON.parse(localStorage.getItem(govindaVaultStorageKey()) || 'null');
  const salt = old?.salt ? base64ToBytes(old.salt) : crypto.getRandomValues(new Uint8Array(16));
  localStorage.setItem(govindaVaultStorageKey(), JSON.stringify({version:2,kdf:'PBKDF2-SHA256',iterations:GOVINDA_PBKDF2_ITERATIONS,salt:bytesToBase64(salt),iv:bytesToBase64(iv),ciphertext:bytesToBase64(cipher)}));
}
async function unlockGovindaVault() {
  const input = document.getElementById('gp-vault-password');
  const password = input?.value || '';
  if (password.length < 12) { showToast('Use a vault password with at least 12 characters.'); return; }
  const keyName = govindaVaultStorageKey();
  const stored = JSON.parse(localStorage.getItem(keyName) || 'null');
  try {
    if (stored?.version === 2) {
      const salt = base64ToBytes(stored.salt);
      const key = await deriveGovindaVaultKey(password,salt);
      const plain = await crypto.subtle.decrypt({name:'AES-GCM',iv:base64ToBytes(stored.iv)},key,base64ToBytes(stored.ciphertext));
      govindaProfilesCache = JSON.parse(new TextDecoder().decode(plain));
      govindaVaultKey = key;
      document.getElementById('gp-vault-status').textContent = 'Unlocked';
      showToast('Encrypted pilgrim profile vault unlocked.');
    } else {
      if (stored) throw new Error('Unsupported vault version.');
      govindaProfilesCache = [];
      const initialSalt = crypto.getRandomValues(new Uint8Array(16));
      govindaVaultKey = await deriveGovindaVaultKey(password,initialSalt);
      localStorage.setItem(keyName, JSON.stringify({version:2,kdf:'PBKDF2-SHA256',iterations:GOVINDA_PBKDF2_ITERATIONS,salt:bytesToBase64(initialSalt)}));
      await persistGovindaVault();
      document.getElementById('gp-vault-status').textContent = 'Created and unlocked';
      showToast('Encrypted profile vault created on this device.');
    }
    renderGovindaProfiles();
    renderPilgrimCards();
  } catch (error) {
    govindaProfilesCache = null; govindaVaultKey = null;
    document.getElementById('gp-vault-status').textContent = 'Locked';
    showToast('Could not unlock vault. Check the password.');
  }
}
function lockGovindaVault() {
  govindaProfilesCache = null;
  govindaVaultKey = null;
  const input = document.getElementById('gp-vault-password');
  if (input) input.value = '';
  const status = document.getElementById('gp-vault-status');
  if (status) status.textContent = 'Locked';
  renderGovindaProfiles();
  renderPilgrimCards();
}
function getGovindaProfiles() { return Array.isArray(govindaProfilesCache) ? govindaProfilesCache : []; }
async function saveGovindaProfile() {
  if (!govindaVaultKey) { showToast('Create or unlock the encrypted profile vault first.'); return; }
  const name = document.getElementById('gp-name').value.trim(), age = Number(document.getElementById('gp-age').value);
  const gender = document.getElementById('gp-gender').value, idType = document.getElementById('gp-id-type').value;
  const idNumber = document.getElementById('gp-id-number').value.replace(/\s/g,'');
  if (name.length < 2 || !Number.isInteger(age) || age < 1 || age > 120) { showToast('Enter a valid name and age.'); return; }
  if (idType === 'Aadhaar Card' && !validateAadhaarChecksum(idNumber)) { showToast('Enter a valid 12-digit Aadhaar number.'); return; }
  if (idType !== 'Aadhaar Card' && idNumber.length < 5) { showToast('Enter a valid ID number.'); return; }
  const profiles = getGovindaProfiles();
  if (profiles.some(p => p.name.toLowerCase() === name.toLowerCase() && Number(p.age) === age)) { showToast('A profile with this name and age already exists.'); return; }
  profiles.push({id:crypto.randomUUID(),name,age,gender,idType,idNumber,createdAt:new Date().toISOString()});
  try { await persistGovindaVault(); } catch { profiles.pop(); showToast('Could not securely save this profile.'); return; }
  document.getElementById('gp-name').value=''; document.getElementById('gp-age').value=''; document.getElementById('gp-id-number').value='';
  renderGovindaProfiles(); renderPilgrimCards(); showToast('Encrypted reusable profile saved on this device.');
}
function renderGovindaProfiles() {
  const profiles=getGovindaProfiles(),list=document.getElementById('govinda-profile-list'),count=document.getElementById('govinda-profile-count');
  if(!list||!count)return;
  count.textContent=profiles.length+(profiles.length===1?' profile':' profiles');
  list.innerHTML=govindaVaultKey ? (profiles.length?profiles.map(p=>'<div class="card govinda-profile-card"><div><strong>'+escapeHtml(p.name)+'</strong><div class="sub-muted">'+escapeHtml(p.age)+' years • '+escapeHtml(p.gender)+' • '+escapeHtml(p.idType)+' • ID ending '+escapeHtml(String(p.idNumber).slice(-4))+'</div></div><button type="button" class="btn btn-danger-outline btn-sm" onclick="deleteGovindaProfile(\''+p.id+'\')">Delete</button></div>').join(''):'<div class="card empty-state-card">No reusable profiles saved in this encrypted vault.</div>'):'<div class="card empty-state-card">Unlock the encrypted vault to view saved profiles.</div>';
}
async function deleteGovindaProfile(id) {
  if(!govindaVaultKey||!window.confirm('Delete this reusable profile from the encrypted vault?'))return;
  const before=govindaProfilesCache; govindaProfilesCache=before.filter(p=>p.id!==id);
  try{await persistGovindaVault();renderGovindaProfiles();renderPilgrimCards();}catch{govindaProfilesCache=before;showToast('Could not update the encrypted vault.');}
}
async function saveWizardPilgrimAsGovindaProfile(index) {
  if(!govindaVaultKey){showToast('Unlock the encrypted profile vault first.');return;}
  const p=wizardPilgrims[index];
  if(!p||!p.name?.trim()||!Number.isInteger(Number(p.age))||Number(p.age)<1||Number(p.age)>120){showToast('Enter a valid pilgrim name and age first.');return;}
  if(p.idType==='Aadhaar Card'&&!validateAadhaarChecksum(p.idNumber)){showToast('Enter a valid Aadhaar number before saving.');return;}
  const profiles=getGovindaProfiles();
  if(profiles.some(x=>x.name.toLowerCase()===p.name.trim().toLowerCase()&&Number(x.age)===Number(p.age))){showToast('This pilgrim already exists in reusable profiles.');return;}
  profiles.push({id:crypto.randomUUID(),name:p.name.trim(),age:Number(p.age),gender:p.gender,idType:p.idType,idNumber:p.idNumber,createdAt:new Date().toISOString()});
  try{await persistGovindaVault();showToast('Pilgrim saved in encrypted reusable profiles.');}catch{profiles.pop();showToast('Could not securely save this profile.');}
}
function applyGovindaProfile(index,profileId){
  const profile=getGovindaProfiles().find(p=>p.id===profileId);
  if(!profile||!wizardPilgrims[index])return;
  wizardPilgrims[index]={...wizardPilgrims[index],name:profile.name,age:String(profile.age),gender:profile.gender,idType:profile.idType,idNumber:profile.idNumber};
  renderPilgrimCards();showToast('Saved profile applied. Review the ID number before continuing.');
}

const PAGE_TITLES = {
  'dashboard': 'Dashboard',
  'queue': 'Queue',
  'add-booking': 'Add booking',
  'govinda-profiles': 'Govinda Profiles',
  'donation': 'Donation',
  'profile': 'Profile',
  'admin': 'Admin Control'
};

function navigateTo(pageKey) {
  if (pageKey === 'admin' && (!currentUser || currentUser.role !== 'admin')) { showToast('Administrator access required.'); pageKey = 'dashboard'; }
  document.querySelectorAll('.page-section').forEach(sec => sec.classList.add('hidden'));
  const target = document.getElementById('page-' + pageKey);
  if (target) target.classList.remove('hidden');

  document.querySelectorAll('.nav-item').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-page') === pageKey);
  });

  document.getElementById('page-title').textContent = PAGE_TITLES[pageKey] || 'Dashboard';
  if (pageKey === 'govinda-profiles') renderGovindaProfiles();
  syncUI();
}

// ============================================================
// UI SYNC (PROFILE, QUOTA, QUEUE, ADMIN)
// ============================================================
function updateQuotaCountdown() {
  const timeText = String(quotaState.opensAt || '09:00:00');
  const match = timeText.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) { ['dash','q'].forEach(p => { const el=document.getElementById(p+'-opens-in'); if(el)el.textContent='Set valid time'; }); return; }
  const hour=Number(match[1]), minute=Number(match[2]), second=Number(match[3] || 0);
  if(hour>23||minute>59||second>59)return;
  const now=Date.now(), indiaNow=new Date(now+330*60*1000);
  let targetUtc=Date.UTC(indiaNow.getUTCFullYear(),indiaNow.getUTCMonth(),indiaNow.getUTCDate(),hour,minute,second)-330*60*1000;
  if(targetUtc<=now)targetUtc+=24*60*60*1000;
  const remaining=Math.max(0,Math.floor((targetUtc-now)/1000));
  const hh=String(Math.floor(remaining/3600)).padStart(2,'0'), mm=String(Math.floor((remaining%3600)/60)).padStart(2,'0'), ss=String(remaining%60).padStart(2,'0');
  const label=quotaState.status==='open'?'OPEN (manual status)':hh+':'+mm+':'+ss;
  ['dash','q'].forEach(p=>{const el=document.getElementById(p+'-opens-in');if(el)el.textContent=label;});
  const top=document.getElementById('topbar-timer'); if(top)top.textContent=quotaState.status==='open'?'OPEN':hh+':'+mm+':'+ss;
}

function syncUI() {
  if (!currentUser) return;

  // Sidebar & Dashboard & Profile user info
  document.getElementById('sidebar-user-name').textContent = currentUser.name;
  document.getElementById('sidebar-user-id').textContent = 'ID ' + currentUser.id;

  document.getElementById('dash-user-name').textContent = currentUser.name;
  document.getElementById('dash-user-phone').textContent = currentUser.mobile;
  document.getElementById('dash-user-email').textContent = currentUser.email;
  document.getElementById('dash-user-address').textContent = currentUser.address;

  document.getElementById('prof-header-name').textContent = currentUser.name;
  document.getElementById('prof-header-phone').textContent = currentUser.mobile;
  document.getElementById('prof-header-email').textContent = currentUser.email;
  document.getElementById('prof-header-address').textContent = currentUser.address;
  document.getElementById('prof-id').textContent = currentUser.id;
  document.getElementById('prof-name').textContent = currentUser.name;
  document.getElementById('prof-gender').textContent = currentUser.gender;
  document.getElementById('prof-dob').textContent = currentUser.dob;
  document.getElementById('prof-age').textContent = currentUser.age;
  document.getElementById('prof-mobile').textContent = currentUser.mobile;
  document.getElementById('prof-email').textContent = currentUser.email;
  document.getElementById('prof-address').textContent = currentUser.address;

  // Quota & Live Metrics
  const pendingCount = bookingQueue.filter(b => ['pending', 'awaiting_portal'].includes(b.status)).length;
  quotaState.pending = pendingCount;

  const isOpen = quotaState.status === 'open';
  const quotaPill = document.getElementById('quota-pill');
  quotaPill.classList.toggle('open', isOpen);
  document.getElementById('topbar-quota-count').textContent = quotaState.availableTickets;
  document.getElementById('topbar-timer').textContent = isOpen ? 'OPEN' : '--';

  ['dash', 'q'].forEach(prefix => {
    document.getElementById(`${prefix}-avail-tickets`).textContent = quotaState.availableTickets;
    const badge = document.getElementById(`${prefix}-quota-badge`);
    if (isOpen) {
      badge.className = 'badge-pill badge-open';
      badge.textContent = '🟢 Quota open';
    } else {
      badge.className = 'badge-pill badge-closed';
      badge.textContent = '🕒 Quota closed';
    }
    document.getElementById(`${prefix}-opens-at`).textContent = quotaState.opensAt;
    document.getElementById(`${prefix}-opens-in`).textContent = '--:--:--';
    document.getElementById(`${prefix}-slot-time`).textContent = quotaState.slotTime && quotaState.slotTime !== '-' ? quotaState.slotTime : '4:00 PM reporting';
    document.getElementById(`${prefix}-pending`).textContent = pendingCount;
    // TTD has no connected authorized live feed; external metrics remain unavailable.
    document.getElementById(`${prefix}-success`).textContent = '—';
    document.getElementById(`${prefix}-failed`).textContent = '—';
    document.getElementById(`${prefix}-released`).textContent = 'Not connected';
    const watching = bookingQueue.filter(b => b.bookingMode === 'auto_fire' && ['pending','awaiting_portal'].includes(b.status)).length;
    const booked = bookingQueue.filter(b => b.status === 'verified').length;
    const failed = bookingQueue.filter(b => b.status === 'failed').length;
    const watchEl=document.getElementById(`${prefix}-watching`), bookedEl=document.getElementById(`${prefix}-booked`), failedEl=document.getElementById(`${prefix}-failed-bookings`);
    if(watchEl)watchEl.textContent=watching;
    if(bookedEl)bookedEl.textContent=booked;
    if(failedEl)failedEl.textContent=failed;
  });

  // Sync Admin inputs
  document.getElementById('adm-quota-status').value = quotaState.status;
  document.getElementById('adm-avail-tickets').value = quotaState.availableTickets;
  document.getElementById('adm-opens-at').value = quotaState.opensAt;
  document.getElementById('adm-opens-in').value = quotaState.opensIn;
  document.getElementById('adm-slot-time').value = quotaState.slotTime;
  document.getElementById('adm-success').value = quotaState.success;
  document.getElementById('adm-failed').value = quotaState.failed;
  document.getElementById('adm-released').value = quotaState.released;

  updateQuotaCountdown();
  renderQueueList();
  renderDonations();
  renderAdminUsers();
}

// ============================================================
// 3-STEP BOOKING WIZARD
// ============================================================
function goToStep(stepNum) {
  [1, 2, 3].forEach(n => {
    document.getElementById(`booking-step-${n}`).classList.toggle('hidden', n !== stepNum);
    document.getElementById(`step-tab-${n}`).classList.toggle('active', n === stepNum);
  });
}

function validateAndGoStep2() {
  const amtInput = document.getElementById('bk-amount');
  const amtErr = document.getElementById('bk-amount-err');
  const val = Number(amtInput.value);

  if (!val || val < 10000 || val > 49999) {
    amtInput.classList.add('input-invalid');
    amtErr.classList.remove('hidden');
    showToast('Enter a donation between ₹10000 and ₹49999');
    return;
  }

  amtInput.classList.remove('input-invalid');
  amtErr.classList.add('hidden');
  renderPilgrimCards();
  goToStep(2);
}

function addPilgrimCard() {
  if (wizardPilgrims.length >= 4) {
    showToast('Maximum 4 pilgrims allowed');
    return;
  }
  wizardPilgrims.push({ name: '', age: '', gender: 'Male', idType: 'Aadhaar Card', idNumber: '' });
  renderPilgrimCards();
}

function removePilgrimCard(index) {
  if (wizardPilgrims.length <= 1) {
    showToast('At least 1 pilgrim is required');
    return;
  }
  wizardPilgrims.splice(index, 1);
  renderPilgrimCards();
}

function updatePilgrimField(index, field, value) {
  wizardPilgrims[index][field] = value;
}

function renderPilgrimCards() {
  const container = document.getElementById('pilgrims-container');
  container.innerHTML = '';

  wizardPilgrims.forEach((p, idx) => {
    const card = document.createElement('div');
    card.className = 'pilgrim-card';
    card.id = `pilgrim-card-${idx}`;

    card.innerHTML = `
      <div class="form-group">
        <label for="p-saved-profile-${idx}">Use reusable profile (optional)</label>
        <select id="p-saved-profile-${idx}" onchange="applyGovindaProfile(${idx}, this.value)">
          <option value="">Choose saved profile</option>
          ${getGovindaProfiles().map(profile => '<option value="' + profile.id + '">' + escapeHtml(profile.name) + ' — ' + escapeHtml(profile.age) + '</option>').join('')}
        </select>
        <div class="field-hint">Profiles are stored locally. Full ID numbers are available only after unlocking the encrypted local vault.</div>
      </div>
      <div class="pilgrim-card-header">
        <div class="pilgrim-badge-title">
          <span class="p-num-circle">${idx + 1}</span>
          <span>Pilgrim</span>
        </div>
        ${wizardPilgrims.length > 1 ? `<button type="button" class="remove-pilgrim-btn" onclick="removePilgrimCard(${idx})">✕</button>` : ''}
      </div>

      <div class="form-group">
        <label>Name (as per ID)</label>
        <input type="text" id="p-name-${idx}" value="${escapeHtml(p.name)}" placeholder="Full Name" oninput="updatePilgrimField(${idx}, 'name', this.value)" />
        <div id="p-name-err-${idx}" class="field-error hidden">Name is required</div>
      </div>

      <div class="form-group">
        <label>Age</label>
        <input type="number" id="p-age-${idx}" value="${escapeHtml(p.age)}" min="1" max="120" placeholder="Age" oninput="updatePilgrimField(${idx}, 'age', this.value)" />
        <div id="p-age-err-${idx}" class="field-error hidden">Valid age is required</div>
      </div>

      <div class="form-group">
        <label>Gender</label>
        <select onchange="updatePilgrimField(${idx}, 'gender', this.value)">
          <option value="Male" ${p.gender === 'Male' ? 'selected' : ''}>Male</option>
          <option value="Female" ${p.gender === 'Female' ? 'selected' : ''}>Female</option>
          <option value="Transgender" ${p.gender === 'Transgender' ? 'selected' : ''}>Transgender</option>
        </select>
      </div>

      <div class="form-group">
        <label>ID Proof Type</label>
        <select onchange="updatePilgrimField(${idx}, 'idType', this.value); renderPilgrimCards();">
          <option value="Aadhaar Card" ${p.idType === 'Aadhaar Card' ? 'selected' : ''}>Aadhaar Card</option>
          <option value="Passport" ${p.idType === 'Passport' ? 'selected' : ''}>Passport</option>
          <option value="Voter ID" ${p.idType === 'Voter ID' ? 'selected' : ''}>Voter ID</option>
        </select>
      </div>

      <div class="form-group" style="margin-bottom:0;">
        <label>ID Proof Number</label>
        <input type="text" id="p-id-${idx}" value="${escapeHtml(p.idNumber)}" placeholder="${p.idType === 'Aadhaar Card' ? '12-digit Aadhaar number' : 'Enter ID number'}" oninput="updatePilgrimField(${idx}, 'idNumber', this.value)" />
        <div id="p-id-err-${idx}" class="field-error hidden">Invalid Aadhaar Card number</div>
      </div>
      <button type="button" class="btn btn-outline btn-sm" style="margin-top:12px;" onclick="saveWizardPilgrimAsGovindaProfile(${idx})">Save details as reusable profile</button>
    `;
    container.appendChild(card);
  });

  document.getElementById('add-pilgrim-wrapper').classList.toggle('hidden', wizardPilgrims.length >= 4);
}

function validateAndGoStep3() {
  // First ensure Step 1 is valid
  const amtVal = Number(document.getElementById('bk-amount').value);
  if (!amtVal || amtVal < 10000 || amtVal > 49999) {
    validateAndGoStep2();
    return;
  }

  let hasErrors = false;

  wizardPilgrims.forEach((p, idx) => {
    const cardEl = document.getElementById(`pilgrim-card-${idx}`);
    const nameEl = document.getElementById(`p-name-${idx}`);
    const nameErr = document.getElementById(`p-name-err-${idx}`);
    const ageEl = document.getElementById(`p-age-${idx}`);
    const ageErr = document.getElementById(`p-age-err-${idx}`);
    const idEl = document.getElementById(`p-id-${idx}`);
    const idErr = document.getElementById(`p-id-err-${idx}`);

    let cardInvalid = false;

    if (!p.name || p.name.trim().length < 2) {
      nameEl.classList.add('input-invalid');
      nameErr.classList.remove('hidden');
      cardInvalid = true;
    } else {
      nameEl.classList.remove('input-invalid');
      nameErr.classList.add('hidden');
    }

    if (!p.age || Number(p.age) < 1 || Number(p.age) > 120) {
      ageEl.classList.add('input-invalid');
      ageErr.classList.remove('hidden');
      cardInvalid = true;
    } else {
      ageEl.classList.remove('input-invalid');
      ageErr.classList.add('hidden');
    }

    if (p.idType === 'Aadhaar Card') {
      if (!validateAadhaarChecksum(p.idNumber)) {
        idEl.classList.add('input-invalid');
        idErr.textContent = 'Invalid Aadhaar Card number (Verhoeff checksum failed)';
        idErr.classList.remove('hidden');
        cardInvalid = true;
      } else {
        idEl.classList.remove('input-invalid');
        idErr.classList.add('hidden');
      }
    } else {
      if (!p.idNumber || p.idNumber.trim().length < 5) {
        idEl.classList.add('input-invalid');
        idErr.textContent = 'Invalid ID Proof Number';
        idErr.classList.remove('hidden');
        cardInvalid = true;
      } else {
        idEl.classList.remove('input-invalid');
        idErr.classList.add('hidden');
      }
    }

    if (cardInvalid) {
      cardEl.classList.add('card-invalid');
      hasErrors = true;
    } else {
      cardEl.classList.remove('card-invalid');
    }
  });

  if (hasErrors) {
    showToast('Please fix the highlighted fields');
    return;
  }

  // Populate Step 3 Review Table
  const tbody = document.getElementById('review-pilgrims-tbody');
  tbody.innerHTML = '';
  wizardPilgrims.forEach((p, i) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${i + 1}</td>
      <td><strong>${escapeHtml(p.name)}</strong></td>
      <td>${escapeHtml(p.age)}</td>
      <td>${escapeHtml(p.gender)}</td>
      <td>${p.idNumber ? '••••••••' + escapeHtml(String(p.idNumber).slice(-4)) : 'Not provided'}</td>
    `;
    tbody.appendChild(tr);
  });

  const donation = amtVal;
  const darshanFee = wizardPilgrims.length * 500;
  const total = donation + darshanFee;

  document.getElementById('rev-donation').textContent = '₹' + donation;
  document.getElementById('rev-darshan-label').textContent = `Darshan (₹500 × ${wizardPilgrims.length})`;
  document.getElementById('rev-darshan').textContent = '₹' + darshanFee;
  document.getElementById('rev-total').textContent = '₹' + total;

  goToStep(3);
}

async function submitBookingToQueue() {
  if (!currentUser?.authId) { showToast('Please sign in again.'); return; }
  const label = document.getElementById('bk-label').value.trim() || wizardPilgrims[0].name;
  const donation = Number(document.getElementById('bk-amount').value);
  const operatingMode = document.getElementById('bk-operating-mode')?.value || 'personal';
  const customerId = operatingMode === 'agency' ? (document.getElementById('bk-customer')?.value || '') : null;
  if (operatingMode === 'agency' && !customerId) {
    showToast('Select a customer for this agency booking.');
    return;
  }
  const darshanFee = wizardPilgrims.length * 500;
  const selectedBookingMode = document.getElementById('bk-mode')?.value || 'manual';
  const fireAt = document.getElementById('bk-arm-at')?.value || '';
  if (selectedBookingMode === 'auto_fire') {
    const fireDate = fireAt ? new Date(fireAt) : null;
    if (!fireDate || Number.isNaN(fireDate.getTime()) || fireDate.getTime() <= Date.now()) {
      showToast('Choose a future Auto Fire time before saving.');
      return;
    }
  }
  const row = {
    // Keep legacy required columns populated while the database supports
    // both the original schema and the new owner/customer booking model.
    user_id: currentUser.authId,
    label,
    booking_mode: document.getElementById('bk-mode')?.value === 'auto_fire' ? 'auto_fire' : 'manual',
    owner_id: currentUser.authId,
    customer_id: customerId || null,
    booking_label: label,
    operating_mode: operatingMode,
    donation_amount: donation,
    darshan_fee: darshanFee,
    total_amount: donation + darshanFee,
    status: 'prepared'
  };

  const { data: saved, error } = await supabaseClient.from('bookings').insert(row).select('id,created_at').single();
  if (error || !saved) {
    console.error('Booking save failed:', error);
    showToast(`Could not save booking: ${error?.message || 'Unknown database error'}`);
    return;
  }

  const pilgrimRows = wizardPilgrims.map(p => ({
    booking_id: saved.id,
    full_name: p.name,
    age: Number(p.age),
    gender: p.gender,
    id_type: p.idType,
    id_last4: p.idNumber ? p.idNumber.slice(-4) : null
  }));
  const { error: pilgrimError } = await supabaseClient.from('booking_pilgrims').insert(pilgrimRows);
  if (pilgrimError) {
    console.error('Pilgrim save failed:', pilgrimError);
    await supabaseClient.from('bookings').delete().eq('id', saved.id);
    showToast('Booking could not save its pilgrim details. No partial booking was retained.');
    return;
  }

  if (selectedBookingMode === 'auto_fire') {
    saveAutoFireSchedule(saved.id, new Date(fireAt).toISOString());
  }

  await loadBookingWorkspace();
  resetBookingWizard();
  navigateTo('queue');
  showToast(selectedBookingMode === 'auto_fire'
    ? 'Auto Fire scheduled. Keep this app open until the scheduled TTD portal launch.'
    : 'Booking saved securely. Continue on the official TTD portal when ready.');
}
function resetBookingWizard() {
  document.getElementById('bk-label').value = '';
  document.getElementById('bk-amount').value = '';
  document.getElementById('bk-arm-at').value = '';
  document.getElementById('bk-mode').value = 'manual';
  toggleAutoFireReminder();
  wizardPilgrims = [{ name: '', age: '', gender: 'Male', idType: 'Aadhaar Card', idNumber: '' }];
  renderPilgrimCards();
  goToStep(1);
}

// ============================================================
// SUPABASE BOOKING WORKSPACE — CUSTOMER & BOOKING DATA
// ============================================================
async function loadBookingWorkspace() {
  if (!currentUser?.authId) return;
  const { data: donationRows, error: donationError } = await supabaseClient.from('booking_donations')
    .select('id,amount,pan_last4,status,scheduled_at,created_at')
    .order('created_at', { ascending: false });
  if (donationError) console.error('Donation history load failed:', donationError);
  donationsList = (donationRows || []).map(d => ({
    id: d.id, amount: Number(d.amount), panLast4: d.pan_last4 || '',
    behalf: currentUser.name, donateAt: d.scheduled_at || 'Immediate',
    status: d.status === 'verified' ? 'Verified' : 'Prepared',
    createdAt: new Date(d.created_at).toLocaleString()
  }));
  const [{ data: customerRows, error: customerError }, { data: bookingRows, error: bookingError }] = await Promise.all([
    supabaseClient.from('booking_customers').select('id,full_name,phone,email').order('full_name'),
    supabaseClient.from('bookings')
      .select('id,booking_label,booking_mode,operating_mode,donation_amount,darshan_fee,total_amount,status,ttd_reference,created_at,customer_id,booking_pilgrims(id,full_name,age,gender,id_type,id_last4)')
      .order('created_at', { ascending: false })
  ]);
  if (customerError) console.error('Customer load failed:', customerError);
  if (bookingError) {
    console.error('Booking load failed:', bookingError);
    showToast('Booking database is not ready. Apply the dual booking migration in Supabase.');
    return;
  }
  bookingCustomers = customerRows || [];
  restoreAutoFireSchedules();
  bookingQueue = (bookingRows || []).map(b => ({
    id: b.id,
    label: b.booking_label,
    mode: b.operating_mode,
    bookingMode: b.booking_mode || 'manual',
    donation: Number(b.donation_amount),
    darshanFee: Number(b.darshan_fee),
    total: Number(b.total_amount),
    status: ({ prepared: 'pending', awaiting_portal: 'awaiting_portal', reference_recorded: 'confirmation_recorded', verified: 'verified', cancelled: 'failed' })[b.status] || 'pending',
    ttdReference: b.ttd_reference || '',
    customerId: b.customer_id,
    createdAt: new Date(b.created_at).toLocaleString(),
    pilgrims: (b.booking_pilgrims || []).map(p => ({
      name: p.full_name, age: p.age, gender: p.gender, idType: p.id_type,
      idNumber: p.id_last4 ? '••••' + p.id_last4 : ''
    }))
  }));
  renderCustomerOptions();
  syncUI();
}

async function addBookingCustomer() {
  if (!currentUser?.authId) return;
  const name = document.getElementById('bk-new-customer-name')?.value.trim();
  const phone = document.getElementById('bk-new-customer-phone')?.value.trim();
  if (!name) { showToast('Enter the customer name.'); return; }
  const { data, error } = await supabaseClient.from('booking_customers')
    .insert({ owner_id: currentUser.authId, full_name: name, phone: phone || null })
    .select('id,full_name,phone,email').single();
  if (error || !data) { console.error(error); showToast('Could not save customer.'); return; }
  bookingCustomers.push(data);
  renderCustomerOptions();
  const select = document.getElementById('bk-customer');
  if (select) select.value = data.id;
  document.getElementById('bk-new-customer-name').value = '';
  document.getElementById('bk-new-customer-phone').value = '';
  showToast('Customer saved.');
}

function renderCustomerOptions() {
  const select = document.getElementById('bk-customer');
  if (!select) return;
  const previous = select.value || selectedCustomerId;
  select.innerHTML = '<option value="">Select customer</option>' + bookingCustomers
    .map(c => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.full_name)}${c.phone ? ' — ' + escapeHtml(c.phone) : ''}</option>`).join('');
  if (bookingCustomers.some(c => c.id === previous)) select.value = previous;
}

function toggleAgencyCustomerFields() {
  const agency = document.getElementById('bk-operating-mode')?.value === 'agency';
  document.getElementById('bk-customer-fields')?.classList.toggle('hidden', !agency);
}

// ============================================================
// TTD PORTAL HANDOFF & BOOKING STATUS TRACKING
// ============================================================
const TTD_BOOKING_URL = 'https://tirupatibalaji.ap.gov.in/#/srivaniedonations';

const AUTO_FIRE_STORAGE_KEY = 'taxiBookingAutoFireSchedules';
let autoFireTimers = {};

function readAutoFireSchedules() {
  try { return JSON.parse(localStorage.getItem(AUTO_FIRE_STORAGE_KEY) || '{}'); }
  catch { return {}; }
}

function saveAutoFireSchedule(bookingId, isoTime) {
  const schedules = readAutoFireSchedules();
  schedules[bookingId] = isoTime;
  localStorage.setItem(AUTO_FIRE_STORAGE_KEY, JSON.stringify(schedules));
  armAutoFireSchedule(bookingId, isoTime);
}

function armAutoFireSchedule(bookingId, isoTime) {
  if (autoFireTimers[bookingId]) clearTimeout(autoFireTimers[bookingId]);
  const delay = new Date(isoTime).getTime() - Date.now();
  if (!Number.isFinite(delay) || delay <= 0) return;
  autoFireTimers[bookingId] = setTimeout(() => {
    const booking = bookingQueue.find(item => item.id === bookingId);
    if (!booking || !['pending', 'awaiting_portal'].includes(booking.status)) return;
    showToast('Auto Fire time reached. Opening the official TTD portal in this tab.');
    window.location.href = TTD_BOOKING_URL;
  }, delay);
}

function restoreAutoFireSchedules() {
  const schedules = readAutoFireSchedules();
  Object.entries(schedules).forEach(([id, isoTime]) => {
    if (new Date(isoTime).getTime() <= Date.now()) {
      delete schedules[id];
      return;
    }
    armAutoFireSchedule(id, isoTime);
  });
  localStorage.setItem(AUTO_FIRE_STORAGE_KEY, JSON.stringify(schedules));
}

function toggleAutoFireReminder() {
  const autoFire = document.getElementById('bk-mode')?.value === 'auto_fire';
  const reminder = document.getElementById('bk-arm-at');
  const hint = document.getElementById('bk-mode-hint');
  if (reminder) reminder.required = autoFire;
  if (hint) hint.textContent = autoFire
    ? 'Auto Fire will navigate this browser tab to TTD at the selected time. Keep this app open; form entry, verification, and payment remain manual.'
    : 'Manual mode: you choose when to open TTD and complete the booking yourself.';
}

function renderQueueList() {
  const container = document.getElementById('queue-list-container');
  if (bookingQueue.length === 0) {
    container.innerHTML = `<div class="card empty-state-card">Queue is empty.</div>`;
    return;
  }

  const statusLabels = {
    pending: 'Prepared',
    awaiting_portal: 'Awaiting TTD portal',
    confirmation_recorded: 'Reference recorded',
    verified: 'Verified',
    failed: 'Cancelled'
  };

  container.innerHTML = bookingQueue.map(bk => {
    const statusClass = ['confirmation_recorded','verified'].includes(bk.status) ? 'status-success' : (bk.status === 'failed' ? 'status-failed' : 'status-pending');
    const pilgrimsHtml = (bk.pilgrims || []).map((p, i) => `${i + 1}. <strong>${escapeHtml(p.name)}</strong> (${escapeHtml(p.age)}/${escapeHtml((p.gender || '').slice(0,1))}) — ${escapeHtml(p.idNumber)}`).join('<br/>');
    const label = statusLabels[bk.status] || bk.status;

    return `
      <div class="queue-item-card">
        <div class="queue-item-top">
          <div>
            <div class="queue-title">${escapeHtml(bk.label)} <span class="sub-muted">(${bk.id})</span></div>
            <div class="queue-meta">Total estimate: <strong>₹${bk.total}</strong> • Pilgrims: <strong>${(bk.pilgrims || []).length}</strong></div>
            ${bk.ttdReference ? `<div class="queue-meta">TTD reference: <strong>${escapeHtml(bk.ttdReference)}</strong></div>` : ''}
          </div>
          <span class="status-tag ${statusClass}">${escapeHtml(label)}</span>
        </div>
        <div class="queue-pilgrim-list">${pilgrimsHtml}</div>
        <div class="queue-actions">
          ${bk.bookingMode === 'auto_fire' ? '<span class="status-tag status-pending">Auto Fire scheduled</span>' : '<span class="status-tag">Manual</span>'}
          ${['pending','awaiting_portal'].includes(bk.status) ? `<button class="btn btn-success btn-sm" onclick="prepareTTDEntry('${bk.id}')">Prepare TTD entry</button>` : ''}
          ${['pending','awaiting_portal'].includes(bk.status) ? `<button class="btn btn-outline btn-sm" onclick="recordTTDReference('${bk.id}')">Record TTD reference</button>` : ''}
          <button class="btn btn-danger-outline btn-sm" onclick="deleteBooking('${bk.id}')">Remove</button>
        </div>
      </div>
    `;
  }).join('');
}

function prepareTTDEntry(id) {
  const bk = bookingQueue.find(b => b.id === id);
  if (!bk) return;
  const customer = bookingCustomers.find(c => c.id === bk.customerId);
  const modal = document.getElementById('ttd-preparation-modal');
  const summary = document.getElementById('ttd-preparation-summary');
  const donation = Number(bk.donation || 0);
  const fee = Number(bk.darshanFee || 0);
  const total = Number(bk.total || donation + fee);
  const rows = (bk.pilgrims || []).map((p, i) =>
    '<div class="card" style="margin:10px 0;padding:14px;"><strong>Pilgrim ' + (i + 1) + '</strong>' +
    '<div class="detail-row"><span>Name</span><strong>' + escapeHtml(p.name || 'Not provided') + '</strong></div>' +
    '<div class="detail-row"><span>Age</span><strong>' + escapeHtml(p.age ?? 'Not provided') + '</strong></div>' +
    '<div class="detail-row"><span>Gender</span><strong>' + escapeHtml(p.gender || 'Not provided') + '</strong></div>' +
    '<div class="detail-row"><span>ID proof type</span><strong>' + escapeHtml(p.idType || 'Not provided') + '</strong></div>' +
    '<div class="detail-row"><span>ID number</span><strong>' + (p.idNumber ? 'Ending ' + escapeHtml(String(p.idNumber).slice(-4)) : 'Not stored — enter directly on TTD') + '</strong></div></div>'
  ).join('');
  summary.innerHTML =
    '<div class="detail-row"><span>Booking</span><strong>' + escapeHtml(bk.label || '') + '</strong></div>' +
    '<div class="detail-row"><span>Booking type</span><strong>' + (bk.mode === 'agency' ? 'Agency' : 'Personal / Family') + '</strong></div>' +
    (customer ? '<div class="detail-row"><span>Customer</span><strong>' + escapeHtml(customer.full_name) + '</strong></div>' : '') +
    '<div class="detail-row"><span>Donation amount</span><strong>₹' + donation.toLocaleString('en-IN') + '</strong></div>' +
    '<div class="detail-row"><span>Darshan fee estimate</span><strong>₹' + fee.toLocaleString('en-IN') + '</strong></div>' +
    '<div class="detail-row"><span>Total estimate</span><strong>₹' + total.toLocaleString('en-IN') + '</strong></div>' +
    '<h4 style="margin-top:16px;">Pilgrim details</h4>' + rows +
    '<div class="card" style="margin-top:14px;"><strong>Govinda Autofill handoff</strong><ol class="govinda-steps"><li>Open TTD Govinda Autofill (Free) from Chrome Extensions.</li><li>Choose the matching Srivani Trust family/profile group.</li><li>Add or update the pilgrims in the extension profile manager if needed.</li><li>On the TTD pilgrim page, select matching profiles and press Fill this page.</li><li>Review all fields and complete CAPTCHA and submission manually.</li></ol></div>' +
    '<p class="field-hint">Only the last four ID digits are stored by this app. Enter full ID directly in the extension when adding a profile. This app does not access the extension vault, transfer full IDs, solve CAPTCHA or submit TTD forms.</p>';
  modal.dataset.bookingId = id;
  modal.classList.remove('hidden');
}

function closeTTDPreparation() {
  document.getElementById('ttd-preparation-modal')?.classList.add('hidden');
}

async function continueToTTDFromPreparation() {
  const id = document.getElementById('ttd-preparation-modal')?.dataset.bookingId;
  closeTTDPreparation();
  if (id) await openTTDForBooking(id);
}

function openTTDForBooking(id) {
  const bk = bookingQueue.find(b => b.id === id);
  if (!bk || !['pending','awaiting_portal'].includes(bk.status)) return;
  bk.status = 'awaiting_portal';
  supabaseClient.from('bookings').update({ status: 'awaiting_portal' }).eq('id', id).then(({error}) => { if (error) console.error('Booking status update failed:', error); });
  syncUI();
  window.open(TTD_BOOKING_URL, '_blank', 'noopener,noreferrer');
  showToast('TTD portal opened. Complete the booking and payment yourself.');
}

async function recordTTDReference(id) {
  const bk = bookingQueue.find(b => b.id === id);
  if (!bk || !['pending','awaiting_portal'].includes(bk.status)) return;
  const reference = window.prompt('Enter the TTD booking / transaction reference shown after successful completion:');
  if (!reference || !reference.trim()) return;
  const cleanReference = reference.trim();
  const { error } = await supabaseClient.from('bookings')
    .update({ status: 'reference_recorded', ttd_reference: cleanReference }).eq('id', id);
  if (error) { console.error('Reference save failed:', error); showToast('Could not save the reference. Try again.'); return; }
  bk.ttdReference = cleanReference;
  bk.status = 'confirmation_recorded';
  bk.referenceRecordedAt = new Date().toISOString();
  syncUI();
  showToast('TTD reference saved. It is recorded but not independently verified.');
}

function fireSingleBooking(id) {
  // Backward-compatible handler: it now opens the official portal instead of
  // pretending that a local quota value can confirm a real TTD booking.
  openTTDForBooking(id);
}

function markBookingFailed(id) {
  const bk = bookingQueue.find(b => b.id === id);
  if (!bk) return;
  bk.status = 'failed';
  supabaseClient.from('bookings').update({ status: 'cancelled' }).eq('id', id).then(({error}) => { if (error) console.error('Booking cancellation failed:', error); });
  saveAllState();
  syncUI();
  showToast('Booking preparation cancelled.');
}

async function deleteBooking(id) {
  const { error } = await supabaseClient.from('bookings').delete().eq('id', id);
  if (error) { showToast('Could not remove booking.'); return; }
  bookingQueue = bookingQueue.filter(b => b.id !== id);
  saveAllState();
  syncUI();
}

function fireAllPendingNow() {
  showToast('Open each prepared booking and complete it manually on the official TTD portal.');
}

// Clear Failed Modal
function openClearModal() {
  document.getElementById('clear-modal').classList.remove('hidden');
}

function closeClearModal() {
  document.getElementById('clear-modal').classList.add('hidden');
}

async function confirmClearFailed() {
  const cancelledIds = bookingQueue.filter(b => b.status === 'failed').map(b => b.id);
  if (cancelledIds.length) {
    const { error } = await supabaseClient.from('bookings').delete().in('id', cancelledIds);
    if (error) { showToast('Could not clear cancelled bookings.'); return; }
  }
  bookingQueue = bookingQueue.filter(b => b.status !== 'failed');
  closeClearModal();
  syncUI();
  showToast('Cancelled bookings cleared.');
}

// ============================================================
// DONATIONS & ADMIN USERS RENDERING
// ============================================================
function renderDonations() {
  const container = document.getElementById('donation-list-container');
  if (!container) return;

  if (donationsList.length === 0) {
    container.innerHTML = `<div class="card empty-state-card">No donations queued yet.</div>`;
    return;
  }

  container.innerHTML = donationsList.map(d => `
    <div class="queue-item-card">
      <div class="queue-item-top" style="margin-bottom:0;">
        <div>
          <div class="queue-title">₹${d.amount} — ${escapeHtml(d.behalf)}</div>
          <div class="queue-meta">PAN ending: <strong>${escapeHtml(d.panLast4 || '----')}</strong> • Schedule: ${escapeHtml(d.donateAt)}</div>
        </div>
        <span class="status-tag status-pending">${escapeHtml(d.status)}</span>
      </div>
    </div>
  `).join('');
}

function renderAdminUsers() {
  const tbody = document.getElementById('admin-users-tbody');
  if (!tbody || currentUser?.role !== 'admin') return;
  tbody.innerHTML = users.map(u => `
    <tr><td><strong>${escapeHtml(u.id)}</strong></td><td>${escapeHtml(u.name)}</td>
    <td>${escapeHtml(u.email)}</td><td>${escapeHtml(u.role || 'user')}</td>
    <td><button class="btn btn-outline btn-sm" onclick="editUserModal('${u.authId}')">Edit</button></td></tr>
  `).join('');
}

function openAddUserModal() {
  if (currentUser?.role !== 'admin') return;
  editingUserId = null;
  document.getElementById('user-modal-title').textContent = 'Add New User Account';
  document.getElementById('user-account-form').reset();
  document.getElementById('u-form-id').value = Math.floor(10000000 + Math.random() * 90000000).toString();
  document.getElementById('u-form-password').required = true;
  document.getElementById('u-form-password').placeholder = 'Minimum 8 characters';
  document.getElementById('user-modal').classList.remove('hidden');
}

function editUserModal(authId) {
  if (currentUser?.role !== 'admin') return;
  const u = users.find(x => x.authId === authId);
  if (!u) return;
  editingUserId = authId;
  document.getElementById('user-modal-title').textContent = 'Edit User Account';
  document.getElementById('u-form-id').value = u.id;
  document.getElementById('u-form-name').value = u.name || '';
  document.getElementById('u-form-email').value = u.email || '';
  document.getElementById('u-form-password').value = '';
  document.getElementById('u-form-password').required = false;
  document.getElementById('u-form-password').placeholder = 'Leave blank to keep password';
  document.getElementById('u-form-mobile').value = u.mobile || '';
  document.getElementById('u-form-gender').value = u.gender || 'Male';
  document.getElementById('u-form-dob').value = u.dob || '';
  document.getElementById('u-form-age').value = u.age || '';
  document.getElementById('u-form-address').value = u.address || '';
  document.getElementById('u-form-role').value = u.role || 'user';
  document.getElementById('user-modal').classList.remove('hidden');
}

function closeUserModal() {
  document.getElementById('user-modal').classList.add('hidden');
  editingUserId = null;
}

// ============================================================
// HELPERS
// ============================================================
let toastTimer = null;
function showToast(msg) {
  const toast = document.getElementById('toast-bar');
  toast.textContent = msg;
  toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.classList.add('hidden');
  }, 3200);
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
