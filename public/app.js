const $ = (s) => document.querySelector(s);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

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
  loadData();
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

async function loadData() {
  try {
    const data = await api('/api/data');
    renderStats(data.stats);
    renderChart(data.revenue);
    renderActivities(data.activities);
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
        <rect x="${x}" y="${y}" width="${bw * 0.6}" height="${bh}" rx="6" class="bar"/>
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

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

init();
