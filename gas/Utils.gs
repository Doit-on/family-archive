/**
 * Family Archive — Shared GAS Internal Utilities (Utils.gs)
 * Standard: ANTIGRAVITY WEBAPP MASTER STANDARD v2.2.10
 * - Normalizes Sheet Date objects to Asia/Bangkok ISO (+07:00) on read
 * - Protects against Sheet Formula Injection ([SEC-API-SHIELD])
 * - Enforces strict safe image MIME/extension allowlist
 */

const DATE_FIELDS = ['created_at', 'updated_at', 'taken_at', 'timestamp'];

const ALLOWED_IMAGE_MIMES = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/pjpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/heic': '.heic',
  'image/heif': '.heif',
  'image/avif': '.avif',
  'image/bmp': '.bmp',
  'image/x-ms-bmp': '.bmp',
  'image/tiff': '.tiff'
};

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

function normalizeDateCell_(val) {
  if (val === null || val === undefined || val === '') return '';
  if (Object.prototype.toString.call(val) === '[object Date]' && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, TIMEZONE, "yyyy-MM-dd'T'HH:mm:ssXXX");
  }
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(\.\d+)?Z$/.test(s)) {
    const d = new Date(s);
    if (!isNaN(d.getTime())) return Utilities.formatDate(d, TIMEZONE, "yyyy-MM-dd'T'HH:mm:ssXXX");
  }
  return s;
}

function parseIsoMs_(val) {
  if (!val) return 0;
  const s = normalizeDateCell_(val);
  const d = new Date(s);
  return isNaN(d.getTime()) ? 0 : d.getTime();
}

function readTableObjects_(sheet, headers) {
  if (!sheet || sheet.getLastRow() < 2) return [];
  const data = sheet.getRange(2, 1, sheet.getLastRow() - 1, headers.length).getValues();
  return data.map(function (row) {
    const obj = {};
    headers.forEach(function (h, i) {
      obj[h] = DATE_FIELDS.indexOf(h) > -1 ? normalizeDateCell_(row[i]) : row[i];
    });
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
      PHOTO_HEADERS.forEach(function (h, j) {
        record[h] = DATE_FIELDS.indexOf(h) > -1 ? normalizeDateCell_(rows[i][j]) : rows[i][j];
      });
      return { rowIndex: i + 2, record: record };
    }
  }
  return null;
}

function sanitizeSheetCell_(val) {
  if (typeof val !== 'string') return val;
  const cleaned = val.replace(/\r/g, '');
  return /^[=+\-@\t]/.test(cleaned) ? "'" + cleaned : cleaned;
}

function formatPhotoRowForSheet_(record) {
  return PHOTO_HEADERS.map(function (h) {
    const v = record[h];
    if (DATE_FIELDS.indexOf(h) > -1 && v) {
      return "'" + normalizeDateCell_(v);
    }
    return sanitizeSheetCell_(v);
  });
}

function resolveAllowedImageExt_(mimeType, fileName) {
  const lowerMime = String(mimeType || '').toLowerCase().split(';')[0].trim();
  const lowerName = String(fileName || '').toLowerCase();
  if (/\.(svg|html|htm|js|mjs|exe|bat|cmd|ps1|sh|php)$/i.test(lowerName) || /svg|html|javascript/.test(lowerMime)) {
    return null;
  }
  if (ALLOWED_IMAGE_MIMES[lowerMime]) {
    return { mime: lowerMime, ext: ALLOWED_IMAGE_MIMES[lowerMime] };
  }
  const m = lowerName.match(/\.(jpg|jpeg|jfif|png|webp|gif|heic|heif|avif|bmp|tif|tiff)$/);
  if (m) {
    const extMap = {
      jpg: { mime: 'image/jpeg', ext: '.jpg' },
      jpeg: { mime: 'image/jpeg', ext: '.jpg' },
      jfif: { mime: 'image/jpeg', ext: '.jpg' },
      png: { mime: 'image/png', ext: '.png' },
      webp: { mime: 'image/webp', ext: '.webp' },
      gif: { mime: 'image/gif', ext: '.gif' },
      heic: { mime: 'image/heic', ext: '.heic' },
      heif: { mime: 'image/heif', ext: '.heif' },
      avif: { mime: 'image/avif', ext: '.avif' },
      bmp: { mime: 'image/bmp', ext: '.bmp' },
      tif: { mime: 'image/tiff', ext: '.tiff' },
      tiff: { mime: 'image/tiff', ext: '.tiff' }
    };
    return extMap[m[1]] || null;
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
      "'" + nowIso_(),
      sanitizeSheetCell_(sanitizeText_(actor || '-', 60)),
      sanitizeSheetCell_(sanitizeText_(role || '-', 20)),
      sanitizeSheetCell_(sanitizeText_(action || '-', 40)),
      sanitizeSheetCell_(sanitizeText_(targetId || '-', 60)),
      sanitizeSheetCell_(sanitizeText_(status || 'OK', 20)),
      sanitizeSheetCell_(sanitizeText_(detail || '', 400))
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
