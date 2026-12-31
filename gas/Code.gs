/**
 * Family Archive — Google Apps Script Core Backend (Code.gs)
 * Standard: ANTIGRAVITY WEBAPP MASTER STANDARD v2.1 (Profile A: Vanilla + GAS)
 * Container-bound to: Photo Family sheet
 *
 * SECURITY:
 * - Zero hardcoded passwords, PINs, or Folder IDs in source code.
 * - Configure secrets once via Apps Script UI (Project Settings > Script Properties)
 *   OR run configureScriptSecrets() from Apps Script Editor with your values.
 */

const APP_VERSION = '1.4.0';
const TIMEZONE = 'Asia/Bangkok';
const SESSION_TTL_SEC = 86400; // 24 hours
const PRESENCE_TTL_SEC = 180;  // 3 minutes
const RECORD_LOCK_TTL_SEC = 240; // 4 minutes
const UPLOAD_QUEUE_TTL_SEC = 90;

const SHEET_NAMES = {
  PHOTOS: 'Photos',
  TRIPS: 'Trips',
  CONFIG: 'Config',
  LOGS: 'Activity_Logs'
};

const PHOTO_HEADERS = [
  'id', 'created_at', 'updated_at', 'source_type', 'drive_file_id',
  'image_url', 'caption', 'taken_at', 'latitude', 'longitude',
  'place_name', 'province_or_city', 'country', 'biome_theme', 'trip_name',
  'is_favorite', 'family_group', 'uploaded_by', 'tags', 'dominant_color',
  'request_id', 'status', 'file_size_kb', 'width', 'height'
];

const TRIP_HEADERS = [
  'id', 'created_at', 'updated_at', 'trip_name', 'start_date',
  'end_date', 'cover_photo_id', 'default_theme', 'description'
];

const CONFIG_HEADERS = ['key', 'value', 'description'];

const LOG_HEADERS = [
  'id', 'timestamp', 'actor', 'role', 'action', 'target_id', 'status', 'detail'
];

// ============================================================================
// HTTP ENTRYPOINTS (doGet / doPost)
// ============================================================================

function doGet(e) {
  try {
    const action = (e && e.parameter && e.parameter.action) ? String(e.parameter.action) : 'pingHealth';
    if (action === 'pingHealth') {
      return jsonResponse_(handlePingHealth_());
    }
    return jsonResponse_(errEnvelope_('ERR_BAD_REQUEST', 'Unsupported GET action: ' + action));
  } catch (err) {
    return jsonResponse_(errEnvelope_('ERR_SERVER', String(err && err.message ? err.message : err)));
  }
}

function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const body = JSON.parse(raw);
    const action = String(body.action || '');

    if (action === 'pingHealth') return jsonResponse_(handlePingHealth_());
    if (action === 'login') return jsonResponse_(handleLogin_(body));

    // All other actions require valid session token
    const session = verifySession_(body.token);
    if (!session) {
      return jsonResponse_(errEnvelope_('ERR_AUTH_REQUIRED', 'เซสชันหมดอายุหรือยังไม่ได้เข้าสู่ระบบ กรุณาเข้าสู่ระบบใหม่'));
    }

    switch (action) {
      case 'unlockAdmin': return jsonResponse_(handleUnlockAdmin_(body, session));
      case 'logout': return jsonResponse_(handleLogout_(body.token, session));
      case 'heartbeat': return jsonResponse_(handleHeartbeat_(session));
      case 'listPhotos': return jsonResponse_(handleListPhotos_(body, session));
      case 'uploadPhoto': return jsonResponse_(handleUploadPhoto_(body, session));
      case 'acquireLock': return jsonResponse_(handleAcquireLock_(body.photoId, session));
      case 'releaseLock': return jsonResponse_(handleReleaseLock_(body.photoId, session));
      case 'updatePhoto': return jsonResponse_(handleUpdatePhoto_(body, session));
      case 'batchUpdatePhotos': return jsonResponse_(handleBatchUpdatePhotos_(body, session));
      case 'toggleFavorite': return jsonResponse_(handleToggleFavorite_(body, session));
      case 'archivePhoto': return jsonResponse_(handleArchivePhoto_(body, session));
      case 'restorePhoto': return jsonResponse_(handleRestorePhoto_(body, session));
      case 'permanentDeletePhoto': return jsonResponse_(handlePermanentDeletePhoto_(body, session));
      case 'getDashboardStats': return jsonResponse_(handleGetDashboardStats_(session));
      case 'listLogs': return jsonResponse_(handleListLogs_(body, session));
      case 'saveTrip': return jsonResponse_(handleSaveTrip_(body, session));
      case 'logShare': return jsonResponse_(handleLogShare_(body, session));
      default:
        return jsonResponse_(errEnvelope_('ERR_BAD_REQUEST', 'ไม่รู้จักคำสั่ง: ' + action));
    }
  } catch (err) {
    return jsonResponse_(errEnvelope_('ERR_SERVER', String(err && err.message ? err.message : err)));
  }
}

