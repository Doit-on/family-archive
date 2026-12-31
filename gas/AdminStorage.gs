/**
 * Family Archive — GAS Admin, Storage Dashboard, Presence & Setup Module (AdminStorage.gs)
 * Standard: ANTIGRAVITY WEBAPP MASTER STANDARD v2.1
 *
 * ZERO-DESTRUCTION LOCK:
 * - No top-level function deletes/clears sheets or trashes files.
 * - Permanent delete is ONLY accessible via authenticated ADMIN doPost + confirmToken + Backup Log.
 */

// ============================================================================
// ONE-TIME SETUP HELPERS (Safe to run from Apps Script Editor — Non-Destructive)
// ============================================================================

/**
 * Safely creates any missing tabs (Photos, Trips, Config, Activity_Logs)
 * and inserts headers ONLY if a tab is empty. Never overwrites existing rows.
 */
function initFamilyArchiveSheets() {
  const ss = getSpreadsheet_();
  ensureSheetWithHeaders_(ss, SHEET_NAMES.PHOTOS, PHOTO_HEADERS);
  ensureSheetWithHeaders_(ss, SHEET_NAMES.TRIPS, TRIP_HEADERS);
  const configSheet = ensureSheetWithHeaders_(ss, SHEET_NAMES.CONFIG, CONFIG_HEADERS);
  ensureSheetWithHeaders_(ss, SHEET_NAMES.LOGS, LOG_HEADERS);

  if (configSheet.getLastRow() === 1) {
    configSheet.appendRow(['app_version', APP_VERSION, 'เวอร์ชันปัจจุบันของระบบ']);
    configSheet.appendRow(['family_labels', JSON.stringify(['ครอบครัว', 'พ่อ', 'แม่', 'ลูกชาย', 'ลูกสาว']), 'รายชื่อกลุ่มสมาชิกครอบครัว']);
    configSheet.appendRow(['auto_bg_mode', 'ON', 'เปิด/ปิดพื้นหลังอัตโนมัติตามภาพและสถานที่']);
    configSheet.appendRow(['storage_soft_limit_mb', '5120', 'เพดานแจ้งเตือนความจุแอป (MB)']);
  }
  return 'OK: 4 tabs ready (Photos, Trips, Config, Activity_Logs)';
}

/**
 * Safe helper to hash and store secrets in Script Properties.
 * Call from a temporary scratch runner or set directly via Apps Script UI:
 *   configureScriptSecrets('<familyPassword>', '<adminPin>', '<uploadsFolderId>')
 */
function configureScriptSecrets(familyPassword, adminPin, uploadsFolderId) {
  if (!familyPassword || !adminPin || !uploadsFolderId) {
    throw new Error('กรุณาระบุครบทั้ง familyPassword, adminPin และ uploadsFolderId');
  }
  const props = PropertiesService.getScriptProperties();
  const salt = props.getProperty('AUTH_SALT') || Utilities.getUuid().replace(/-/g, '');
  props.setProperties({
    AUTH_SALT: salt,
    FAMILY_PASS_HASH: sha256Hex_(salt + ':' + String(familyPassword).trim()),
    ADMIN_PIN_HASH: sha256Hex_(salt + ':' + String(adminPin).trim()),
    UPLOADS_FOLDER_ID: String(uploadsFolderId).trim()
  }, false);
  return 'OK: Secrets hashed and stored in Script Properties (no plaintext saved)';
}

// ============================================================================
// HEALTH CHECK, PRESENCE & SOFT QUEUE LOCKS (CacheService — Zero Sheet Writes)
// ============================================================================

