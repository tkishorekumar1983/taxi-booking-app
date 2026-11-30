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

const DEFAULT_USERS = [
  {
    id: '12627526',
    name: 'Gajupaku Rambai',
    email: 'jooramya1993@gmail.com',
    username: 'admin',
    password: 'admin123',
    mobile: '919346000454',
    gender: 'Female',
    dob: '1985-07-09',
    age: 41,
    address: '4-83/B, Ella samudram AAW, Vijapuram, VTC, Ella samudram, PO Alapakam,'
  }
];

const DEFAULT_QUOTA = {
  status: 'closed', // 'closed' | 'open'
  availableTickets: 0,
  opensAt: '09:03:00',
  opensIn: 'open',
  slotTime: '-',
  pending: 0,
  success: 677,
  failed: 2879,
  released: 0
};

let users = JSON.parse(localStorage.getItem(STORAGE_KEYS.USERS)) || DEFAULT_USERS;
let quotaState = JSON.parse(localStorage.getItem(STORAGE_KEYS.QUOTA)) || DEFAULT_QUOTA;
let bookingQueue = JSON.parse(localStorage.getItem(STORAGE_KEYS.QUEUE)) || [];
let donationsList = JSON.parse(localStorage.getItem(STORAGE_KEYS.DONATIONS)) || [];
let currentUser = JSON.parse(localStorage.getItem(STORAGE_KEYS.CURRENT_USER)) || null;

// Wizard State
let wizardPilgrims = [
  { name: '', age: '', gender: 'Male', idType: 'Aadhaar Card', idNumber: '' }
];

function saveAllState() {
  localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(users));
  localStorage.setItem(STORAGE_KEYS.QUOTA, JSON.stringify(quotaState));
  localStorage.setItem(STORAGE_KEYS.QUEUE, JSON.stringify(bookingQueue));
  localStorage.setItem(STORAGE_KEYS.DONATIONS, JSON.stringify(donationsList));
  if (currentUser) {
    localStorage.setItem(STORAGE_KEYS.CURRENT_USER, JSON.stringify(currentUser));
  } else {
    localStorage.removeItem(STORAGE_KEYS.CURRENT_USER);
  }
}

// ============================================================
// INITIALIZATION & AUTHENTICATION
// ============================================================
document.addEventListener('DOMContentLoaded', () => {
  applySavedTheme();

  if (currentUser) {
    showAppShell();
  } else {
    showLoginScreen();
  }

  // Login Submit
  document.getElementById('login-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const loginInput = document.getElementById('login-username').value.trim().toLowerCase();
    const passInput = document.getElementById('login-password').value;

    const matched = users.find(u =>
      (u.email.toLowerCase() === loginInput ||
       u.id.toLowerCase() === loginInput ||
       (u.username && u.username.toLowerCase() === loginInput)) &&
      u.password === passInput
    );

    if (matched) {
      currentUser = matched;
      saveAllState();
      document.getElementById('login-error').classList.add('hidden');
      showAppShell();
    } else {
      document.getElementById('login-error').classList.remove('hidden');
    }
  });

  // Sign out
  document.getElementById('signout-btn').addEventListener('click', () => {
    currentUser = null;
    saveAllState();
    showLoginScreen();
  });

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

  // Donation Form
  document.getElementById('donation-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const amt = document.getElementById('don-amount').value;
    const pan = document.getElementById('don-pan').value.trim().toUpperCase();
    const behalf = document.getElementById('don-behalf').value.trim();
    const donateAt = document.getElementById('don-at').value;

    if (!amt || Number(amt) < 1) {
      showToast('Enter valid donation amount');
      return;
    }
    if (!/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(pan)) {
      showToast('Invalid PAN format (e.g. ABCDE1234F)');
      return;
    }

    donationsList.unshift({
      id: 'DON-' + Date.now().toString().slice(-6),
      amount: Number(amt),
      pan,
      behalf: behalf || currentUser.name,
      donateAt: donateAt || 'Immediate',
      status: donateAt ? 'Scheduled' : 'Completed',
      createdAt: new Date().toLocaleTimeString()
    });
    saveAllState();
    renderDonations();
    showToast('Donation queued successfully!');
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
    showToast('Quota settings updated!');
  });

  // Admin User Form
  document.getElementById('user-account-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const id = document.getElementById('u-form-id').value.trim();
    const name = document.getElementById('u-form-name').value.trim();
    const email = document.getElementById('u-form-email').value.trim();
    const password = document.getElementById('u-form-password').value;
    const mobile = document.getElementById('u-form-mobile').value.trim();
    const gender = document.getElementById('u-form-gender').value;
    const dob = document.getElementById('u-form-dob').value;
    const age = Number(document.getElementById('u-form-age').value) || 30;
    const address = document.getElementById('u-form-address').value.trim();

    const existingIdx = users.findIndex(u => u.id === id);
    const userObj = {
      id,
      name,
      email,
      username: email.split('@')[0],
      password,
      mobile,
      gender,
      dob,
      age,
      address
    };

    if (existingIdx >= 0) {
      users[existingIdx] = userObj;
    } else {
      users.push(userObj);
    }

    if (currentUser && currentUser.id === id) {
      currentUser = userObj;
    }

    saveAllState();
    closeUserModal();
    syncUI();
    showToast('User account saved!');
  });

  // Auto-arm background watcher (runs every second)
  setInterval(checkAutoArmBookings, 1000);
});