// ============================================================================
// AUTHENTICATION & SESSION MANAGEMENT (SHA-256 + Salt in Script Properties)
// ============================================================================

function handleLogin_(body) {
  const props = PropertiesService.getScriptProperties();
  const salt = props.getProperty('AUTH_SALT') || '';
  const familyHash = props.getProperty('FAMILY_PASS_HASH') || '';
  const adminHash = props.getProperty('ADMIN_PIN_HASH') || '';

  if (!salt || !familyHash || !adminHash) {
    return errEnvelope_('ERR_CONFIG_MISSING', 'ยังไม่ได้ตั้งค่ารหัสผ่านใน GAS Script Properties (กรุณารัน setupAppSheet และตั้งค่า Secrets ก่อน)');
  }

  const secret = String(body.password || '').trim();
  const mode = String(body.mode || 'MEMBER').toUpperCase();
  const memberGroup = sanitizeText_(body.memberGroup || 'ครอบครัว', 40);
  const displayName = sanitizeText_(body.displayName || memberGroup, 60);

  if (!secret) {
    return errEnvelope_('ERR_INVALID_CREDENTIALS', 'กรุณากรอกรหัสผ่าน');
  }

  const candidateHash = sha256Hex_(salt + ':' + secret);
  let role = '';
  if (mode === 'ADMIN') {
    if (candidateHash !== adminHash) {
      appendLog_(displayName, 'GUEST', 'ADMIN_LOGIN_FAIL', '-', 'FAIL', 'รหัส Admin ไม่ถูกต้อง');
      return errEnvelope_('ERR_INVALID_CREDENTIALS', 'รหัสผู้ดูแลระบบ (Admin) ไม่ถูกต้อง');
    }
    role = 'ADMIN';
  } else {
    if (candidateHash === adminHash) {
      role = 'ADMIN';
    } else if (candidateHash === familyHash) {
      role = 'MEMBER';
    } else {
      appendLog_(displayName, 'GUEST', 'LOGIN_FAIL', '-', 'FAIL', 'รหัสผ่านครอบครัวไม่ถูกต้อง');
      return errEnvelope_('ERR_INVALID_CREDENTIALS', 'รหัสผ่านไม่ถูกต้อง กรุณาลองใหม่');
    }
  }

  const token = Utilities.getUuid();
  const session = {
    token: token,
    role: role,
    memberGroup: memberGroup,
    actor: displayName,
    createdAt: nowIso_()
  };
  CacheService.getScriptCache().put('SESS_' + token, JSON.stringify(session), SESSION_TTL_SEC);
  updatePresence_(session, true);
  appendLog_(displayName, role, role === 'ADMIN' ? 'ADMIN_LOGIN' : 'LOGIN', '-', 'OK', 'กลุ่ม: ' + memberGroup);

  return okEnvelope_('เข้าสู่ระบบสำเร็จ', {
    token: token,
    role: role,
    memberGroup: memberGroup,
    actor: displayName
  });
}