function handlePingHealth_() {
  const issues = [];
  const props = PropertiesService.getScriptProperties();
  const uploadsFolderId = props.getProperty('UPLOADS_FOLDER_ID') || '';
  const hasAuth = Boolean(props.getProperty('AUTH_SALT') && props.getProperty('FAMILY_PASS_HASH') && props.getProperty('ADMIN_PIN_HASH'));

  if (!hasAuth) issues.push('ยังไม่ได้ตั้งค่า AUTH_SALT / FAMILY_PASS_HASH / ADMIN_PIN_HASH ใน Script Properties');
  if (!uploadsFolderId) {
    issues.push('ยังไม่ได้ตั้งค่า UPLOADS_FOLDER_ID ใน Script Properties');
  } else {
    try {
      DriveApp.getFolderById(uploadsFolderId).getName();
    } catch (e) {
      issues.push('ไม่สามารถเข้าถึงโฟลเดอร์ Uploads บน Drive ได้: ' + e.message);
    }
  }

  const ss = getSpreadsheet_();
  [SHEET_NAMES.PHOTOS, SHEET_NAMES.TRIPS, SHEET_NAMES.CONFIG, SHEET_NAMES.LOGS].forEach(function (name) {
    if (!ss.getSheetByName(name)) issues.push('ไม่พบแท็บชีต: ' + name + ' (กรุณารัน initFamilyArchiveSheets)');
  });

  const presence = getPresenceSummary_();
  return okEnvelope_(issues.length === 0 ? 'ระบบพร้อมทำงาน' : 'พบรายการที่ต้องตั้งค่าเพิ่มเติม', {
    ready: issues.length === 0,
    setupIssues: issues,
    onlineCount: presence.onlineCount,
    uploadQueue: getUploadQueueSnapshot_()
  });
}

function handleHeartbeat_(session) {
  const presence = updatePresence_(session, true);
  return okEnvelope_('OK', {
    onlineCount: presence.onlineCount,
    onlineUsers: presence.onlineUsers,
    uploadQueue: getUploadQueueSnapshot_()
  });
}

function updatePresence_(session, isActive) {
  const cache = CacheService.getScriptCache();
  const raw = cache.get('PRESENCE_MAP');
  const map = raw ? JSON.parse(raw) : {};
  const nowMs = Date.now();
  const key = session.actor + '::' + session.memberGroup;

  if (isActive) {
    map[key] = { actor: session.actor, group: session.memberGroup, role: session.role, ts: nowMs };
  } else {
    delete map[key];
  }

  // Prune stale users (> 3 minutes)
  Object.keys(map).forEach(function (k) {
    if (nowMs - map[k].ts > PRESENCE_TTL_SEC * 1000) delete map[k];
  });

  cache.put('PRESENCE_MAP', JSON.stringify(map), PRESENCE_TTL_SEC);
  const users = Object.keys(map).map(function (k) { return map[k]; });
  return { onlineCount: users.length, onlineUsers: users };
}

function getPresenceSummary_() {
  const raw = CacheService.getScriptCache().get('PRESENCE_MAP');
  if (!raw) return { onlineCount: 0, onlineUsers: [] };
  const map = JSON.parse(raw);
  const nowMs = Date.now();
  const users = Object.keys(map)
    .filter(function (k) { return nowMs - map[k].ts <= PRESENCE_TTL_SEC * 1000; })
    .map(function (k) { return map[k]; });
  return { onlineCount: users.length, onlineUsers: users };
}

function registerUploadQueue_(actor, requestId) {
  const cache = CacheService.getScriptCache();
  const raw = cache.get('UPLOAD_QUEUE_LIST');
  const list = raw ? JSON.parse(raw) : [];
  const nowMs = Date.now();
  const cleaned = list.filter(function (item) { return nowMs - item.ts < UPLOAD_QUEUE_TTL_SEC * 1000; });
  cleaned.push({ requestId: requestId, actor: actor, ts: nowMs });
  cache.put('UPLOAD_QUEUE_LIST', JSON.stringify(cleaned), UPLOAD_QUEUE_TTL_SEC);
  return { position: cleaned.length, activeActor: cleaned[0].actor };
}

function unregisterUploadQueue_(requestId) {
  const cache = CacheService.getScriptCache();
  const raw = cache.get('UPLOAD_QUEUE_LIST');
  if (!raw) return;
  const cleaned = JSON.parse(raw).filter(function (item) { return item.requestId !== requestId; });
  cache.put('UPLOAD_QUEUE_LIST', JSON.stringify(cleaned), UPLOAD_QUEUE_TTL_SEC);
}

