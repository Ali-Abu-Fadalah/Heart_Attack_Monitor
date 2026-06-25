import { auth, db, ref, query, limitToLast, onValue, remove, set, push } from './firebase.js';
import { requireAuth, logoutUser } from './auth.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/9.23.0/firebase-auth.js';

requireAuth();

const logoutBtn = document.getElementById('logoutBtn');
if (logoutBtn) logoutBtn.addEventListener('click', () => logoutUser());

const tableBody = document.getElementById('historyBody');
const selectAllBox = document.getElementById('selectAll');
const deleteBtn = document.getElementById('deleteSelectedBtn');
const insertRandomBtn = document.getElementById('insertRandomBtn');

if (deleteBtn) deleteBtn.disabled = true;

let currentUser = null;

const DEVICE_PATH = 'deviceData/esp32_01/heartData';

onAuthStateChanged(auth, (user) => {
  currentUser = user;
  if (!user) return;

  const dataRef = query(ref(db, DEVICE_PATH), limitToLast(200));
  onValue(dataRef, (snapshot) => {
    const data = snapshot.val() || {};
    const entries = Object.entries(data);
    entries.sort((a, b) => (b[1]?.timestamp || 0) - (a[1]?.timestamp || 0));
    renderTable(entries);
  });
});

function normalizeTimestamp(ts) {
  const n = Number(ts);
  if (!Number.isFinite(n) || n <= 0) return null;

  if (n < 1e12) return n * 1000;

  return n; 
}


function renderTable(entries) {
  tableBody.innerHTML = '';

  entries.forEach(([key, value]) => {
    const tr = document.createElement('tr');
    tr.dataset.key = key;

    const checkboxTd = document.createElement('td');
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.classList.add('rowSelect');
    checkboxTd.appendChild(checkbox);

    const dateTd = document.createElement('td');
    const fixedTs = normalizeTimestamp(value.timestamp);
dateTd.textContent = fixedTs ? new Date(fixedTs).toLocaleString() : 'Time not synced';
    const bpmTd = document.createElement('td');
    bpmTd.textContent = value.bpm;

    const statusTd = document.createElement('td');
    const status = value.bpm < 60 || value.bpm > 120 ? 'Abnormal' : 'Normal';
    statusTd.textContent = status;

    const typeTd = document.createElement('td');
    typeTd.textContent = value.isRandom ? 'Random' : 'Real';

    tr.appendChild(checkboxTd);
    tr.appendChild(dateTd);
    tr.appendChild(bpmTd);
    tr.appendChild(statusTd);
    tr.appendChild(typeTd);
    tableBody.appendChild(tr);
  });

  if (selectAllBox) selectAllBox.checked = false;

  document.querySelectorAll('.rowSelect').forEach((cb) => {
    cb.addEventListener('change', updateDeleteButtonState);
  });

  updateDeleteButtonState();
}

function updateDeleteButtonState() {
  if (!deleteBtn) return;
  const anySelected = Array.from(document.querySelectorAll('.rowSelect')).some(cb => cb.checked);
  deleteBtn.disabled = !anySelected;
}

if (selectAllBox) {
  selectAllBox.addEventListener('change', (e) => {
    const checked = e.target.checked;
    document.querySelectorAll('.rowSelect').forEach((cb) => {
      cb.checked = checked;
    });
    updateDeleteButtonState();
  });
}

if (deleteBtn) {
  deleteBtn.addEventListener('click', async () => {
    const selected = Array.from(document.querySelectorAll('.rowSelect')).filter(cb => cb.checked);
    if (!selected.length) {
      alert('Please select at least one row to delete.');
      return;
    }

    if (!currentUser) {
      alert('You must be logged in to delete data.');
      return;
    }

    try {
      const promises = selected.map(cb => {
        const tr = cb.closest('tr');
        const key = tr.dataset.key;
        return remove(ref(db, `${DEVICE_PATH}/${key}`));
      });

      await Promise.all(promises);
      updateDeleteButtonState();
    } catch (err) {
      console.error('Delete error:', err);
      alert('Error deleting selected rows.');
    }
  });
}

// Export CSV
const exportCsvBtn = document.getElementById('exportCsvBtn');
if (exportCsvBtn) {
  exportCsvBtn.addEventListener('click', () => {
    const rows = [['Date & Time', 'BPM', 'Status', 'Type']];
    document.querySelectorAll('#historyBody tr').forEach((tr) => {
      const cols = tr.querySelectorAll('td');
      rows.push([cols[1].textContent, cols[2].textContent, cols[3].textContent, cols[4].textContent]);
    });
    const csvContent = rows.map(r => r.join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', 'history.csv');
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  });
}

// Export PDF
const exportPdfBtn = document.getElementById('exportPdfBtn');
if (exportPdfBtn) {
  exportPdfBtn.addEventListener('click', () => {
    const rows = [];
    document.querySelectorAll('#historyBody tr').forEach((tr) => {
      const cols = tr.querySelectorAll('td');
      rows.push([cols[1].textContent, cols[2].textContent, cols[3].textContent, cols[4].textContent]);
    });

    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    doc.autoTable({
      head: [['Date & Time', 'BPM', 'Status', 'Type']],
      body: rows,
    });
    doc.save('history.pdf');
  });
}

// INSERT RANDOM DATA
if (insertRandomBtn) {
  insertRandomBtn.addEventListener('click', async () => {
    if (!currentUser) {
      alert('You must be logged in to insert data.');
      return;
    }

    insertRandomBtn.disabled = true;
    const now = Date.now();

    try {
      const baseRef = ref(db, DEVICE_PATH);
      const writes = [];

      for (let i = 0; i < 200; i++) {
        const bpm = Math.floor(Math.random() * 100) + 30;
        const timestamp = now + i;

        writes.push(
          set(push(baseRef), {
            bpm: Number(bpm),
            timestamp: Number(timestamp),
            isRandom: true,
            source: "web"
          })
        );
      }

      await Promise.all(writes);
      alert('200 random readings inserted.');
    } catch (err) {
      console.error('Error inserting random data:', err);
      alert('Error inserting random data.');
    } finally {
      insertRandomBtn.disabled = false;
    }
  });
}

// placeholder for future ML
function computeRiskLevelFromHistory(historyData) {
  return null;
}