function handleUnlockAdmin_(body, session) {
  const props = PropertiesService.getScriptProperties();
  const salt = props.getProperty('AUTH_SALT') || '';
  const adminHash = props.getProperty('ADMIN_PIN_HASH') || '';
  const pin = String(body.adminPin || '').trim();

  if (!salt || !adminHash) {
    return errEnvelope_('ERR_CONFIG_MISSING', 'ยังไม่ได้ตั้งค่า ADMIN_PIN_HASH ใน Script Properties');
  }
  if (sha256Hex_(salt + ':' + pin) !== adminHash) {
    appendLog_(session.actor, session.role, 'ADMIN_UNLOCK_FAIL', '-', 'FAIL', 'รหัส Admin ไม่ถูกต้อง');
    return errEnvelope_('ERR_INVALID_CREDENTIALS', 'รหัส Admin ไม่ถูกต้อง');
  }

  session.role = 'ADMIN';
  CacheService.getScriptCache().put('SESS_' + session.token, JSON.stringify(session), SESSION_TTL_SEC);
  updatePresence_(session, true);
  appendLog_(session.actor, 'ADMIN', 'ADMIN_UNLOCK', '-', 'OK', 'เปิดใช้งานโหมดผู้ดูแลระบบ');

  return okEnvelope_('ปลดล็อกโหมดผู้ดูแลระบบเรียบร้อย', { role: 'ADMIN', actor: session.actor });
}

function handleLogout_(token, session) {
  const cache = CacheService.getScriptCache();
  cache.remove('SESS_' + token);
  updatePresence_(session, false);
  appendLog_(session.actor, session.role, 'LOGOUT', '-', 'OK', 'ออกจากระบบ');
  return okEnvelope_('ออกจากระบบเรียบร้อย', { loggedOut: true });
}

function verifySession_(token) {
  if (!token) return null;
  const raw = CacheService.getScriptCache().get('SESS_' + String(token));
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch (e) {
    return null;
  }
}

// ============================================================================
// UPLOAD PIPELINE (FIFO LockService + CacheService Queue + Idempotent + EXIF/Geo)
// ============================================================================