function showLoginScreen() {
  document.getElementById('login-view').classList.remove('hidden');
  document.getElementById('app-view').classList.add('hidden');
}

function showAppShell() {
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

const PAGE_TITLES = {
  'dashboard': 'Dashboard',
  'queue': 'Queue',
  'add-booking': 'Add booking',
  'donation': 'Donation',
  'profile': 'Profile',
  'admin': 'Admin Control'
};

function navigateTo(pageKey) {
  document.querySelectorAll('.page-section').forEach(sec => sec.classList.add('hidden'));
  const target = document.getElementById('page-' + pageKey);
  if (target) target.classList.remove('hidden');

  document.querySelectorAll('.nav-item').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-page') === pageKey);
  });

  document.getElementById('page-title').textContent = PAGE_TITLES[pageKey] || 'Dashboard';
  syncUI();
}

// ============================================================
// UI SYNC (PROFILE, QUOTA, QUEUE, ADMIN)
// ============================================================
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
  const pendingCount = bookingQueue.filter(b => b.status === 'pending').length;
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
    document.getElementById(`${prefix}-opens-in`).textContent = quotaState.opensIn;
    document.getElementById(`${prefix}-slot-time`).textContent = quotaState.slotTime;
    document.getElementById(`${prefix}-pending`).textContent = pendingCount;
    document.getElementById(`${prefix}-success`).textContent = quotaState.success;
    document.getElementById(`${prefix}-failed`).textContent = quotaState.failed;
    document.getElementById(`${prefix}-released`).textContent = quotaState.released;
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
  if (wizardPilgrims.length >= 2) {
    showToast('Maximum 2 pilgrims allowed');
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
    `;
    container.appendChild(card);
  });

  document.getElementById('add-pilgrim-wrapper').classList.toggle('hidden', wizardPilgrims.length >= 2);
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
      <td>${escapeHtml(p.idNumber)}</td>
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

function submitBookingToQueue() {
  const label = document.getElementById('bk-label').value.trim() || wizardPilgrims[0].name;
  const donation = Number(document.getElementById('bk-amount').value);
  const armAt = document.getElementById('bk-arm-at').value;
  const mode = document.getElementById('bk-mode').value;
  const darshanFee = wizardPilgrims.length * 500;

  const newBooking = {
    id: 'BK-' + Date.now().toString().slice(-6),
    label,
    donation,
    darshanFee,
    total: donation + darshanFee,
    armAt,
    mode,
    pilgrims: JSON.parse(JSON.stringify(wizardPilgrims)),
    status: 'pending',
    createdAt: new Date().toLocaleTimeString()
  };

  bookingQueue.unshift(newBooking);
  saveAllState();
  resetBookingWizard();
  navigateTo('queue');
  showToast('Booking added to queue!');
}

function resetBookingWizard() {
  document.getElementById('bk-label').value = '';
  document.getElementById('bk-amount').value = '';
  document.getElementById('bk-arm-at').value = '';
  document.getElementById('bk-mode').value = 'auto';
  wizardPilgrims = [{ name: '', age: '', gender: 'Male', idType: 'Aadhaar Card', idNumber: '' }];
  renderPilgrimCards();
  goToStep(1);
}

// ============================================================
// QUEUE EXECUTION & AUTO-FIRE ENGINE
// ============================================================
function renderQueueList() {
  const container = document.getElementById('queue-list-container');
  if (bookingQueue.length === 0) {
    container.innerHTML = `<div class="card empty-state-card">Queue is empty.</div>`;
    return;
  }

  container.innerHTML = bookingQueue.map(bk => {
    const statusClass = bk.status === 'success' ? 'status-success' : (bk.status === 'failed' ? 'status-failed' : 'status-pending');
    const pilgrimsHtml = bk.pilgrims.map((p, i) => `${i + 1}. <strong>${escapeHtml(p.name)}</strong> (${p.age}/${p.gender[0]}) — ${escapeHtml(p.idNumber)}`).join('<br/>');

    return `
      <div class="queue-item-card">
        <div class="queue-item-top">
          <div>
            <div class="queue-title">${escapeHtml(bk.label)} <span class="sub-muted">(${bk.id})</span></div>
            <div class="queue-meta">Total: <strong>₹${bk.total}</strong> • Mode: <strong>${bk.mode.toUpperCase()}</strong> ${bk.armAt ? '• Arm: ' + bk.armAt.replace('T', ' ') : ''}</div>
          </div>
          <span class="status-tag ${statusClass}">${bk.status}</span>
        </div>
        <div class="queue-pilgrim-list">${pilgrimsHtml}</div>
        <div class="queue-actions">
          ${bk.status === 'pending' ? `<button class="btn btn-success btn-sm" onclick="fireSingleBooking('${bk.id}')">Book now</button>` : ''}
          ${bk.status === 'pending' ? `<button class="btn btn-outline btn-sm" onclick="markBookingFailed('${bk.id}')">Simulate Fail</button>` : ''}
          <button class="btn btn-danger-outline btn-sm" onclick="deleteBooking('${bk.id}')">Remove</button>
        </div>
      </div>
    `;
  }).join('');
}

function fireSingleBooking(id) {
  const bk = bookingQueue.find(b => b.id === id);
  if (!bk || bk.status !== 'pending') return;

  if (quotaState.status === 'open' && quotaState.availableTickets >= bk.pilgrims.length) {
    bk.status = 'success';
    quotaState.availableTickets -= bk.pilgrims.length;
    quotaState.success += 1;
    showToast(`Booking ${bk.label} CONFIRMED!`);
  } else {
    bk.status = 'failed';
    quotaState.failed += 1;
    showToast(`Booking ${bk.label} FAILED: Quota closed or insufficient tickets.`);
  }
  saveAllState();
  syncUI();
}

function markBookingFailed(id) {
  const bk = bookingQueue.find(b => b.id === id);
  if (!bk) return;
  bk.status = 'failed';
  quotaState.failed += 1;
  saveAllState();
  syncUI();
}

function deleteBooking(id) {
  bookingQueue = bookingQueue.filter(b => b.id !== id);
  saveAllState();
  syncUI();
}

function fireAllPendingNow() {
  const pending = bookingQueue.filter(b => b.status === 'pending');
  if (pending.length === 0) {
    showToast('No pending bookings in queue.');
    return;
  }
  pending.forEach(b => fireSingleBooking(b.id));
}

function checkAutoArmBookings() {
  const now = new Date();
  let changed = false;

  bookingQueue.forEach(bk => {
    if (bk.status === 'pending' && bk.mode === 'auto') {
      if (bk.armAt) {
        const armTime = new Date(bk.armAt);
        if (now >= armTime) {
          fireSingleBooking(bk.id);
          changed = true;
        }
      } else if (quotaState.status === 'open' && quotaState.availableTickets >= bk.pilgrims.length) {
        fireSingleBooking(bk.id);
        changed = true;
      }
    }
  });

  if (changed) syncUI();
}

// Clear Failed Modal
function openClearModal() {
  document.getElementById('clear-modal').classList.remove('hidden');
}

function closeClearModal() {
  document.getElementById('clear-modal').classList.add('hidden');
}

function confirmClearFailed() {
  bookingQueue = bookingQueue.filter(b => b.status !== 'failed');
  saveAllState();
  closeClearModal();
  syncUI();
  showToast('Failed bookings cleared from queue.');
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
          <div class="queue-meta">PAN: <strong>${escapeHtml(d.pan)}</strong> • Schedule: ${escapeHtml(d.donateAt)}</div>
        </div>
        <span class="status-tag status-success">${d.status}</span>
      </div>
    </div>
  `).join('');
}