function getUploadQueueSnapshot_() {
  const raw = CacheService.getScriptCache().get('UPLOAD_QUEUE_LIST');
  if (!raw) return { count: 0, activeActor: '', queue: [] };
  const nowMs = Date.now();
  const list = JSON.parse(raw).filter(function (item) { return nowMs - item.ts < UPLOAD_QUEUE_TTL_SEC * 1000; });
  return { count: list.length, activeActor: list.length ? list[0].actor : '', queue: list };
}

function handleAcquireLock_(photoId, session) {
  const id = sanitizeText_(photoId || '', 60);
  if (!id) return errEnvelope_('ERR_BAD_REQUEST', 'ไม่พบรหัสภาพ');
  const cache = CacheService.getScriptCache();
  const key = 'LOCK_PHOTO_' + id;
  const raw = cache.get(key);
  const nowMs = Date.now();

  if (raw) {
    const current = JSON.parse(raw);
    if (current.actor !== session.actor && nowMs < current.expiresAt) {
      const waiters = current.waiters || [];
      if (waiters.indexOf(session.actor) === -1) waiters.push(session.actor);
      current.waiters = waiters;
      cache.put(key, JSON.stringify(current), RECORD_LOCK_TTL_SEC);
      return errEnvelope_('ERR_LOCKED_BY_OTHER', current.actor + ' กำลังแก้ไขภาพนี้อยู่', {
        lockedBy: current.actor,
        queueRank: waiters.indexOf(session.actor) + 1,
        expiresAt: new Date(current.expiresAt).toISOString()
      });
    }
  }

  const lockObj = {
    actor: session.actor,
    expiresAt: nowMs + (RECORD_LOCK_TTL_SEC * 1000),
    waiters: []
  };
  cache.put(key, JSON.stringify(lockObj), RECORD_LOCK_TTL_SEC);
  return okEnvelope_('ได้รับสิทธิ์แก้ไขภาพชั่วคราวแล้ว', { lockedBy: session.actor, ttlSec: RECORD_LOCK_TTL_SEC });
}

function handleReleaseLock_(photoId, session) {
  releaseRecordLockInternal_(sanitizeText_(photoId || '', 60), session.actor);
  return okEnvelope_('ปลดล็อกเรียบร้อย', { released: true });
}

function releaseRecordLockInternal_(photoId, actor) {
  if (!photoId) return;
  const cache = CacheService.getScriptCache();
  const key = 'LOCK_PHOTO_' + photoId;
  const raw = cache.get(key);
  if (!raw) return;
  const current = JSON.parse(raw);
  if (current.actor === actor) cache.remove(key);
}

// ============================================================================
// ADMIN ACTIONS (Restore, Permanent Delete with Backup, Logs, Trips)
// ============================================================================

function handleRestorePhoto_(body, session) {
  if (session.role !== 'ADMIN') return errEnvelope_('ERR_FORBIDDEN', 'เฉพาะ Admin เท่านั้นที่กู้คืนภาพได้');
  const photoId = sanitizeText_(body.photoId || '', 60);
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return errEnvelope_('ERR_QUEUE_BUSY', 'กรุณาลองอีกครั้ง');
  try {
    const sheet = getSpreadsheet_().getSheetByName(SHEET_NAMES.PHOTOS);
    const found = findPhotoByColumn_(sheet, 'id', photoId);
    if (!found) return errEnvelope_('ERR_NOT_FOUND', 'ไม่พบภาพในถังขยะ');
    found.record.status = 'ACTIVE';
    found.record.updated_at = nowIso_();
    sheet.getRange(found.rowIndex, 1, 1, PHOTO_HEADERS.length)
      .setValues([PHOTO_HEADERS.map(function (h) { return found.record[h]; })]);
    appendLog_(session.actor, 'ADMIN', 'RESTORE', photoId, 'OK', 'กู้คืนภาพจากถังขยะ');
    return okEnvelope_('กู้คืนภาพเรียบร้อยแล้ว', { photo: found.record });
  } finally {
    lock.releaseLock();
  }
}

