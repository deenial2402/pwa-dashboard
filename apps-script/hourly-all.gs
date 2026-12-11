/**
 * HOURLY - Apps Script (satu file)
 *
 * Berisi dua bagian:
 * 1. Sinkronisasi data untuk website (syncHourly, installTriggers)
 * 2. Bot Seatalk per jam (tick, testKirim, installBotTrigger)
 *
 * Script Properties yang dibutuhkan:
 *   BOT_SECRET     : sama dengan BOT_SECRET di Vercel
 *   VERCEL_BYPASS  : Protection Bypass dari Vercel
 *
 * Trigger dipasang dengan dua fungsi:
 *   installTriggers()    -> untuk sinkronisasi website
 *   installBotTrigger()  -> untuk bot Seatalk
 * Keduanya hanya menghapus trigger miliknya sendiri.
 */

/* ================= 1. SINKRONISASI WEBSITE ================= */

const SOURCE_TAB = 'Report Hourly';
const SOURCE_RANGE = 'B2:Z31';
const SYNC_TAB = '_sync';

function syncHourly() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const src = ss.getSheetByName(SOURCE_TAB);
  if (!src) throw new Error('Tab "' + SOURCE_TAB + '" tidak ditemukan');

  let sync = ss.getSheetByName(SYNC_TAB);
  if (!sync) {
    sync = ss.insertSheet(SYNC_TAB);
    sync.hideSheet();
  }

  const values = src.getRange(SOURCE_RANGE).getDisplayValues();
  const hash = md5_(JSON.stringify(values));

  const current = sync.getRange('A1').getValue();
  if (current !== hash) {
    sync.getRange('A1').setValue(hash);
    sync.getRange('B1').setValue(new Date());
  }
}

function installTriggers() {
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === 'syncHourly')
    .forEach((t) => ScriptApp.deleteTrigger(t));

  ScriptApp.newTrigger('syncHourly')
    .forSpreadsheet(SpreadsheetApp.getActive())
    .onEdit()
    .create();

  ScriptApp.newTrigger('syncHourly')
    .timeBased()
    .everyMinutes(1)
    .create();
}

/* ================= 2. BOT SEATALK ================= */

const CONFIG = {
  SHEET_TAB: 'Report Hourly',
  RANGE: 'B2:Z31',
  BOT_TAB: '_bot',
  BOT_URL: 'https://pwa-dashboard-wine.vercel.app/api/seatalk',
  STABLE_MINUTES: 7,
  TZ: 'Asia/Jakarta',
  FIRST_ROW: 2,
  FIRST_COL: 2,
};

function installBotTrigger() {
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === 'tick')
    .forEach((t) => ScriptApp.deleteTrigger(t));

  ScriptApp.newTrigger('tick').timeBased().everyMinutes(1).create();
}

/** Dijalankan setiap 1 menit oleh trigger. */
function tick() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const src = ss.getSheetByName(CONFIG.SHEET_TAB);
  if (!src) throw new Error('Tab "' + CONFIG.SHEET_TAB + '" tidak ditemukan');

  const bot = getBotSheet_(ss);
  const props = PropertiesService.getScriptProperties();
  const now = new Date();
  const today = fmt_(now, 'yyyy-MM-dd');
  const hour = Number(fmt_(now, 'H'));
  const yesterday = fmt_(new Date(now.getTime() - 86400000), 'yyyy-MM-dd');

  const range = src.getRange(CONFIG.RANGE);
  const grid = range.getDisplayValues();
  const fp = md5_(JSON.stringify(grid));

  let changeAt = Number(props.getProperty('lastChange') || 0);
  const changed = fp !== props.getProperty('lastFp');
  if (changed) {
    changeAt = now.getTime();
    props.setProperties({ lastFp: fp, lastChange: String(changeAt) });
  }

  const curRow = findHourRow_(grid, hour);
  if (changed && curRow >= 0 && isComplete_(grid[curRow])) {
    saveSnapshot_(bot, 'h:' + today + ' ' + pad_(hour), grid, getMerges_(range));
  }

  if (!changeAt || now.getTime() - changeAt < CONFIG.STABLE_MINUTES * 60000) return;

  const prevHour = (hour + 23) % 24;
  const candidates = [
    'h:' + today + ' ' + pad_(hour),
    'h:' + (hour === 0 ? yesterday : today) + ' ' + pad_(prevHour),
  ];

  candidates.forEach((key) => {
    if (isSent_(bot, key)) return;
    const snap = getSnapshot_(bot, key);
    if (snap) sendSnapshot_(bot, key, snap, false);
  });
}

