/**
 * Family Archive — Multi-User Control & Health Guard (guard.js)
 * Standard: ANTIGRAVITY WEBAPP MASTER STANDARD v2.1 (Section 6.1)
 * 1. Active Presence Counter (CacheService Heartbeat)
 * 2. Soft Queue Lock & Collision Popup
 * 3. Manual Pull & Auto-Sync Guard
 * 4. Unsaved Changes & Logout Guard (beforeunload + Modal + sendBeacon)
 * 5. Version Check & Soft Refresh Prompt
 * 6. Client Startup Self-Check (Health Gate)
 */
(function (global) {
  'use strict';

  let heartbeatTimer = null;
  let dirtyCount = 0;
  let uploadingCount = 0;
  let activeLockPhotoId = null;
  let collisionPollTimer = null;
  let latestServerVersion = global.AppConfig.APP_VERSION;

  function setDirty(isDirty) {
    dirtyCount = isDirty ? 1 : 0;
  }

  function setUploading(count) {
    uploadingCount = Math.max(0, Number(count) || 0);
  }

  function hasPendingWork() {
    return dirtyCount > 0 || uploadingCount > 0;
  }

  // 1. Startup Self-Check (Health Gate)
  async function runStartupHealthCheck() {
    const loginPill = document.getElementById('login-health-pill');
    const loginAlert = document.getElementById('login-health-alert');
    const headerBadge = document.getElementById('header-health-badge');
    const gasSetupBox = document.getElementById('gas-setup-box');

    if (!global.AppConfig.getGasUrl()) {
      if (gasSetupBox) gasSetupBox.classList.remove('hidden');
      if (loginPill) loginPill.innerHTML = '<span class="w-2 h-2 rounded-full bg-amber-500"></span> รอตั้งค่า URL';
      if (headerBadge) headerBadge.textContent = '🟡 รอตั้งค่า GAS URL';
      return { ok: false, code: 'ERR_NO_GAS_URL' };
    }
    if (gasSetupBox) gasSetupBox.classList.add('hidden');

    const res = await global.AppApi.postAction('pingHealth', {}, { skipAuthRedirect: true, timeoutMs: 25000 });
    if (res.ok && res.data && res.data.ready) {
      if (loginPill) loginPill.innerHTML = '<span class="w-2 h-2 rounded-full bg-emerald-500"></span> 🟢 พร้อมทำงาน';
      if (headerBadge) headerBadge.textContent = '🟢 พร้อมทำงาน';
      if (loginAlert) loginAlert.classList.add('hidden');
      if (res.data.onlineCount !== undefined) updatePresenceUI(res.data.onlineCount, []);
      return res;
    }

    const issues = (res.data && res.data.setupIssues) ? res.data.setupIssues.join(' • ') : (res.message || 'ตรวจสอบการเชื่อมต่อไม่ผ่าน');
    if (loginPill) loginPill.innerHTML = '<span class="w-2 h-2 rounded-full bg-red-500"></span> 🔴 พบปัญหา';
    if (headerBadge) headerBadge.textContent = '🔴 ระบบมีปัญหา (' + (res.code || 'ERR') + ')';
    if (loginAlert) {
      loginAlert.textContent = '[' + (res.code || 'HEALTH') + '] ' + issues;
      loginAlert.classList.remove('hidden');
    }
    return res;
  }

  // 2. Active Presence Heartbeat (CacheService — Zero Sheet Writes)
  function startPresenceHeartbeat() {
    stopPresenceHeartbeat();
    const tick = async function () {
      if (document.hidden) return;
      const res = await global.AppApi.postAction('heartbeat', {});
      if (res.ok && res.data) {
        updatePresenceUI(res.data.onlineCount, res.data.onlineUsers || []);
        if (global.AppUpload && res.data.uploadQueue) {
          global.AppUpload.updateServerQueueIndicator(res.data.uploadQueue);
        }
      }
    };
    tick();
    heartbeatTimer = setInterval(tick, global.AppConfig.HEARTBEAT_INTERVAL_MS);
  }

  function stopPresenceHeartbeat() {
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
  }

  function updatePresenceUI(count, users) {
    const textEl = document.getElementById('presence-text');
    const badgeEl = document.getElementById('header-presence-badge');
    if (!textEl) return;
    const names = (users || []).map(function (u) { return u.actor; }).filter(Boolean);
    const safeCount = Math.max(1, Number(count) || 1);
    textEl.textContent = 'ออนไลน์ ' + global.AppApi.formatNumber(safeCount) + ' คน';
    if (badgeEl && names.length) {
      badgeEl.title = 'กำลังใช้งาน: ' + names.join(', ');
    }
  }

  // 3. Soft Queue Lock & Collision Popup
  async function acquireEditLock(photoId, onUnlockedCallback) {
    const res = await global.AppApi.postAction('acquireLock', { photoId: photoId });
    if (res.ok) {
      activeLockPhotoId = photoId;
      return { locked: true };
    }
    if (res.code === 'ERR_LOCKED_BY_OTHER') {
      const info = res.data || {};
      showCollisionPopup(photoId, info.lockedBy || 'สมาชิกอื่น', info.queueRank || 1, onUnlockedCallback);
      return { locked: false, collision: true, info: info };
    }
    global.AppApi.showToast(res.message || 'ไม่สามารถขอสิทธิ์แก้ไขได้', 'error');
    return { locked: false };
  }

  async function releaseEditLock(photoId) {
    const targetId = photoId || activeLockPhotoId;
    if (!targetId) return;
    activeLockPhotoId = null;
    await global.AppApi.postAction('releaseLock', { photoId: targetId });
  }

  function showCollisionPopup(photoId, lockedBy, queueRank, onUnlockedCallback) {
    stopCollisionPoll();
    const esc = global.AppApi.escapeHtml;
    global.AppMain.openModal(
      '<div class="flex flex-col gap-4">' +
        '<div class="flex items-center gap-3 text-amber-800">' +
          '<i data-lucide="lock" class="w-6 h-6 text-light-primary"></i>' +
          '<h2 class="text-lg font-bold">ภาพนี้กำลังถูกแก้ไขโดยผู้อื่น</h2>' +
        '</div>' +
        '<p class="text-sm text-light-on-surface-variant leading-relaxed">' +
          'ขณะนี้ <strong>' + esc(lockedBy) + '</strong> กำลังแก้ไขข้อมูลภาพนี้อยู่ ระบบได้ล็อกหน้าจอของคุณเป็น <strong>โหมดอ่านอย่างเดียว (Auto-Queue ลำดับที่ ' + esc(queueRank) + ')</strong> เพื่อป้องกันข้อมูลทับกัน' +
        '</p>' +
        '<p class="text-xs text-light-primary">ระบบจะตรวจสอบอัตโนมัติทุก 8 วินาที และเปิดให้แก้ไขทันทีเมื่อปลดล็อก</p>' +
        '<div class="flex justify-end gap-2 pt-2">' +
          '<button id="btn-close-collision" type="button" class="touch-target px-5 py-2 rounded-full border border-light-outline-variant text-sm font-semibold">ปิด (โหมดอ่านอย่างเดียว)</button>' +
        '</div>' +
      '</div>'
    );

    const closeBtn = document.getElementById('btn-close-collision');
    if (closeBtn) {
      closeBtn.addEventListener('click', function () {
        stopCollisionPoll();
        global.AppMain.closeModal();
      });
    }

    collisionPollTimer = setInterval(async function () {
      const retry = await global.AppApi.postAction('acquireLock', { photoId: photoId });
      if (retry.ok) {
        stopCollisionPoll();
        activeLockPhotoId = photoId;
        global.AppApi.showToast('ปลดล็อกแล้ว! คุณสามารถแก้ไขภาพนี้ได้ทันที', 'info');
        if (typeof onUnlockedCallback === 'function') onUnlockedCallback();
      }
    }, 8000);
  }

  function stopCollisionPoll() {
    if (collisionPollTimer) {
      clearInterval(collisionPollTimer);
      collisionPollTimer = null;
    }
  }

  // 4. Version Check & Soft Refresh Prompt ([SEMVER-COMPARE]: remote > local only)
  function compareSemver(a, b) {
    const pa = String(a || '0.0.0').replace(/^v/i, '').split('.').map(function (n) { return parseInt(n, 10) || 0; });
    const pb = String(b || '0.0.0').replace(/^v/i, '').split('.').map(function (n) { return parseInt(n, 10) || 0; });
    for (let i = 0; i < 3; i++) {
      if ((pa[i] || 0) > (pb[i] || 0)) return 1;
      if ((pa[i] || 0) < (pb[i] || 0)) return -1;
    }
    return 0;
  }

  function checkVersion(serverVersion) {
    if (!serverVersion) return;
    latestServerVersion = String(serverVersion);
    if (compareSemver(latestServerVersion, global.AppConfig.APP_VERSION) > 0) {
      const banner = document.getElementById('version-banner');
      const txt = document.getElementById('version-banner-text');
      if (txt) {
        txt.textContent = 'เวอร์ชันใหม่ v' + latestServerVersion + ' (ปัจจุบัน v' + global.AppConfig.APP_VERSION + ') กรุณาบันทึกงานค้างก่อนรีเฟรช';
      }
      if (banner) banner.classList.remove('hidden');
    }
  }

  // 5. Logout Confirmation Modal & beforeunload Guard
  function openLogoutModal(onConfirmLogout) {
    const pending = hasPendingWork();
    global.AppMain.openModal(
      '<div class="flex flex-col gap-4">' +
        '<h2 class="text-lg font-bold">ยืนยันการออกจากระบบ</h2>' +
        '<p class="text-sm text-light-on-surface-variant">' +
          (pending
            ? '<span class="text-light-error font-semibold">คำเตือน: คุณมีคิวอัปโหลดหรือการแก้ไขที่ยังไม่เสร็จสมบูรณ์!</span> แนะนำให้รอจนเสร็จหรือบันทึกข้อมูลก่อนออกจากระบบ'
            : 'ระบบจะปลดล็อกสิทธิ์แก้ไขและซิงค์สถานะออนไลน์ให้อัตโนมัติเมื่อออกจากระบบ') +
        '</p>' +
        '<div class="flex flex-wrap justify-end gap-2 pt-2">' +
          '<button id="btn-cancel-logout" type="button" class="touch-target px-5 py-2 rounded-full border border-light-outline-variant text-sm font-semibold">ยกเลิก</button>' +
          '<button id="btn-confirm-logout" type="button" class="touch-target px-5 py-2 rounded-full bg-light-primary text-white text-sm font-semibold">' +
            (pending ? 'ยืนยันออกทันที' : 'ซิงค์และออกจากระบบ') +
          '</button>' +
        '</div>' +
      '</div>'
    );
    document.getElementById('btn-cancel-logout').addEventListener('click', global.AppMain.closeModal);
    document.getElementById('btn-confirm-logout').addEventListener('click', async function () {
      global.AppMain.closeModal();
      await releaseEditLock();
      stopPresenceHeartbeat();
      if (typeof onConfirmLogout === 'function') onConfirmLogout();
    });
  }

  // Register Browser Unload & Tab Focus Listeners
  global.addEventListener('beforeunload', function (e) {
    if (hasPendingWork()) {
      e.preventDefault();
      e.returnValue = '';
    }
    global.AppApi.sendBeaconLogout();
  });

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && global.AppApi.getSession()) {
      global.AppApi.postAction('heartbeat', {}).then(function (res) {
        if (res.ok && res.data) updatePresenceUI(res.data.onlineCount, res.data.onlineUsers || []);
      });
    }
  });

  global.AppGuard = {
    setDirty: setDirty,
    setUploading: setUploading,
    hasPendingWork: hasPendingWork,
    runStartupHealthCheck: runStartupHealthCheck,
    startPresenceHeartbeat: startPresenceHeartbeat,
    stopPresenceHeartbeat: stopPresenceHeartbeat,
    updatePresenceUI: updatePresenceUI,
    acquireEditLock: acquireEditLock,
    releaseEditLock: releaseEditLock,
    checkVersion: checkVersion,
    openLogoutModal: openLogoutModal
  };
})(window);