function handlePermanentDeletePhoto_(body, session) {
  if (session.role !== 'ADMIN') return errEnvelope_('ERR_FORBIDDEN', 'เฉพาะ Admin เท่านั้นที่ลบถาวรได้');
  const photoId = sanitizeText_(body.photoId || '', 60);
  const confirmToken = String(body.confirmToken || '');
  if (confirmToken !== 'CONFIRM_DELETE_' + photoId) {
    return errEnvelope_('ERR_BAD_REQUEST', 'ต้องส่ง Confirmation Token ยืนยันก่อนลบถาวร');
  }

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return errEnvelope_('ERR_QUEUE_BUSY', 'กรุณาลองอีกครั้ง');
  try {
    const sheet = getSpreadsheet_().getSheetByName(SHEET_NAMES.PHOTOS);
    const found = findPhotoByColumn_(sheet, 'id', photoId);
    if (!found) return errEnvelope_('ERR_NOT_FOUND', 'ไม่พบภาพ');

    // Auto-backup snapshot in Activity_Logs BEFORE marking DELETED
    appendLog_(session.actor, 'ADMIN', 'DELETE_PERMANENT_BACKUP', photoId, 'OK',
      JSON.stringify({ fileId: found.record.drive_file_id, caption: found.record.caption, uploaded_by: found.record.uploaded_by, kb: found.record.file_size_kb }));

    found.record.status = 'DELETED';
    found.record.updated_at = nowIso_();
    sheet.getRange(found.rowIndex, 1, 1, PHOTO_HEADERS.length)
      .setValues([PHOTO_HEADERS.map(function (h) { return found.record[h]; })]);

    if (found.record.drive_file_id) {
      try {
        DriveApp.getFileById(found.record.drive_file_id).setTrashed(true);
      } catch (e) {
        // File already trashed or inaccessible
      }
    }
    CacheService.getScriptCache().remove('STORAGE_QUOTA_CACHE');
    return okEnvelope_('ย้ายไฟล์ลงถังขยะ Google Drive และบันทึก Snapshot สำรองแล้ว', { photoId: photoId });
  } finally {
    lock.releaseLock();
  }
}

function handleListLogs_(body, session) {
  if (session.role !== 'ADMIN') return errEnvelope_('ERR_FORBIDDEN', 'เฉพาะ Admin เท่านั้นที่ดูประวัติ Log ได้');
  const limit = Math.min(200, Math.max(10, Number(body.limit) || 60));
  const sheet = getSpreadsheet_().getSheetByName(SHEET_NAMES.LOGS);
  const all = readTableObjects_(sheet, LOG_HEADERS);
  return okEnvelope_('โหลดประวัติการใช้งานสำเร็จ', { logs: all.slice(-limit).reverse() });
}

function handleSaveTrip_(body, session) {
  const trip = body.trip || {};
  const tripName = sanitizeText_(trip.trip_name || '', 120);
  if (!tripName) return errEnvelope_('ERR_BAD_REQUEST', 'กรุณาระบุชื่อทริป');
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return errEnvelope_('ERR_QUEUE_BUSY', 'กรุณาลองอีกครั้ง');
  try {
    const sheet = getSpreadsheet_().getSheetByName(SHEET_NAMES.TRIPS);
    const now = nowIso_();
    const record = {
      id: sanitizeText_(trip.id || ('TR_' + Utilities.getUuid().slice(0, 10)), 50),
      created_at: now,
      updated_at: now,
      trip_name: tripName,
      start_date: sanitizeText_(trip.start_date || '', 20),
      end_date: sanitizeText_(trip.end_date || '', 20),
      cover_photo_id: sanitizeText_(trip.cover_photo_id || '', 60),
      default_theme: sanitizeText_(trip.default_theme || 'URBAN', 30),
      description: sanitizeText_(trip.description || '', 300)
    };
    sheet.appendRow(TRIP_HEADERS.map(function (h) { return record[h]; }));
    appendLog_(session.actor, session.role, 'TRIP_CREATE', record.id, 'OK', tripName);
    return okEnvelope_('บันทึกทริปเรียบร้อย', { trip: record });
  } finally {
    lock.releaseLock();
  }
}