function handleUploadPhoto_(body, session) {
  const requestId = sanitizeText_(body.requestId || '', 80);
  if (!requestId) {
    return errEnvelope_('ERR_BAD_REQUEST', 'ต้องระบุ requestId เพื่อป้องกันการบันทึกซ้ำ');
  }

  const cache = CacheService.getScriptCache();
  const cachedResp = cache.get('REQ_' + requestId);
  if (cachedResp) {
    return okEnvelope_('ภาพนี้ถูกบันทึกแล้ว (Idempotent)', JSON.parse(cachedResp));
  }

  const base64Data = String(body.base64Data || '');
  if (!base64Data) {
    return errEnvelope_('ERR_BAD_REQUEST', 'ไม่พบข้อมูลภาพสำหรับอัปโหลด');
  }

  const formatInfo = resolveAllowedImageExt_(body.mimeType, body.fileName);
  if (!formatInfo) {
    return errEnvelope_('ERR_UNSUPPORTED_FORMAT', 'ไม่รองรับนามสกุลไฟล์นี้ (อนุญาตเฉพาะ JPG, PNG, WebP, GIF, HEIC, AVIF, BMP, TIFF)');
  }

  const rootFolderId = PropertiesService.getScriptProperties().getProperty('UPLOADS_FOLDER_ID') || '';
  if (!rootFolderId) {
    return errEnvelope_('ERR_CONFIG_MISSING', 'ยังไม่ได้ตั้งค่า UPLOADS_FOLDER_ID ใน Script Properties');
  }

  const queueTicket = registerUploadQueue_(session.actor, requestId);

  try {
    // STEP 1 (NO LOCK): Decode payload, validate size <= 12 MB, and reverse geocode
    const cleanB64 = base64Data.indexOf(',') > -1 ? base64Data.split(',')[1] : base64Data;
    const bytes = Utilities.base64Decode(cleanB64);
    if (bytes.length > 12 * 1024 * 1024) {
      return errEnvelope_('ERR_FILE_TOO_LARGE', 'ขนาดไฟล์เกิน 12 MB กรุณาย่อขนาดภาพก่อนอัปโหลด');
    }

    const takenAt = normalizeDateCell_(sanitizeText_(body.takenAt || nowIso_(), 40));
    const dateParts = extractYearMonth_(takenAt);
    const safeBase = sanitizeText_(body.fileName || 'family_photo', 80).replace(/\.[^.]+$/, '').replace(/[^\w\-.ก-๙]/g, '_');
    const safeFileName = safeBase + '_' + Utilities.getUuid().slice(0, 6) + formatInfo.ext;
    const blob = Utilities.newBlob(bytes, formatInfo.mime, safeFileName);
    const fileSizeKb = Math.max(1, Math.round((bytes.length / 1024) * 100) / 100);

    const lat = body.latitude !== '' && body.latitude !== null && body.latitude !== undefined ? Number(body.latitude) : '';
    const lng = body.longitude !== '' && body.longitude !== null && body.longitude !== undefined ? Number(body.longitude) : '';
    let placeName = sanitizeText_(body.placeName || '', 120);
    let provinceOrCity = sanitizeText_(body.provinceOrCity || '', 80);
    let country = sanitizeText_(body.country || '', 80);

    if (lat !== '' && lng !== '' && !isNaN(lat) && !isNaN(lng) && (!placeName || !provinceOrCity)) {
      const geo = reverseGeocodeSafe_(lat, lng);
      if (!placeName && geo.placeName) placeName = geo.placeName;
      if (!provinceOrCity && geo.provinceOrCity) provinceOrCity = geo.provinceOrCity;
      if (!country && geo.country) country = geo.country;
    }

    // STEP 2 (FAST LOCK < 500ms): Ensure Uploads/YYYY/MM folder exists without duplicates
    let monthFolder = null;
    const folderLock = LockService.getScriptLock();
    if (!folderLock.tryLock(10000)) {
      return errEnvelope_('ERR_QUEUE_BUSY', 'มีสมาชิกท่านอื่นกำลังอัปโหลดอยู่ ระบบจะจัดคิวให้อัตโนมัติ', {
        queueInfo: getUploadQueueSnapshot_(),
        ticket: queueTicket
      });
    }
    try {
      const rootFolder = DriveApp.getFolderById(rootFolderId);
      const yearFolder = getOrCreateSubfolder_(rootFolder, dateParts.year);
      monthFolder = getOrCreateSubfolder_(yearFolder, dateParts.month);
    } finally {
      folderLock.releaseLock();
    }

    // STEP 3 (NO LOCK — [GAS-LOCK-FAST]): Upload file to Drive outside lock so other users aren't blocked
    const file = monthFolder.createFile(blob);
    const fileId = file.getId();

    // STEP 4 (FAST LOCK < 500ms): Deduplicate requestId + appendRow to Sheet
    const sheetLock = LockService.getScriptLock();
    if (!sheetLock.tryLock(10000)) {
      return errEnvelope_('ERR_QUEUE_BUSY', 'ระบบกำลังบันทึกข้อมูลอื่นอยู่ ระบบจะลองใหม่ให้อัตโนมัติ', {
        queueInfo: getUploadQueueSnapshot_(),
        ticket: queueTicket
      });
    }
    try {
      const ss = getSpreadsheet_();
      const photoSheet = ss.getSheetByName(SHEET_NAMES.PHOTOS);
      if (!photoSheet) {
        return errEnvelope_('ERR_CONFIG_MISSING', 'ไม่พบแท็บ Photos กรุณารัน initFamilyArchiveSheets() ก่อน');
      }

      const existing = findPhotoByColumn_(photoSheet, 'request_id', requestId);
      if (existing) {
        cache.put('REQ_' + requestId, JSON.stringify({ photo: existing.record, duplicate: true }), 3600);
        return okEnvelope_('ภาพนี้ถูกบันทึกแล้ว (Idempotent)', { photo: existing.record, duplicate: true });
      }

      const now = nowIso_();
      const photoId = 'PH_' + Utilities.getUuid().slice(0, 12);
      const biomeTheme = inferBiome_(body.biomeTheme, placeName + ' ' + provinceOrCity);
      const record = {
        id: photoId,
        created_at: now,
        updated_at: now,
        source_type: sanitizeText_(body.sourceType || 'MANUAL_UPLOAD', 30),
        drive_file_id: fileId,
        image_url: 'https://drive.google.com/thumbnail?id=' + fileId + '&sz=w1600',
        caption: sanitizeText_(body.caption || '', 400),
        taken_at: takenAt,
        latitude: lat,
        longitude: lng,
        place_name: placeName,
        province_or_city: provinceOrCity,
        country: country,
        biome_theme: biomeTheme,
        trip_name: sanitizeText_(body.tripName || '', 120),
        is_favorite: false,
        family_group: sanitizeText_(body.familyGroup || session.memberGroup || 'ครอบครัว', 120),
        uploaded_by: session.actor,
        tags: sanitizeText_(body.tags || '', 200),
        dominant_color: sanitizeColor_(body.dominantColor || '#6360E8'),
        request_id: requestId,
        status: 'ACTIVE',
        file_size_kb: fileSizeKb,
        width: Number(body.width) || 0,
        height: Number(body.height) || 0
      };

      photoSheet.appendRow(formatPhotoRowForSheet_(record));
      cache.remove('STORAGE_QUOTA_CACHE');
      cache.put('REQ_' + requestId, JSON.stringify({ photo: record, duplicate: false }), 3600);

      appendLog_(session.actor, session.role, 'UPLOAD', photoId, 'OK',
        (provinceOrCity || placeName || 'ไม่ระบุสถานที่') + ' (' + formatInfo.ext + ', ' + fileSizeKb + ' KB)');

      return okEnvelope_('อัปโหลดและบันทึกภาพเรียบร้อย', {
        photo: record,
        queueInfo: getUploadQueueSnapshot_()
      });
    } finally {
      sheetLock.releaseLock();
    }
  } finally {
    unregisterUploadQueue_(requestId);
  }
}