/** Tes manual: kirim snapshot terakhir tanpa menunggu 7 menit. */
function testKirim() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const bot = getBotSheet_(ss);
  const last = bot.getLastRow();
  if (last < 1) throw new Error('Belum ada snapshot di tab _bot');
  const key = bot.getRange(last, 1).getValue();
  const snap = getSnapshot_(bot, key);
  if (!snap) throw new Error('Snapshot kosong untuk ' + key);

  sendSnapshot_(bot, key, snap, true);
  console.log('Tes kirim berhasil untuk ' + key);
}

function sendSnapshot_(bot, key, snap, throwOnError) {
  const parts = key.replace('h:', '').split(' ');
  const [y, m, d] = parts[0].split('-');
  const hh = parts[1];
  const title = 'Report Hourly ' + d + '/' + m + '/' + y + ' ' + hh + ':00-' + hh + ':59';

  const props = PropertiesService.getScriptProperties();
  const secret = props.getProperty('BOT_SECRET');
  if (!secret) throw new Error('BOT_SECRET belum diisi di Script Properties');
  const bypass = props.getProperty('VERCEL_BYPASS');
  if (!bypass) throw new Error('VERCEL_BYPASS belum diisi di Script Properties');

  const res = UrlFetchApp.fetch(CONFIG.BOT_URL, {
    method: 'post',
    contentType: 'application/json',
    headers: {
      'x-bot-secret': secret,
      'x-vercel-protection-bypass': bypass,
    },
    payload: JSON.stringify({ title: title, rows: snap.rows, merges: snap.merges }),
    muteHttpExceptions: true,
  });

  const code = res.getResponseCode();
  if (code === 200) {
    markSent_(bot, key);
    return;
  }
  const msg = 'Gagal kirim ' + key + ': HTTP ' + code + ' ' + res.getContentText().slice(0, 200);
  if (throwOnError) throw new Error(msg);
  console.error(msg);
}

/* ---------- Penyimpanan di tab _bot ---------- */

function getBotSheet_(ss) {
  let sh = ss.getSheetByName(CONFIG.BOT_TAB);
  if (!sh) {
    sh = ss.insertSheet(CONFIG.BOT_TAB);
    sh.hideSheet();
  }
  return sh;
}

function findKeyRow_(bot, key) {
  const last = bot.getLastRow();
  if (last < 1) return -1;
  const keys = bot.getRange(1, 1, last, 1).getValues();
  for (let i = 0; i < keys.length; i++) {
    if (keys[i][0] === key) return i + 1;
  }
  return -1;
}

function saveSnapshot_(bot, key, grid, merges) {
  const json = JSON.stringify({ rows: grid, merges: merges });
  const row = findKeyRow_(bot, key);
  if (row < 0) {
    bot.appendRow([key, json, '']);
  } else {
    bot.getRange(row, 2).setValue(json);
  }
}

function getSnapshot_(bot, key) {
  const row = findKeyRow_(bot, key);
  if (row < 0) return null;
  const json = bot.getRange(row, 2).getValue();
  return json ? JSON.parse(json) : null;
}

function isSent_(bot, key) {
  const row = findKeyRow_(bot, key);
  return row > 0 && bot.getRange(row, 3).getValue() !== '';
}

function markSent_(bot, key) {
  const row = findKeyRow_(bot, key);
  if (row > 0) bot.getRange(row, 3).setValue(new Date());
}

/* ---------- Helper ---------- */

function findHourRow_(grid, hour) {
  for (let r = 0; r < grid.length; r++) {
    const m = String(grid[r][0]).match(/^(\d{1,2}):00/);
    if (m && Number(m[1]) === hour) return r;
  }
  return -1;
}

function isComplete_(row) {
  // Kolom C..G: Inbound, P. Packed, Bagging, P. Loading, Outbound
  return [1, 2, 3, 4, 5].every((i) => String(row[i] || '').trim() !== '');
}

function getMerges_(range) {
  return range
    .getMergedRanges()
    .map((m) => ({
      r: m.getRow() - CONFIG.FIRST_ROW,
      c: m.getColumn() - CONFIG.FIRST_COL,
      rs: m.getNumRows(),
      cs: m.getNumColumns(),
    }))
    .filter((m) => m.r >= 0 && m.c >= 0);
}

function md5_(str) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, str)
    .map((b) => ((b < 0 ? b + 256 : b).toString(16)).padStart(2, '0'))
    .join('');
}

function fmt_(date, pattern) {
  return Utilities.formatDate(date, CONFIG.TZ, pattern);
}

function pad_(h) {
  return String(h).padStart(2, '0');
}