function handleLogShare_(body, session) {
  const photoId = sanitizeText_(body.photoId || '-', 60);
  const channel = sanitizeText_(body.channel || 'LINK', 30);
  appendLog_(session.actor, session.role, 'SHARE', photoId, 'OK', 'แชร์ผ่าน: ' + channel);
  return okEnvelope_('บันทึกประวัติการแชร์แล้ว', { logged: true });
}

function handleBatchUpdatePhotos_(body, session) {
  const photoIds = Array.isArray(body.photoIds) ? body.photoIds.map(function (x) { return String(x); }) : [];
  const patch = body.patch || {};
  if (!photoIds.length) return errEnvelope_('ERR_BAD_REQUEST', 'กรุณาเลือกภาพอย่างน้อย 1 ภาพ');
  if (photoIds.length > 100) return errEnvelope_('ERR_BAD_REQUEST', 'แก้ไขพร้อมกันได้สูงสุด 100 ภาพต่อครั้ง');

  const allowedFields = ['trip_name', 'province_or_city', 'place_name', 'country', 'family_group', 'tags', 'biome_theme'];
  const patchKeys = allowedFields.filter(function (f) {
    return Object.prototype.hasOwnProperty.call(patch, f) && String(patch[f] || '').trim() !== '';
  });
  if (!patchKeys.length) return errEnvelope_('ERR_BAD_REQUEST', 'กรุณาระบุข้อมูลที่ต้องการจัดกลุ่มอย่างน้อย 1 ช่อง');

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return errEnvelope_('ERR_QUEUE_BUSY', 'ระบบกำลังบันทึกข้อมูลอื่นอยู่ กรุณาลองอีกครั้ง');
  try {
    const sheet = getSpreadsheet_().getSheetByName(SHEET_NAMES.PHOTOS);
    if (!sheet || sheet.getLastRow() < 2) return errEnvelope_('ERR_NOT_FOUND', 'ไม่พบข้อมูลภาพ');

    const lastRow = sheet.getLastRow();
    const values = sheet.getRange(2, 1, lastRow - 1, PHOTO_HEADERS.length).getValues();
    const idIdx = PHOTO_HEADERS.indexOf('id');
    const ownerIdx = PHOTO_HEADERS.indexOf('uploaded_by');
    const now = nowIso_();
    const idSet = {};
    photoIds.forEach(function (id) { idSet[id] = true; });

    const updatedPhotos = [];
    let skipped = 0;
    const outMatrix = values.map(function (row) {
      const pid = String(row[idIdx] || '');
      if (!idSet[pid]) return row;
      const isOwner = String(row[ownerIdx] || '') === session.actor;
      if (session.role !== 'ADMIN' && !isOwner) {
        skipped++;
        return row;
      }
      const record = {};
      PHOTO_HEADERS.forEach(function (h, j) {
        record[h] = DATE_FIELDS.indexOf(h) > -1 ? normalizeDateCell_(row[j]) : row[j];
      });
      patchKeys.forEach(function (f) {
        record[f] = sanitizeText_(patch[f], 300);
      });
      record.updated_at = now;
      updatedPhotos.push(record);
      return formatPhotoRowForSheet_(record);
    });

    if (updatedPhotos.length > 0) {
      sheet.getRange(2, 1, outMatrix.length, PHOTO_HEADERS.length).setValues(outMatrix);
      appendLog_(session.actor, session.role, 'BATCH_EDIT', updatedPhotos.length + '_PHOTOS', 'OK',
        'จัดกลุ่ม ' + updatedPhotos.length + ' ภาพ (' + patchKeys.join(',') + ')');
    }

    return okEnvelope_(
      'อัปเดตจัดกลุ่มสำเร็จ ' + updatedPhotos.length + ' ภาพ' + (skipped ? ' (ข้ามภาพของสมาชิกอื่น ' + skipped + ' ภาพ)' : ''),
      { photos: updatedPhotos, updatedCount: updatedPhotos.length, skippedCount: skipped }
    );
  } finally {
    lock.releaseLock();
  }
}

