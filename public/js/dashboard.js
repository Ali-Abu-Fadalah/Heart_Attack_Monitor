import { auth, db, ref, onValue, query, limitToLast } from './firebase.js';
import { requireAuth, logoutUser } from './auth.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/9.23.0/firebase-auth.js';

requireAuth();

const logoutBtn = document.getElementById('logoutBtn');
if (logoutBtn) {
  logoutBtn.addEventListener('click', () => logoutUser());
}

let heartChart = null;

function renderChart(labels, values) {
  const canvas = document.getElementById('heartChart');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');

  if (!heartChart) {
    heartChart = new Chart(ctx, {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: 'BPM',
            data: values,
            tension: 0.3,
            borderWidth: 2,
            fill: false,
            pointRadius: 2
          }
        ]
      },
      options: {
        animation: {
          duration: 300
        },
        responsive: true,
        maintainAspectRatio: true,
        scales: {
          x: {
            ticks: {
              autoSkip: true,
              maxTicksLimit: 6
            }
          },
          y: {
            beginAtZero: false
          }
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: function (ctx) {
                const bpm = ctx.parsed.y;
                const label = ctx.label || '';
                return `${label} – ${bpm} BPM`;
              }
            }
          }
        }
      }
    });
  } else {
    heartChart.data.labels = labels;
    heartChart.data.datasets[0].data = values;
    heartChart.update();
  }
}

function normalizeTimestamp(ts) {
  const n = Number(ts);
  if (!Number.isFinite(n) || n <= 0) return null;

  if (n < 1e12) return n * 1000;

  return n;
}


function updateStats(values) {
  const currentEl = document.getElementById('currentBpm');
  const avgEl = document.getElementById('avgBpm');
  const minEl = document.getElementById('minBpm');
  const maxEl = document.getElementById('maxBpm');

  if (!values || values.length === 0) {
    if (currentEl) currentEl.textContent = '--';
    if (avgEl) avgEl.textContent = '--';
    if (minEl) minEl.textContent = '--';
    if (maxEl) maxEl.textContent = '--';
    handleAlert(null);
    return;
  }

  const last = values[values.length - 1];
  const sum = values.reduce((a, b) => a + b, 0);
  const avg = Math.round(sum / values.length);
  const min = Math.min(...values);
  const max = Math.max(...values);

  if (currentEl) currentEl.textContent = String(last);
  if (avgEl) avgEl.textContent = String(avg);
  if (minEl) minEl.textContent = String(min);
  if (maxEl) maxEl.textContent = String(max);

  handleAlert(last);
}

function handleAlert(bpm) {
  const banner = document.getElementById('alertBanner');
  if (!banner) return;

  if (bpm == null) {
    banner.classList.add('hidden');
    banner.textContent = '';
    return;
  }

  const isDanger = bpm < 60 || bpm > 120;
  if (isDanger) {
    banner.classList.remove('hidden');
    banner.textContent = 'Abnormal Heart Rate Detected';
  } else {
    banner.classList.add('hidden');
    banner.textContent = '';
  }
}

function processNewReadingForML(reading) {
}

onAuthStateChanged(auth, (user) => {
  if (!user) return;
  const uid = user.uid;
  const dataRef = query(ref(db, `deviceData/esp32_01/heartData`), limitToLast(60));

  onValue(dataRef, (snapshot) => {
    if (!snapshot.exists()) {
      renderChart([], []);
      updateStats([]);
      return;
    }

    const entries = [];
    snapshot.forEach((child) => {
      const v = child.val();
      if (typeof v.bpm === 'number') {
        entries.push(v);
      }
    });

    entries.sort((a, b) => {
  const ta = normalizeTimestamp(a.timestamp) || 0;
  const tb = normalizeTimestamp(b.timestamp) || 0;
  return ta - tb;
    });

    const labels = entries.map((e) => {
  const fixedTs = normalizeTimestamp(e.timestamp);
  if (!fixedTs) return '';
  const d = new Date(fixedTs);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  });

    const values = entries.map((e) => e.bpm);

    renderChart(labels, values);
    updateStats(values);

    const lastEntry = entries[entries.length - 1];
    if (lastEntry) {
      processNewReadingForML(lastEntry);
    }
  });
});
