import { auth, db, ref, onValue, push, remove, set } from './firebase.js';
import { requireAuth, logoutUser } from './auth.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/9.23.0/firebase-auth.js';

requireAuth();

const DEVICE_ID = 'esp32_01';
const BASE = `deviceData/${DEVICE_ID}`;

const logoutBtn = document.getElementById('logoutBtn');
if (logoutBtn) logoutBtn.addEventListener('click', () => logoutUser());

// UI
const contactForm = document.getElementById('contactForm');
const contactsContainer = document.getElementById('contactsContainer');
const contactSaveMsg = document.getElementById('contactSaveMsg');

const templateTextarea = document.getElementById('messageTemplate');
const saveTemplateBtn = document.getElementById('saveTemplateBtn');
const templateSaveMsg = document.getElementById('templateSaveMsg');

function showMsg(el, text, ok = true) {
  if (!el) return;
  el.textContent = text;
  el.style.color = ok ? '#1b8f3a' : '#b00020';
}

function validPhoneE164(phone) {
  return /^\+[1-9]\d{7,14}$/.test(phone);
}

function escapeHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

let currentEmergencyId = null;

function renderContacts(list) {
  if (!contactsContainer) return;
  contactsContainer.innerHTML = '';

  if (!list.length) {
    contactsContainer.innerHTML = `<div class="muted">No contacts yet.</div>`;
    return;
  }

  list.forEach(({ key, value }) => {
    const isEmergency = key === currentEmergencyId;

    const div = document.createElement('div');
    div.className = 'contact-item';

    const info = document.createElement('div');
    info.innerHTML = `
      <strong>${escapeHtml(value.name || '')}${isEmergency ? ' ⭐ (Emergency)' : ''}</strong><br>
      ${escapeHtml(value.phone || '')}<br>
      ${escapeHtml(value.email || '')}
    `;

    const actions = document.createElement('div');
    actions.className = 'contact-actions';

    const setEmergencyBtn = document.createElement('button');
    setEmergencyBtn.className = 'primary';
    setEmergencyBtn.textContent = isEmergency ? 'Emergency Set' : 'Set Emergency';
    setEmergencyBtn.disabled = isEmergency;

    setEmergencyBtn.addEventListener('click', async () => {
      const phone = (value.phone || '').trim();
      if (!validPhoneE164(phone)) {
        alert('Emergency phone must be like +9627XXXXXXXX');
        return;
      }
      await set(ref(db, `${BASE}/emergencyContactId`), key);
      await set(ref(db, `${BASE}/emergencyPhone`), phone);
      showMsg(contactSaveMsg, 'Emergency contact set ✅', true);
    });

    const deleteBtn = document.createElement('button');
    deleteBtn.className = 'danger';
    deleteBtn.textContent = 'Delete';
    deleteBtn.addEventListener('click', async () => {
      await remove(ref(db, `${BASE}/contacts/${key}`));
      if (key === currentEmergencyId) {
        await set(ref(db, `${BASE}/emergencyContactId`), null);
      }
    });

    actions.appendChild(setEmergencyBtn);
    actions.appendChild(deleteBtn);

    div.appendChild(info);
    div.appendChild(actions);
    contactsContainer.appendChild(div);
  });
}

onAuthStateChanged(auth, (user) => {
  if (!user) return;

  onValue(ref(db, `${BASE}/emergencyContactId`), (snap) => {
    currentEmergencyId = snap.val() || null;
  });

  onValue(ref(db, `${BASE}/contacts`), (snap) => {
    const data = snap.val() || {};
    const list = Object.entries(data).map(([k, v]) => ({ key: k, value: v }));
    list.sort((a, b) => (b.value?.createdAt || 0) - (a.value?.createdAt || 0));
    renderContacts(list);
  });

  onValue(ref(db, `${BASE}/smsTemplate`), (snap) => {
    const v = snap.val();
    if (templateTextarea) templateTextarea.value = v ? String(v) : '';
  });
});

if (contactForm) {
  contactForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    const nameInput = document.getElementById('contactName');
    const phoneInput = document.getElementById('contactPhone');
    const emailInput = document.getElementById('contactEmail');

    const name = (nameInput?.value || '').trim();
    const phone = (phoneInput?.value || '').trim();
    const email = (emailInput?.value || '').trim();

    document.getElementById('nameError').textContent = '';
    document.getElementById('phoneError').textContent = '';
    document.getElementById('emailError').textContent = '';
    showMsg(contactSaveMsg, '', true);

    let ok = true;
    if (!name) { document.getElementById('nameError').textContent = 'Name is required'; ok = false; }
    if (!validPhoneE164(phone)) { document.getElementById('phoneError').textContent = 'Use +9627XXXXXXXX'; ok = false; }
    if (!email) { document.getElementById('emailError').textContent = 'Email is required'; ok = false; }
    if (!ok) return;

    const newRef = await push(ref(db, `${BASE}/contacts`), {
      name, phone, email, createdAt: Date.now()
    });

    if (!currentEmergencyId) {
      await set(ref(db, `${BASE}/emergencyContactId`), newRef.key);
      await set(ref(db, `${BASE}/emergencyPhone`), phone);
    }

    showMsg(contactSaveMsg, 'Contact saved ✅', true);
    nameInput.value = '';
    phoneInput.value = '';
    emailInput.value = '';
  });
}

if (saveTemplateBtn) {
  saveTemplateBtn.addEventListener('click', async () => {
    const text = (templateTextarea?.value || '').trim();
    showMsg(templateSaveMsg, '', true);

    if (!text) {
      showMsg(templateSaveMsg, 'Template cannot be empty.', false);
      return;
    }

    await set(ref(db, `${BASE}/smsTemplate`), text);
    showMsg(templateSaveMsg, 'Template saved ✅', true);
  });
}
