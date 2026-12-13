/**
 * Family Archive — Shared GAS Internal Utilities (Utils.gs)
 * Standard: ANTIGRAVITY WEBAPP MASTER STANDARD v2.1
 */

function getSpreadsheet_() {
  const ssId = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  return ssId ? SpreadsheetApp.openById(ssId) : SpreadsheetApp.getActiveSpreadsheet();
}

function ensureSheetWithHeaders_(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) sheet = ss.insertSheet(name);
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function readTableObjects_(sheet, headers) {
  if (!sheet || sheet.getLastRow() < 2) return [];
  const data = sheet.getRange(2, 1, sheet.getLastRow() - 1, headers.length).getValues();
  return data.map(function (row) {
    const obj = {};
    headers.forEach(function (h, i) { obj[h] = row[i]; });
    return obj;
  });
}

function findPhotoByColumn_(sheet, colName, value) {
  const colIdx = PHOTO_HEADERS.indexOf(colName);
  if (colIdx === -1 || sheet.getLastRow() < 2) return null;
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, PHOTO_HEADERS.length).getValues();
  for (let i = 0; i < rows.length; i++) {
    if (String(rows[i][colIdx]) === String(value)) {
      const record = {};
      PHOTO_HEADERS.forEach(function (h, j) { record[h] = rows[i][j]; });
      return { rowIndex: i + 2, record: record };
    }
  }
  return null;
}

function getOrCreateSubfolder_(parent, name) {
  const it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}

function extractYearMonth_(isoStr) {
  const m = String(isoStr || '').match(/^(\d{4})-(\d{2})/);
  if (m) return { year: m[1], month: m[2] };
  const now = new Date();
  return {
    year: Utilities.formatDate(now, TIMEZONE, 'yyyy'),
    month: Utilities.formatDate(now, TIMEZONE, 'MM')
  };
}

function reverseGeocodeSafe_(lat, lng) {
  try {
    const res = Maps.newGeocoder().setLanguage('th').reverseGeocode(lat, lng);
    if (!res || res.status !== 'OK' || !res.results || !res.results.length) return {};
    const first = res.results[0];
    let province = '';
    let country = '';
    let place = '';
    (first.address_components || []).forEach(function (c) {
      if (c.types.indexOf('administrative_area_level_1') > -1) province = c.long_name;
      if (c.types.indexOf('country') > -1) country = c.long_name;
      if (!place && (c.types.indexOf('locality') > -1 || c.types.indexOf('sublocality') > -1 || c.types.indexOf('point_of_interest') > -1)) {
        place = c.long_name;
      }
    });
    return {
      placeName: place || first.formatted_address || '',
      provinceOrCity: province || place || '',
      country: country || ''
    };
  } catch (e) {
    return {};
  }
}

function inferBiome_(explicitBiome, text) {
  const allowed = ['COASTAL', 'MOUNTAIN', 'URBAN', 'HERITAGE'];
  const upper = String(explicitBiome || '').toUpperCase();
  if (allowed.indexOf(upper) > -1) return upper;
  const s = String(text || '').toLowerCase();
  if (/หาด|ทะเล|เกาะ|beach|coast|sea|ภูเก็ต|กระบี่|สมุย|พัทยา|หัวหิน/.test(s)) return 'COASTAL';
  if (/ดอย|ภู|เขา|ป่า|น้ำตก|เชียงใหม่|เชียงราย|น่าน|แม่ฮ่องสอน|mountain|forest/.test(s)) return 'MOUNTAIN';
  if (/วัด|โบราณ|อยุธยา|สุโขทัย|temple|heritage|palace/.test(s)) return 'HERITAGE';
  return 'URBAN';
}

function appendLog_(actor, role, action, targetId, status, detail) {
  try {
    const sheet = getSpreadsheet_().getSheetByName(SHEET_NAMES.LOGS);
    if (!sheet) return;
    sheet.appendRow([
      'LG_' + Utilities.getUuid().slice(0, 10),
      nowIso_(),
      sanitizeText_(actor || '-', 60),
      sanitizeText_(role || '-', 20),
      sanitizeText_(action || '-', 40),
      sanitizeText_(targetId || '-', 60),
      sanitizeText_(status || 'OK', 20),
      sanitizeText_(detail || '', 400)
    ]);
  } catch (e) {
    // Non-fatal logging fallback
  }
}

function sha256Hex_(input) {
  const rawHash = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(input), Utilities.Charset.UTF_8);
  return rawHash.map(function (b) {
    const v = b < 0 ? b + 256 : b;
    return (v < 16 ? '0' : '') + v.toString(16);
  }).join('');
}

function nowIso_() {
  return Utilities.formatDate(new Date(), TIMEZONE, "yyyy-MM-dd'T'HH:mm:ssXXX");
}

function sanitizeText_(val, maxLen) {
  return String(val === null || val === undefined ? '' : val).trim().slice(0, maxLen || 255);
}

function sanitizeColor_(val) {
  return /^#[0-9a-fA-F]{6}$/.test(String(val || '')) ? String(val) : '#924700';
}

function okEnvelope_(message, data) {
  return {
    ok: true,
    code: 'OK',
    message: message || 'OK',
    meta: { appVersion: APP_VERSION, serverTime: nowIso_() },
    data: data || {}
  };
}

function errEnvelope_(code, message, data) {
  return {
    ok: false,
    code: code || 'ERR_SERVER',
    message: message || 'เกิดข้อผิดพลาด',
    meta: { appVersion: APP_VERSION, serverTime: nowIso_() },
    data: data || null
  };
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