// ============================================================================
// STORAGE & PER-MEMBER DASHBOARD SUMMARY
// ============================================================================

function handleGetDashboardStats_(session) {
  const ss = getSpreadsheet_();
  const photos = readTableObjects_(ss.getSheetByName(SHEET_NAMES.PHOTOS), PHOTO_HEADERS);
  const byUploader = {};
  const byFamilyGroup = {};
  const byMonth = {};
  const byCity = {};
  let activeCount = 0;
  let archivedCount = 0;
  let activeKb = 0;
  let archivedKb = 0;

  photos.forEach(function (p) {
    if (p.status === 'DELETED') return;
    const kb = Number(p.file_size_kb) || 0;
    if (p.status === 'ARCHIVED') {
      archivedCount++;
      archivedKb += kb;
      return;
    }
    activeCount++;
    activeKb += kb;

    const uploader = String(p.uploaded_by || 'ไม่ระบุ');
    if (!byUploader[uploader]) byUploader[uploader] = { name: uploader, count: 0, kb: 0, lastUpload: '' };
    byUploader[uploader].count++;
    byUploader[uploader].kb = Math.round((byUploader[uploader].kb + kb) * 100) / 100;
    if (!byUploader[uploader].lastUpload || String(p.created_at) > byUploader[uploader].lastUpload) {
      byUploader[uploader].lastUpload = String(p.created_at || '');
    }

    String(p.family_group || 'ครอบครัว').split(',').map(function (g) { return g.trim(); }).filter(Boolean).forEach(function (g) {
      if (!byFamilyGroup[g]) byFamilyGroup[g] = { name: g, count: 0, kb: 0 };
      byFamilyGroup[g].count++;
      byFamilyGroup[g].kb = Math.round((byFamilyGroup[g].kb + kb) * 100) / 100;
    });

    const ym = String(p.taken_at || p.created_at || '').slice(0, 7) || 'ไม่ระบุ';
    byMonth[ym] = (byMonth[ym] || 0) + 1;

    const city = String(p.province_or_city || p.place_name || 'ไม่ระบุสถานที่');
    byCity[city] = (byCity[city] || 0) + 1;
  });

  // Real Google Drive Storage Quota (cached 5 min)
  const cache = CacheService.getScriptCache();
  let driveQuota = null;
  const cachedQuota = cache.get('STORAGE_QUOTA_CACHE');
  if (cachedQuota) {
    driveQuota = JSON.parse(cachedQuota);
  } else {
    try {
      const usedBytes = DriveApp.getStorageUsed();
      const limitBytes = DriveApp.getStorageLimit();
      driveQuota = {
        usedBytes: usedBytes,
        limitBytes: limitBytes,
        usedMb: Math.round((usedBytes / (1024 * 1024)) * 100) / 100,
        limitMb: limitBytes > 0 ? Math.round((limitBytes / (1024 * 1024)) * 100) / 100 : 0
      };
      cache.put('STORAGE_QUOTA_CACHE', JSON.stringify(driveQuota), 300);
    } catch (e) {
      driveQuota = { usedBytes: 0, limitBytes: 0, usedMb: 0, limitMb: 0 };
    }
  }

  return okEnvelope_('โหลดสรุป Dashboard สำเร็จ', {
    totals: {
      activeCount: activeCount,
      archivedCount: archivedCount,
      activeMb: Math.round((activeKb / 1024) * 100) / 100,
      archivedMb: Math.round((archivedKb / 1024) * 100) / 100
    },
    driveQuota: driveQuota,
    byUploader: Object.keys(byUploader).map(function (k) { return byUploader[k]; }),
    byFamilyGroup: Object.keys(byFamilyGroup).map(function (k) { return byFamilyGroup[k]; }),
    byMonth: byMonth,
    byCity: byCity,
    presence: getPresenceSummary_(),
    uploadQueue: getUploadQueueSnapshot_()
  });
}