function renderAdminUsers() {
  const tbody = document.getElementById('admin-users-tbody');
  if (!tbody) return;

  tbody.innerHTML = users.map(u => `
    <tr>
      <td><strong>${escapeHtml(u.id)}</strong></td>
      <td>${escapeHtml(u.name)}</td>
      <td>${escapeHtml(u.email)}</td>
      <td><code>${escapeHtml(u.password)}</code></td>
      <td>
        <button class="btn btn-outline btn-sm" onclick="editUserModal('${u.id}')">Edit</button>
      </td>
    </tr>
  `).join('');
}

function openAddUserModal() {
  document.getElementById('user-modal-title').textContent = 'Add New User Account';
  document.getElementById('user-account-form').reset();
  document.getElementById('u-form-id').value = Math.floor(10000000 + Math.random() * 90000000).toString();
  document.getElementById('user-modal').classList.remove('hidden');
}

function editUserModal(userId) {
  const u = users.find(x => x.id === userId);
  if (!u) return;
  document.getElementById('user-modal-title').textContent = 'Edit User Account';
  document.getElementById('u-form-id').value = u.id;
  document.getElementById('u-form-name').value = u.name;
  document.getElementById('u-form-email').value = u.email;
  document.getElementById('u-form-password').value = u.password;
  document.getElementById('u-form-mobile').value = u.mobile || '';
  document.getElementById('u-form-gender').value = u.gender || 'Male';
  document.getElementById('u-form-dob').value = u.dob || '1990-01-01';
  document.getElementById('u-form-age').value = u.age || 35;
  document.getElementById('u-form-address').value = u.address || '';
  document.getElementById('user-modal').classList.remove('hidden');
}

function closeUserModal() {
  document.getElementById('user-modal').classList.add('hidden');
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
