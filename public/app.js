const $ = (s) => document.querySelector(s);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const TITLES = { dashboard: 'Dashboard', hourly: 'Hourly' };
const SIDEBAR_KEY = 'dash-pkydc-sidebar';
let currentView = 'dashboard';
let hourlyTimer = null;
let sidebarPref = false;
const HOURLY_INTERVAL = 5000; // cek perubahan tiap 5 detik
let hourlyVersion = null;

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
  updatePolling();
}

function showApp(user) {
  $('#login-view').hidden = true;
  $('#app-view').hidden = false;
  $('#user-name').textContent = user;
  $('#user-avatar').textContent = user.charAt(0).toUpperCase();
  loadCurrentView();
  updatePolling();
}

function switchView(name) {
  currentView = name;
  document.querySelectorAll('.nav-item').forEach((b) =>
    b.classList.toggle('active', b.dataset.view === name)
  );
  $('#view-dashboard').hidden = name !== 'dashboard';
  $('#view-hourly').hidden = name !== 'hourly';
  $('#page-title').textContent = TITLES[name];
  $('.topbar').hidden = name === 'hourly';
  $('.app').classList.toggle('collapsed', name === 'hourly' ? true : sidebarPref);
  applySidebarForView(name);
  replay($('.topbar h2'), 'swap');

  const view = name === 'dashboard' ? $('#view-dashboard') : $('#view-hourly');
  view.style.animation = 'none';
  void view.offsetWidth;
  view.style.animation = '';

  loadCurrentView();
  updatePolling();
}

function applySidebarForView(name) {
  let saved = false;
  try { saved = localStorage.getItem(SIDEBAR_KEY) === '1'; } catch {}
  $('.app').classList.toggle('collapsed', name === 'hourly' ? true : saved);
}

function setSidebarCollapsed(collapsed) {
  sidebarPref = collapsed;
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

function updatePolling() {
  clearInterval(hourlyTimer);
  hourlyTimer = null;
  const active = currentView === 'hourly' && !$('#app-view').hidden;
  if (active) {
    hourlyTimer = setInterval(() => {
      if (!document.hidden) checkHourlyVersion();
    }, HOURLY_INTERVAL);
  }
}

// Saat kembali ke tab ini, langsung ambil data terbaru
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && currentView === 'hourly' && !$('#app-view').hidden) {
    checkHourlyVersion();
  }
});

async function checkHourlyVersion() {
  try {
    const { version } = await api('/api/hourly-version');
    if (!version || version === hourlyVersion) return;
    hourlyVersion = version;
    await loadHourly();
  } catch (err) {
    if (err.status === 401) showLogin();
  }
}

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
    renderSheet(data.rows, data.merges);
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

/* Menampilkan range B2:Z31 mengikuti layout sheet */
const PCT_TONE = {
  hi:  { bg: '#dcfce7', fg: '#166534' },
  mid: { bg: '#fef3c7', fg: '#92400e' },
  lo:  { bg: '#fee2e2', fg: '#b91c1c' },
};

function renderSheet(rows = [], merges = []) {
  const table = $('#sheet');
  const W = 25;

  if (!rows.length) {
    table.innerHTML = '<tbody><tr><td class="empty">Sheet kosong</td></tr></tbody>';
    return;
  }

  const H = rows.length;
  const grid = rows.map((r) =>
    Array.from({ length: W }, (_, c) => (r[c] ?? '').toString().trim())
  );

  const origin = new Map();
  const covered = new Set();
  merges.forEach((m) => {
    origin.set(`${m.r},${m.c}`, m);
    for (let i = 0; i < m.rs; i++) {
      for (let j = 0; j < m.cs; j++) {
        if (i || j) covered.add(`${m.r + i},${m.c + j}`);
      }
    }
  });

  const hasTitle = grid[0].filter(Boolean).length === 1;
  const firstHead = hasTitle ? 1 : 0;
  let subIdx = firstHead + 1;
  for (let r = firstHead; r < Math.min(H, 8); r++) {
    if (grid[r].some((x) => /^%?\s*bagging$/i.test(x))) { subIdx = r; break; }
  }
  const subRow = grid[subIdx] || [];
  const isHeadRow = (r) => r >= firstHead && r <= subIdx;

  let totalRow = -1;
  for (let r = H - 1; r >= 0; r--) {
    if (/total/i.test(grid[r][0])) { totalRow = r; break; }
  }

  let html = '';
  for (let r = 0; r < H; r++) {
    const isTitle = hasTitle && r === 0;
    const isHead = isHeadRow(r);
    const isTotal = r === totalRow;
    const rowCls = !isTitle && !isHead && !isTotal && r % 2 === 1 ? 'alt' : '';

    html += `<tr class="${rowCls}">`;
    for (let c = 0; c < W; c++) {
      if (covered.has(`${r},${c}`)) continue;

      let v = grid[r][c];
      const tm = c === 0 && v.match(/^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/);
      if (tm) {
        v = `${tm[1].padStart(2, '0')}:${tm[2]}-${tm[3].padStart(2, '0')}:${tm[4]}`;
      }

      const m = origin.get(`${r},${c}`);
      let attrs = '';
      if (m && m.cs > 1) attrs += ` colspan="${m.cs}"`;
      if (m && m.rs > 1) attrs += ` rowspan="${m.rs}"`;
      if (!m && isTitle && c === 0) attrs += ` colspan="${W}"`;

      const cls = [];
      let style = '';

      if (isTitle) {
        cls.push('title');
      } else if (isHead) {
        cls.push(r === subIdx ? 'sub' : 'grp');
      } else if (isTotal) {
        cls.push('tot');
      } else {
        if (c === 0) cls.push('first');
        if (c === 0 && /^(00|08|16):/.test(v)) cls.push('hl');
        if (/^-/.test(v) && /\d/.test(v)) cls.push('neg');

        if (/%$/.test(v) && /bagging/i.test(subRow[c] || '')) {
          const n = parseFloat(v);
          const tone = n >= 70 ? 'hi' : n >= 60 ? 'mid' : 'lo';
          cls.push('pct-' + tone);
          style = ` style="background:${PCT_TONE[tone].bg};color:${PCT_TONE[tone].fg};"`;
        }
      }

      if (c === 0 && /^\d{2}\/\d{2}\/\d{4}$/.test(v)) cls.push('dt');

      html += `<td class="${cls.join(' ')}"${attrs}${style}>${esc(v)}</td>`;
    }
    html += '</tr>';
  }

  table.innerHTML = html;
  table.classList.add('fit');
}

const sendSeatalkBtn = $('#send-seatalk-btn');
const sendSeatalkStatus = $('#send-status');
let sendSeatalkCooldown = 0;

if (sendSeatalkBtn) {
  sendSeatalkBtn.addEventListener('click', async () => {
    if (Date.now() < sendSeatalkCooldown) return;
    sendSeatalkBtn.disabled = true;
    sendSeatalkStatus.textContent = 'Mengirim ke Seatalk...';
    try {
      const r = await api('/api/hourly-send', { method: 'POST' });
      sendSeatalkStatus.textContent = 'Terkirim ke Seatalk (' + r.images + ' gambar)';
    } catch (err) {
      if (err.status === 401) return showLogin();
      sendSeatalkStatus.textContent = err.message;
    } finally {
      sendSeatalkCooldown = Date.now() + 30000;
      setTimeout(() => { sendSeatalkBtn.disabled = false; }, 30000);
    }
  });
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

init();
