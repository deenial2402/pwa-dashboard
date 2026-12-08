const $ = (s) => document.querySelector(s);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const TITLES = { dashboard: 'Dashboard', hourly: 'Hourly' };
const SIDEBAR_KEY = 'dash-pkydc-sidebar';
let currentView = 'dashboard';

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );

async function api(path, options = {}) {
  const res = await fetch(path, {
    credentials: 'same-origin',
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || 'Terjadi kesalahan');
    err.status = res.status;
    throw err;
  }
  return data;
}

function countUp(el, target, decimals = 0, duration = 1000) {
  const start = performance.now();
  const ease = (t) => 1 - Math.pow(1 - t, 3);
  el.classList.add('counting');
  function frame(now) {
    const t = Math.min((now - start) / duration, 1);
    el.textContent = (target * ease(t)).toLocaleString('id-ID', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
    if (t < 1) requestAnimationFrame(frame);
    else el.classList.remove('counting');
  }
  requestAnimationFrame(frame);
}

function replay(el, className) {
  el.classList.remove(className);
  void el.offsetWidth;
  el.classList.add(className);
}

function showLogin() {
  $('#app-view').hidden = true;
  $('#login-view').hidden = false;
}

function showApp(user) {
  $('#login-view').hidden = true;
  $('#app-view').hidden = false;
  $('#user-name').textContent = user;
  $('#user-avatar').textContent = user.charAt(0).toUpperCase();
  loadCurrentView();
}

function switchView(name) {
  currentView = name;
  document.querySelectorAll('.nav-item').forEach((b) =>
    b.classList.toggle('active', b.dataset.view === name)
  );
  $('#view-dashboard').hidden = name !== 'dashboard';
  $('#view-hourly').hidden = name !== 'hourly';
  $('#page-title').textContent = TITLES[name];
  replay($('.topbar h2'), 'swap');

  const view = name === 'dashboard' ? $('#view-dashboard') : $('#view-hourly');
  view.style.animation = 'none';
  void view.offsetWidth;
  view.style.animation = '';

  loadCurrentView();
}

function setSidebarCollapsed(collapsed) {
  $('.app').classList.toggle('collapsed', collapsed);
  const btn = $('#sidebar-toggle');
  const label = collapsed ? 'Perbesar sidebar' : 'Minimize sidebar';
  btn.setAttribute('aria-label', label);
  btn.title = label;
  try {
    localStorage.setItem(SIDEBAR_KEY, collapsed ? '1' : '0');
  } catch {}
}

function restoreSidebar() {
  let collapsed = false;
  try {
    collapsed = localStorage.getItem(SIDEBAR_KEY) === '1';
  } catch {}
  setSidebarCollapsed(collapsed);
}

async function init() {
  try {
    const session = await api('/api/session');
    showApp(session.user);
  } catch {
    showLogin();
  }
}

$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('#login-btn');
  const error = $('#login-error');
  error.textContent = '';
  error.classList.remove('shake');
  btn.disabled = true;
  btn.textContent = 'Memeriksa...';

  try {
    const { user } = await api('/api/login', {
      method: 'POST',
      body: JSON.stringify({
        username: $('#username').value.trim(),
        password: $('#password').value,
      }),
    });
    $('#password').value = '';
    showApp(user);
  } catch (err) {
    error.textContent = err.message;
    replay(error, 'shake');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Masuk';
  }
});

$('#logout-btn').addEventListener('click', async () => {
  await api('/api/logout', { method: 'POST' }).catch(() => {});
  showLogin();
});

$('#refresh-btn').addEventListener('click', loadCurrentView);

$('#sidebar-toggle').addEventListener('click', () => {
  setSidebarCollapsed(!$('.app').classList.contains('collapsed'));
});

document.querySelectorAll('.nav-item').forEach((btn) =>
  btn.addEventListener('click', () => switchView(btn.dataset.view))
);

restoreSidebar();

function loadCurrentView() {
  return currentView === 'hourly' ? loadHourly() : loadDashboard();
}

async function loadDashboard() {
  const refreshBtn = $('#refresh-btn');
  refreshBtn.classList.add('spinning');
  try {
    const data = await api('/api/data');
    renderStats(data.stats);
    renderChart(data.revenue);
    renderActivities(data.activities);
    $('#updated').innerHTML =
      '<span class="live-dot"></span>Diperbarui ' +
      esc(new Date(data.generatedAt).toLocaleTimeString('id-ID'));
  } catch (err) {
    if (err.status === 401) showLogin();
  } finally {
    refreshBtn.classList.remove('spinning');
  }
}

