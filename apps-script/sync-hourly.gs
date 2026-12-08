const SOURCE_TAB = 'Report Hourly';
const SOURCE_RANGE = 'B2:Z31';
const SYNC_TAB = '_sync';

/**
 * Menghitung sidik jari data B2:Z31 dan menyimpannya di tab _sync.
 * Website membaca sel A1 tab ini untuk tahu kapan harus memuat ulang.
 */
function syncHourly() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const src = ss.getSheetByName(SOURCE_TAB);
  if (!src) throw new Error('Tab "' + SOURCE_TAB + '" tidak ditemukan');

  let sync = ss.getSheetByName(SYNC_TAB);
  if (!sync) {
    sync = ss.insertSheet(SYNC_TAB);
    sync.hideSheet();
  }

  // Nilai yang tampil (sudah termasuk hasil formula)
  const values = src.getRange(SOURCE_RANGE).getDisplayValues();
  const digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.MD5,
    JSON.stringify(values)
  );
  const hash = digest
    .map((b) => ((b < 0 ? b + 256 : b).toString(16)).padStart(2, '0'))
    .join('');

  // Tulis hanya jika berubah, agar tidak membuat update yang tidak perlu
  const current = sync.getRange('A1').getValue();
  if (current !== hash) {
    sync.getRange('A1').setValue(hash);
    sync.getRange('B1').setValue(new Date());
  }
}

/**
 * Jalankan SEKALI dari editor Apps Script untuk memasang trigger.
 * - onEdit: langsung saat ada yang mengetik atau mengubah sel secara manual
 * - time-driven tiap 1 menit: menangkap perubahan dari formula atau IMPORTRANGE
 */
function installTriggers() {
  ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));

  ScriptApp.newTrigger('syncHourly')
    .forSpreadsheet(SpreadsheetApp.getActive())
    .onEdit()
    .create();

  ScriptApp.newTrigger('syncHourly')
    .timeBased()
    .everyMinutes(1)
    .create();
}
