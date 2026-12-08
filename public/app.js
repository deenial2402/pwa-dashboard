const $ = (s) => document.querySelector(s);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const TITLES = { dashboard: 'Dashboard', hourly: 'Hourly' };
const SIDEBAR_KEY = 'dash-pkydc-sidebar';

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

function showLogin() {
  $('#app-view').hidden = true;
  $('#login-view').hidden = false;
}

function showApp(user) {
  $('#login-view').hidden = true;
  $('#app-view').hidden = false;
  $('#user-name').textContent = user;
  $('#user-avatar').textContent = user.charAt(0).toUpperCase();
  loadData();
}

function switchView(name) {
  document.querySelectorAll('.nav-item').forEach((b) =>
    b.classList.toggle('active', b.dataset.view === name)
  );
  $('#view-dashboard').hidden = name !== 'dashboard';
  $('#view-hourly').hidden = name !== 'hourly';
  $('#page-title').textContent = TITLES[name];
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
  btn.disabled = true;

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
  } finally {
    btn.disabled = false;
  }
});

$('#logout-btn').addEventListener('click', async () => {
  await api('/api/logout', { method: 'POST' }).catch(() => {});
  showLogin();
});

$('#refresh-btn').addEventListener('click', loadData);

$('#sidebar-toggle').addEventListener('click', () => {
  setSidebarCollapsed(!$('.app').classList.contains('collapsed'));
});

document.querySelectorAll('.nav-item').forEach((btn) =>
  btn.addEventListener('click', () => switchView(btn.dataset.view))
);

restoreSidebar();

async function loadData() {
  try {
    const data = await api('/api/data');
    renderStats(data.stats);
    renderChart(data.revenue);
    renderActivities(data.activities);
    renderHourly(data.hourly);
    $('#updated').textContent =
      'Diperbarui ' + new Date(data.generatedAt).toLocaleTimeString('id-ID');
  } catch (err) {
    if (err.status === 401) showLogin();
  }
}

function renderStats(stats) {
  $('#stats').innerHTML = stats
    .map((s) => {
      const up = s.delta >= 0;
      return `
        <div class="card">
          <div class="stat-label">${esc(s.label)}</div>
          <div class="stat-value">${Number(s.value).toLocaleString('id-ID')}</div>
          <div class="delta ${up ? 'up' : 'down'}">
            ${up ? '▲' : '▼'} ${Math.abs(s.delta)}%
          </div>
        </div>`;
    })
    .join('');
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
        <rect x="${x}" y="${y}" width="${bw * 0.6}" height="${bh}" rx="6" class="bar">
          <title>${MONTHS[i] ?? ''}: ${v}</title>
        </rect>
        <text x="${x + bw * 0.3}" y="${h - 6}" text-anchor="middle" class="axis">${MONTHS[i] ?? ''}</text>`;
    })
    .join('');

  $('#chart').innerHTML = `<svg viewBox="0 0 ${w} ${h}">${bars}</svg>`;
}

function renderActivities(items) {
  $('#activities').innerHTML = items
    .map((a) => `<li><span>${esc(a.title)}</span><span class="muted">${esc(a.time)}</span></li>`)
    .join('');
}

function renderHourly(rows = []) {
  if (!rows.length) return;

  const w = 720;
  const h = 240;
  const pad = 8;
  const max = Math.max(...rows.map((r) => r.orders), 1);
  const bw = (w - pad * 2) / rows.length;

  const bars = rows
    .map((r, i) => {
      const bh = (r.orders / max) * (h - 36);
      const x = pad + i * bw + bw * 0.2;
      const y = h - 24 - bh;
      const label = i % 3 === 0
        ? `<text x="${x + bw * 0.3}" y="${h - 6}" text-anchor="middle" class="axis">${esc(r.hour)}</text>`
        : '';
      return `
        <rect x="${x}" y="${y}" width="${bw * 0.6}" height="${bh}" rx="5" class="bar">
          <title>${esc(r.hour)} — ${r.orders} order</title>
        </rect>${label}`;
    })
    .join('');

  $('#hourly-chart').innerHTML = `<svg viewBox="0 0 ${w} ${h}">${bars}</svg>`;

  $('#hourly-body').innerHTML = rows
    .map(
      (r) => `
        <tr>
          <td>${esc(r.hour)}</td>
          <td class="num">${Number(r.orders).toLocaleString('id-ID')}</td>
          <td class="num">Rp ${Number(r.revenue).toLocaleString('id-ID')}</td>
          <td><span class="badge ${r.stuck ? '' : 'ok'}">${r.stuck ? r.stuck + ' stuck' : 'Aman'}</span></td>
        </tr>`
    )
    .join('');
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

init();