async function loadHourly() {
  const refreshBtn = $('#refresh-btn');
  const status = $('#hourly-status');
  refreshBtn.classList.add('spinning');
  status.hidden = true;

  try {
    const data = await api('/api/hourly');
    renderSheet(data.rows);
    $('#hourly-meta').textContent = 'Tab: ' + data.tab;
    $('#updated').innerHTML =
      '<span class="live-dot"></span>Diperbarui ' +
      esc(new Date(data.generatedAt).toLocaleTimeString('id-ID'));
  } catch (err) {
    if (err.status === 401) return showLogin();
    status.textContent = err.message;
    status.hidden = false;
  } finally {
    refreshBtn.classList.remove('spinning');
  }
}

function renderStats(stats) {
  $('#stats').innerHTML = stats
    .map((s) => {
      const up = s.delta >= 0;
      const decimals = Number.isInteger(s.value) ? 0 : 1;
      return `
        <div class="card">
          <div class="stat-label">${esc(s.label)}</div>
          <div class="stat-value" data-value="${Number(s.value)}" data-decimals="${decimals}">0</div>
          <div class="delta ${up ? 'up' : 'down'}">
            ${up ? '▲' : '▼'} ${Math.abs(s.delta)}%
          </div>
        </div>`;
    })
    .join('');

  document.querySelectorAll('.stat-value').forEach((el) => {
    countUp(el, Number(el.dataset.value), Number(el.dataset.decimals), 1100);
  });
}

function renderChart(values) {
  const w = 600;
  const h = 220;
  const pad = 8;
  const max = Math.max(...values, 1);
  const bw = (w - pad * 2) / values.length;

  const bars = values
    .map((v, i) => {
      const bh = (v / max) * (h - 30);
      const x = pad + i * bw + bw * 0.2;
      const y = h - 24 - bh;
      return `
        <rect x="${x}" y="${y}" width="${bw * 0.6}" height="${bh}" rx="6" class="bar" style="--d:${i * 70}ms">
          <title>${MONTHS[i] ?? ''}: ${v}</title>
        </rect>
        <text x="${x + bw * 0.3}" y="${h - 6}" text-anchor="middle" class="axis" style="--d:${i * 70 + 300}ms">${MONTHS[i] ?? ''}</text>`;
    })
    .join('');

  $('#chart').innerHTML = `<svg viewBox="0 0 ${w} ${h}">${bars}</svg>`;
}

function renderActivities(items) {
  $('#activities').innerHTML = items
    .map(
      (a, i) =>
        `<li style="--d:${i * 90 + 200}ms"><span>${esc(a.title)}</span><span class="muted">${esc(a.time)}</span></li>`
    )
    .join('');
}

/* Menampilkan sheet apa adanya: baris pertama sebagai header,
   kolom dan baris kosong dibuang agar tabel lebih rapi. */
function renderSheet(rows = []) {
  const table = $('#sheet');
  if (!rows.length) {
    table.innerHTML = '<tbody><tr><td class="empty">Sheet kosong</td></tr></tbody>';
    return;
  }

  const width = Math.max(...rows.map((r) => r.length));
  const grid = rows
    .map((r) => Array.from({ length: width }, (_, c) => (r[c] ?? '').toString().trim()))
    .filter((r) => r.some((c) => c !== ''));

  const usedCols = Array.from({ length: width }, (_, c) => grid.some((r) => r[c] !== ''))
    .map((used, c) => (used ? c : -1))
    .filter((c) => c >= 0);

  const clean = grid.map((r) => usedCols.map((c) => r[c]));
  if (!clean.length) {
    table.innerHTML = '<tbody><tr><td class="empty">Sheet kosong</td></tr></tbody>';
    return;
  }

  const [head, ...body] = clean;
  const isNum = (v) => /^-?[\d.,]+%?$/.test(v) && /\d/.test(v);
  const cellClass = (v) => {
    if (!isNum(v)) return '';
    if (v.startsWith('-')) return 'num mark-down';
    return 'num';
  };

  const thead = `<thead><tr>${head
    .map((h) => `<th>${esc(h)}</th>`)
    .join('')}</tr></thead>`;

  const tbody = `<tbody>${body
    .map(
      (r, i) =>
        `<tr style="--d:${Math.min(i, 40) * 18}ms">${r
          .map((v, j) => (j === 0 ? `<th>${esc(v)}</th>` : `<td class="${cellClass(v)}">${esc(v)}</td>`))
          .join('')}</tr>`
    )
    .join('')}</tbody>`;

  table.innerHTML = thead + tbody;
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

init();