// ============================================================================
// PHOTO LIST, EDIT, FAVORITE, SOFT-DELETE & RESTORE
// ============================================================================

function handleListPhotos_(body, session) {
  const ss = getSpreadsheet_();
  const photoSheet = ss.getSheetByName(SHEET_NAMES.PHOTOS);
  const tripSheet = ss.getSheetByName(SHEET_NAMES.TRIPS);
  const configSheet = ss.getSheetByName(SHEET_NAMES.CONFIG);

  const includeArchived = Boolean(body.includeArchived) && session.role === 'ADMIN';
  const allPhotos = readTableObjects_(photoSheet, PHOTO_HEADERS);
  const photos = allPhotos.filter(function (p) {
    if (p.status === 'DELETED') return false;
    if (p.status === 'ARCHIVED') return includeArchived;
    return true;
  });

  const trips = readTableObjects_(tripSheet, TRIP_HEADERS);
  const configRows = readTableObjects_(configSheet, CONFIG_HEADERS);
  const configMap = {};
  configRows.forEach(function (r) { configMap[r.key] = r.value; });

  return okEnvelope_('โหลดข้อมูลสำเร็จ', {
    photos: photos,
    trips: trips,
    config: configMap,
    presence: getPresenceSummary_()
  });
}

function handleUpdatePhoto_(body, session) {
  const photoId = sanitizeText_(body.photoId || '', 60);
  const patch = body.patch || {};
  const expectedUpdatedAt = String(body.expectedUpdatedAt || '');
  if (!photoId) return errEnvelope_('ERR_BAD_REQUEST', 'ไม่พบรหัสภาพ (photoId)');

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) {
    return errEnvelope_('ERR_QUEUE_BUSY', 'ระบบกำลังบันทึกข้อมูลอื่นอยู่ กรุณาลองอีกครั้ง');
  }
  try {
    const ss = getSpreadsheet_();
    const sheet = ss.getSheetByName(SHEET_NAMES.PHOTOS);
    const found = findPhotoByColumn_(sheet, 'id', photoId);
    if (!found) return errEnvelope_('ERR_NOT_FOUND', 'ไม่พบภาพที่ต้องการแก้ไข');

    // Enforce Option A RBAC on server
    const isOwner = String(found.record.uploaded_by || '') === session.actor;
    if (session.role !== 'ADMIN' && !isOwner) {
      return errEnvelope_('ERR_FORBIDDEN', 'สมาชิกปกติแก้ไขได้เฉพาะภาพที่ตนเองอัปโหลด (หรือปลดล็อกโหมด Admin)');
    }

    const expMs = parseIsoMs_(expectedUpdatedAt);
    const curMs = parseIsoMs_(found.record.updated_at);
    if (expMs > 0 && curMs > 0 && Math.abs(curMs - expMs) > 2000) {
      return errEnvelope_('ERR_CONFLICT_STALE', 'ข้อมูลภาพนี้ถูกแก้ไขโดยผู้อื่นแล้ว กรุณาดึงข้อมูลล่าสุดก่อนบันทึกใหม่');
    }

    const editableFields = [
      'caption', 'taken_at', 'place_name', 'province_or_city', 'country',
      'biome_theme', 'trip_name', 'family_group', 'tags', 'latitude', 'longitude'
    ];
    editableFields.forEach(function (field) {
      if (Object.prototype.hasOwnProperty.call(patch, field)) {
        if (field === 'latitude' || field === 'longitude') {
          found.record[field] = patch[field] === '' ? '' : Number(patch[field]);
        } else if (field === 'taken_at') {
          found.record[field] = normalizeDateCell_(sanitizeText_(patch[field], 40));
        } else {
          found.record[field] = sanitizeText_(patch[field], 400);
        }
      }
    });
    found.record.updated_at = nowIso_();

    sheet.getRange(found.rowIndex, 1, 1, PHOTO_HEADERS.length).setValues([formatPhotoRowForSheet_(found.record)]);
    releaseRecordLockInternal_(photoId, session.actor);
    appendLog_(session.actor, session.role, 'EDIT', photoId, 'OK', 'แก้ไขข้อมูลภาพ: ' + (found.record.caption || photoId));

    return okEnvelope_('บันทึกการแก้ไขเรียบร้อย', { photo: found.record });
  } finally {
    lock.releaseLock();
  }
}

function handleToggleFavorite_(body, session) {
  const photoId = sanitizeText_(body.photoId || '', 60);
  if (!photoId) return errEnvelope_('ERR_BAD_REQUEST', 'ไม่พบรหัสภาพ');
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return errEnvelope_('ERR_QUEUE_BUSY', 'กรุณาลองอีกครั้ง');
  try {
    const sheet = getSpreadsheet_().getSheetByName(SHEET_NAMES.PHOTOS);
    const found = findPhotoByColumn_(sheet, 'id', photoId);
    if (!found) return errEnvelope_('ERR_NOT_FOUND', 'ไม่พบภาพ');
    found.record.is_favorite = Boolean(body.isFavorite);
    found.record.updated_at = nowIso_();
    sheet.getRange(found.rowIndex, 1, 1, PHOTO_HEADERS.length).setValues([formatPhotoRowForSheet_(found.record)]);
    return okEnvelope_('อัปเดตรายการโปรดแล้ว', { photo: found.record });
  } finally {
    lock.releaseLock();
  }
}

function handleArchivePhoto_(body, session) {
  const photoId = sanitizeText_(body.photoId || '', 60);
  if (!photoId) return errEnvelope_('ERR_BAD_REQUEST', 'ไม่พบรหัสภาพ');
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return errEnvelope_('ERR_QUEUE_BUSY', 'กรุณาลองอีกครั้ง');
  try {
    const sheet = getSpreadsheet_().getSheetByName(SHEET_NAMES.PHOTOS);
    const found = findPhotoByColumn_(sheet, 'id', photoId);
    if (!found) return errEnvelope_('ERR_NOT_FOUND', 'ไม่พบภาพ');

    const isOwner = String(found.record.uploaded_by || '') === session.actor;
    if (session.role !== 'ADMIN' && !isOwner) {
      return errEnvelope_('ERR_FORBIDDEN', 'ลบได้เฉพาะภาพที่ตนเองอัปโหลด หรือใช้โหมด Admin');
    }

    found.record.status = 'ARCHIVED';
    found.record.updated_at = nowIso_();
    sheet.getRange(found.rowIndex, 1, 1, PHOTO_HEADERS.length).setValues([formatPhotoRowForSheet_(found.record)]);
    appendLog_(session.actor, session.role, 'ARCHIVE', photoId, 'OK', 'ย้ายลงถังขยะ: ' + (found.record.caption || photoId));
    return okEnvelope_('ย้ายภาพไปยังถังขยะแล้ว (Admin สามารถกู้คืนได้)', { photoId: photoId, status: 'ARCHIVED' });
  } finally {
    lock.releaseLock();
  }
}
