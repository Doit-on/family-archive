/**
 * Family Archive — Main Application Orchestrator (app.js)
 * Connects Login Gatekeeper, 4 Terre Archive Views, Modal System, New-Upload Detection & A4 Print
 */
(function (global) {
  'use strict';

  let currentView = 'bento';
  let allPhotos = []; // Includes ARCHIVED when ADMIN
  let trips = [];
  let remoteConfig = {};
  let selectedLoginMember = 'พ่อ';
  let lastSeenUploadAt = '';

  function init() {
    if (global.AppConfig.ENV !== 'PROD') {
      const dev = document.getElementById('dev-banner');
      if (dev) dev.classList.remove('hidden');
    }

    document.title = global.AppConfig.APP_NAME + ' — ' + global.AppConfig.APP_SUBTITLE;
    const loginBrand = document.getElementById('login-brand-title');
    const headerBrand = document.getElementById('header-brand-title');
    if (loginBrand) loginBrand.textContent = global.AppConfig.APP_NAME;
    if (headerBrand) headerBrand.textContent = global.AppConfig.APP_NAME;
    const verLabel = 'v' + global.AppConfig.APP_VERSION + ' (' + (global.AppConfig.APP_UPDATED || '') + ')';
    const lv = document.getElementById('login-version-badge');
    const fv = document.getElementById('footer-version-badge');
    if (lv) lv.textContent = verLabel;
    if (fv) fv.textContent = verLabel;

    initThemeMode();
    renderLoginMemberChips();
    bindGlobalEvents();
    if (global.AppBgEngine) global.AppBgEngine.applyPhotoBackdrop(null, true);
    global.AppGuard.runStartupHealthCheck();

    const session = global.AppApi.getSession();
    if (session && session.token && global.AppConfig.getGasUrl()) {
      enterApp();
    } else {
      showLoginScreen();
    }
    if (global.lucide) global.lucide.createIcons();
  }

  function getFamilyGroups() {
    if (remoteConfig && remoteConfig.family_labels) {
      try {
        const parsed = JSON.parse(remoteConfig.family_labels);
        if (Array.isArray(parsed) && parsed.length) return parsed;
      } catch (e) {
        // Fallback to config
      }
    }
    return global.AppConfig.FAMILY_GROUPS;
  }

  function getPhotos(includeArchived) {
    if (includeArchived) return allPhotos;
    return allPhotos.filter(function (p) { return p.status !== 'ARCHIVED' && p.status !== 'DELETED'; });
  }

  function renderLoginMemberChips() {
    const box = document.getElementById('login-member-chips');
    const nameInput = document.getElementById('login-display-name');
    if (!box) return;
    const esc = global.AppApi.escapeHtml;
    const groups = global.AppConfig.FAMILY_GROUPS;

    box.innerHTML = groups.map(function (g) {
      const active = selectedLoginMember === g;
      return '<button type="button" data-login-mem="' + esc(g) + '" class="bento-chip text-xs ' +
        (active ? 'bento-chip-active' : 'bento-chip-idle') +
      '">' + esc(g) + '</button>';
    }).join('');

    if (nameInput && !nameInput.value) nameInput.value = selectedLoginMember;

    box.querySelectorAll('[data-login-mem]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        selectedLoginMember = btn.getAttribute('data-login-mem');
        if (nameInput) nameInput.value = selectedLoginMember;
        renderLoginMemberChips();
      });
    });
  }

  function bindGlobalEvents() {
    const saveGasBtn = document.getElementById('btn-save-gas-url');
    if (saveGasBtn) {
      saveGasBtn.addEventListener('click', function () {
        const val = (document.getElementById('input-gas-url') || {}).value || '';
        if (!val.startsWith('https://')) {
          global.AppApi.showToast('กรุณาวางลิงก์ที่ขึ้นต้นด้วย https://', 'warn');
          return;
        }
        global.AppConfig.setGasUrl(val);
        global.AppApi.showToast('บันทึก GAS URL แล้ว กำลังตรวจสอบการเชื่อมต่อ...', 'info');
        global.AppGuard.runStartupHealthCheck();
      });
    }

    const loginForm = document.getElementById('login-form');
    if (loginForm) {
      loginForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        const btn = document.getElementById('btn-login-submit');
        const errEl = document.getElementById('login-error');
        errEl.classList.add('hidden');
        btn.disabled = true;

        const isAdminMode = Boolean((document.getElementById('login-admin-mode') || {}).checked);
        const displayName = (document.getElementById('login-display-name') || {}).value.trim() || selectedLoginMember;
        const password = (document.getElementById('login-password') || {}).value;

        const res = await global.AppApi.postAction('login', {
          password: password,
          memberGroup: selectedLoginMember,
          displayName: displayName,
          mode: isAdminMode ? 'ADMIN' : 'MEMBER'
        }, { skipAuthRedirect: true });

        btn.disabled = false;
        if (res.ok && res.data && res.data.token) {
          global.AppApi.saveSession(res.data);
          document.getElementById('login-password').value = '';
          enterApp();
        } else {
          errEl.textContent = '[' + (res.code || 'LOGIN') + '] ' + (res.message || 'เข้าสู่ระบบไม่สำเร็จ');
          errEl.classList.remove('hidden');
        }
      });
    }

    document.querySelectorAll('[data-nav]').forEach(function (btn) {
      btn.addEventListener('click', function () { switchView(btn.getAttribute('data-nav')); });
    });

    const brandHome = document.getElementById('brand-home-btn');
    if (brandHome) brandHome.addEventListener('click', function () { switchView('bento'); });

    const themeHeaderBtn = document.getElementById('btn-theme-toggle');
    const themeLoginBtn = document.getElementById('btn-theme-login');
    if (themeHeaderBtn) themeHeaderBtn.addEventListener('click', toggleThemeMode);
    if (themeLoginBtn) themeLoginBtn.addEventListener('click', toggleThemeMode);

    document.querySelectorAll('[data-open-pdpa]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (global.AppShare && global.AppShare.openPdpaModal) global.AppShare.openPdpaModal();
      });
    });

    document.addEventListener('keydown', function (e) {
      const modal = document.getElementById('modal-root');
      if (e.key === 'Escape' && modal && !modal.classList.contains('hidden')) closeModal();
    });

    const bgModeBtn = document.getElementById('btn-bg-mode');
    if (bgModeBtn && global.AppBgEngine) {
      global.AppBgEngine.syncModeButtonUI();
      bgModeBtn.addEventListener('click', function () {
        global.AppBgEngine.cycleMode();
        global.AppApi.showToast(global.AppBgEngine.getModeLabel(), 'info');
      });
    }

    const pullBtn = document.getElementById('btn-pull-latest');
    if (pullBtn) {
      pullBtn.addEventListener('click', async function () {
        if (global.AppGuard.hasPendingWork() && !global.confirm('มีข้อมูลที่กำลังอัปโหลดหรือแก้ไขค้างอยู่ ต้องการดึงข้อมูลล่าสุดหรือไม่?')) {
          return;
        }
        await fetchPhotos(true);
        global.AppApi.showToast('ดึงข้อมูลล่าสุดจาก Google Sheet เรียบร้อย', 'info');
      });
    }

    const adminBtn = document.getElementById('btn-admin-trigger');
    if (adminBtn) adminBtn.addEventListener('click', function () { global.AppAdmin.openAdminPanel('trash'); });

    const logoutBtn = document.getElementById('btn-logout-open');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', function () {
        global.AppGuard.openLogoutModal(async function () {
          await global.AppApi.postAction('logout', {}, { skipAuthRedirect: true });
          global.AppApi.saveSession(null);
          allPhotos = [];
          showLoginScreen();
          global.AppApi.showToast('ออกจากระบบเรียบร้อย', 'info');
        });
      });
    }

    const refreshVerBtn = document.getElementById('btn-refresh-version');
    if (refreshVerBtn) refreshVerBtn.addEventListener('click', function () { global.location.reload(); });

    const viewNewBtn = document.getElementById('btn-view-new-photos');
    if (viewNewBtn) {
      viewNewBtn.addEventListener('click', function () {
        document.getElementById('new-upload-banner').classList.add('hidden');
        global.AppBento.showOnlyNewPhotos();
      });
    }

    const dismissNewBtn = document.getElementById('btn-dismiss-new-banner');
    if (dismissNewBtn) {
      dismissNewBtn.addEventListener('click', function () {
        document.getElementById('new-upload-banner').classList.add('hidden');
        markAllUploadsSeen();
      });
    }
  }

  function showLoginScreen() {
    document.getElementById('login-screen').classList.remove('hidden');
    document.getElementById('app-shell').classList.add('hidden');
    global.AppGuard.stopPresenceHeartbeat();
  }

  async function enterApp() {
    document.getElementById('login-screen').classList.add('hidden');
    document.getElementById('app-shell').classList.remove('hidden');
    lastSeenUploadAt = global.localStorage.getItem(global.AppConfig.STORAGE_KEYS.LAST_SEEN_UPLOAD) || '';
    syncHeaderUserUI();
    global.AppGuard.startPresenceHeartbeat();
    await fetchPhotos(false);
    switchView('bento');
  }

  function syncHeaderUserUI() {
    const session = global.AppApi.getSession();
    if (!session) return;
    const lbl = document.getElementById('current-user-label');
    const admLbl = document.getElementById('admin-btn-label');
    const admBtn = document.getElementById('btn-admin-trigger');
    if (lbl) lbl.textContent = session.actor + (session.role === 'ADMIN' ? ' (Admin)' : '');
    if (admLbl) admLbl.textContent = session.role === 'ADMIN' ? 'Admin เปิดอยู่' : 'Admin';
    if (admBtn) {
      admBtn.className = session.role === 'ADMIN'
        ? 'touch-target inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold bg-bento-indigo text-white'
        : 'touch-target inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold bento-surface-pill';
    }
  }

  function initThemeMode() {
    const saved = global.localStorage && global.localStorage.getItem(global.AppConfig.STORAGE_KEYS.THEME_MODE);
    const isDark = saved === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    syncThemeIcons(isDark);
  }

  function toggleThemeMode() {
    const isDark = !document.documentElement.classList.contains('dark');
    document.documentElement.classList.toggle('dark', isDark);
    if (global.localStorage) {
      global.localStorage.setItem(global.AppConfig.STORAGE_KEYS.THEME_MODE, isDark ? 'dark' : 'light');
    }
    syncThemeIcons(isDark);
    if (global.AppBgEngine) global.AppBgEngine.applyPhotoBackdrop(getPhotos(false)[0] || null, true);
    if (currentView === 'dashboard') global.AppDashboard.render();
  }

  function syncThemeIcons(isDark) {
    document.querySelectorAll('.theme-icon-moon').forEach(function (el) { el.classList.toggle('hidden', isDark); });
    document.querySelectorAll('.theme-icon-sun').forEach(function (el) { el.classList.toggle('hidden', !isDark); });
  }

  async function fetchPhotos(silent) {
    const session = global.AppApi.getSession();
    if (!session) return;
    const res = await global.AppApi.postAction('listPhotos', {
      includeArchived: session.role === 'ADMIN'
    });
    if (!res.ok) {
      if (!silent) global.AppApi.showToast('[' + (res.code || 'ERR') + '] ' + (res.message || 'โหลดข้อมูลไม่สำเร็จ'), 'error');
      return;
    }
    allPhotos = (res.data && res.data.photos) || [];
    trips = (res.data && res.data.trips) || [];
    remoteConfig = (res.data && res.data.config) || {};
    if (res.data && res.data.presence) {
      global.AppGuard.updatePresenceUI(res.data.presence.onlineCount, res.data.presence.onlineUsers);
    }
    checkNewUploadsBanner();
    renderCurrentView();
  }

  function checkNewUploadsBanner() {
    const active = getPhotos(false);
    if (!active.length) return;
    const parseMs = global.AppApi.parseTimestampMs;
    const seenMs = parseMs(lastSeenUploadAt);
    if (!seenMs) {
      markAllUploadsSeen();
      return;
    }
    const newer = active.filter(function (p) { return parseMs(p.created_at) > seenMs; });
    const banner = document.getElementById('new-upload-banner');
    const txt = document.getElementById('new-upload-banner-text');
    if (newer.length > 0 && banner && txt) {
      const latest = newer.sort(function (a, b) { return parseMs(b.created_at) - parseMs(a.created_at); })[0];
      txt.textContent = 'มีภาพความทรงจำใหม่ ' + newer.length + ' ภาพ (ล่าสุดโดย ' + (latest.uploaded_by || 'สมาชิก') + ')';
      banner.classList.remove('hidden');
    }
  }

  function markAllUploadsSeen() {
    const active = getPhotos(false);
    const parseMs = global.AppApi.parseTimestampMs;
    let bestIso = new Date().toISOString();
    let bestMs = 0;
    active.forEach(function (p) {
      const ms = parseMs(p.created_at);
      if (ms > bestMs) { bestMs = ms; bestIso = String(p.created_at); }
    });
    lastSeenUploadAt = bestIso;
    global.localStorage.setItem(global.AppConfig.STORAGE_KEYS.LAST_SEEN_UPLOAD, bestIso);
  }

  function switchView(name) {
    currentView = name;
    ['bento', 'upload', 'slider', 'dashboard'].forEach(function (v) {
      const el = document.getElementById('view-' + v);
      if (el) el.classList.toggle('hidden', v !== name);
    });
    document.querySelectorAll('.nav-pill').forEach(function (btn) {
      const active = btn.getAttribute('data-nav') === name;
      btn.classList.toggle('nav-pill-active', active);
      btn.classList.toggle('nav-pill-idle', !active);
    });
    renderCurrentView();
  }

  function renderCurrentView() {
    const activePhotos = getPhotos(false);
    const session = global.AppApi.getSession();
    if (currentView === 'bento') global.AppBento.render(activePhotos, session, lastSeenUploadAt);
    if (currentView === 'upload') global.AppUpload.render(activePhotos, session);
    if (currentView === 'slider') global.AppSlider.render(activePhotos, session);
    if (currentView === 'dashboard') global.AppDashboard.render();
  }

  function onPhotoUploaded(photo) {
    allPhotos.unshift(photo);
    markAllUploadsSeen();
  }

  function replacePhotoInState(updated) {
    const idx = allPhotos.findIndex(function (p) { return p.id === updated.id; });
    if (idx > -1) allPhotos[idx] = updated;
    renderCurrentView();
  }

  function replaceManyPhotosInState(updatedList) {
    (updatedList || []).forEach(function (u) {
      const idx = allPhotos.findIndex(function (p) { return p.id === u.id; });
      if (idx > -1) allPhotos[idx] = u;
    });
    renderCurrentView();
  }

  function markPhotoArchivedInState(photoId) {
    const idx = allPhotos.findIndex(function (p) { return p.id === photoId; });
    if (idx > -1) allPhotos[idx].status = 'ARCHIVED';
    renderCurrentView();
  }

  async function quickUpdateCaption(photoId, newCaption) {
    const target = allPhotos.find(function (p) { return p.id === photoId; });
    if (!target) return false;
    const res = await global.AppApi.postAction('updatePhoto', {
      photoId: photoId,
      expectedUpdatedAt: target.updated_at || '',
      patch: { caption: String(newCaption || '').trim() }
    });
    if (res.ok && res.data && res.data.photo) {
      replacePhotoInState(res.data.photo);
      global.AppApi.showToast('บันทึกคำบรรยายภาพแล้ว', 'info');
      return true;
    }
    global.AppApi.showToast('[' + (res.code || 'ERR') + '] ' + (res.message || 'บันทึกคำบรรยายไม่สำเร็จ'), 'error');
    return false;
  }

  async function toggleFavorite(photoId) {
    const target = allPhotos.find(function (p) { return p.id === photoId; });
    if (!target) return;
    const nextVal = !(target.is_favorite === true || String(target.is_favorite).toLowerCase() === 'true');
    target.is_favorite = nextVal;
    renderCurrentView();
    const res = await global.AppApi.postAction('toggleFavorite', { photoId: photoId, isFavorite: nextVal });
    if (!res.ok) {
      target.is_favorite = !nextVal;
      renderCurrentView();
      global.AppApi.showToast(res.message || 'อัปเดตรายการโปรดไม่สำเร็จ', 'error');
    }
  }

  function setAmbientBackdrop(imgUrl, hexColor, photoObj) {
    if (global.AppBgEngine && photoObj) {
      global.AppBgEngine.applyPhotoBackdrop(photoObj, false);
      return;
    }
    const img = document.getElementById('ambient-bg-img');
    if (img && imgUrl) {
      img.src = imgUrl;
      img.classList.remove('hidden');
    }
    setAmbientTintOnly(hexColor);
  }

  function setAmbientTintOnly(hexColor) {
    const tint = document.getElementById('ambient-tint');
    if (!tint || !hexColor || !/^#[0-9a-fA-F]{6}$/.test(hexColor)) return;
    tint.style.background = 'linear-gradient(180deg, rgba(255,248,242,0.88) 0%, ' + hexColor + '22 100%)';
  }

  function openModal(innerHtml) {
    const root = document.getElementById('modal-root');
    const card = document.getElementById('modal-card');
    if (!root || !card) return;
    card.innerHTML = innerHtml;
    root.classList.remove('hidden');
    if (global.lucide) global.lucide.createIcons();
  }

  function closeModal() {
    const root = document.getElementById('modal-root');
    if (root) root.classList.add('hidden');
  }

  function handleSessionExpired() {
    global.AppApi.saveSession(null);
    showLoginScreen();
    global.AppApi.showToast('เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่อีกครั้ง', 'warn');
  }

  // High-Fidelity A4 Print (TH Sarabun, zero floating vowels)
  function printPhotosA4(photos) {
    const root = document.getElementById('print-a4-root');
    const esc = global.AppApi.escapeHtml;
    if (!root) return;
    root.innerHTML =
      '<div style="margin-bottom:14px;border-bottom:2px solid #924700;padding-bottom:8px;">' +
        '<h1 style="font-size:20pt;font-weight:700;margin:0;">' + esc(global.AppConfig.APP_NAME) + ' — บันทึกความทรงจำ</h1>' +
        '<p style="font-size:11pt;color:#544339;margin:2px 0 0;">พิมพ์เมื่อ ' + esc(global.AppApi.formatDateDisplay(new Date().toISOString())) + ' · จำนวน ' + photos.length + ' ภาพ</p>' +
      '</div>' +
      photos.map(function (p) {
        return '<div class="print-card">' +
          '<img src="' + esc(global.AppApi.getThumbUrl(p.drive_file_id, 1200)) + '" alt="">' +
          '<p style="font-weight:700;margin:4px 0 2px;">' + esc(p.caption || p.trip_name || 'ความทรงจำครอบครัว') + '</p>' +
          '<p style="font-size:11pt;color:#444;margin:0;">สถานที่: ' + esc(p.province_or_city || p.place_name || '-') + ' | กลุ่ม: ' + esc(p.family_group || '-') + ' | ถ่ายเมื่อ: ' + esc(global.AppApi.formatDateDisplay(p.taken_at)) + ' | โดย: ' + esc(p.uploaded_by || '-') + '</p>' +
        '</div>';
      }).join('');
    global.print();
  }

  function printDashboardA4(stats) {
    const root = document.getElementById('print-a4-root');
    const esc = global.AppApi.escapeHtml;
    const fmt = global.AppApi.formatNumber;
    if (!root) return;
    const t = stats.totals || {};
    root.innerHTML =
      '<h1 style="font-size:20pt;font-weight:700;margin:0 0 4px;">' + esc(global.AppConfig.APP_NAME) + ' — รายงานสรุปปริมาณภาพและความจุ</h1>' +
      '<p style="font-size:11pt;margin:0 0 12px;">ภาพใช้งาน: ' + fmt(t.activeCount) + ' ภาพ (' + fmt(t.activeMb, 2) + ' MB) | ในถังขยะ: ' + fmt(t.archivedCount) + ' ภาพ (' + fmt(t.archivedMb, 2) + ' MB)</p>' +
      '<table class="print-table"><thead><tr><th>ผู้อัปโหลด</th><th>จำนวนภาพ</th><th>ความจุ (MB)</th><th>อัปโหลดล่าสุด</th></tr></thead><tbody>' +
      (stats.byUploader || []).map(function (u) {
        return '<tr><td>' + esc(u.name) + '</td><td>' + fmt(u.count) + '</td><td>' + fmt(u.kb / 1024, 2) + '</td><td>' + esc(global.AppApi.formatDateDisplay(u.lastUpload)) + '</td></tr>';
      }).join('') +
      '</tbody></table>';
    global.print();
  }

  global.AppMain = {
    getFamilyGroups: getFamilyGroups,
    getPhotos: getPhotos,
    switchView: switchView,
    renderCurrentView: renderCurrentView,
    fetchPhotos: fetchPhotos,
    syncHeaderUserUI: syncHeaderUserUI,
    onPhotoUploaded: onPhotoUploaded,
    replacePhotoInState: replacePhotoInState,
    replaceManyPhotosInState: replaceManyPhotosInState,
    markPhotoArchivedInState: markPhotoArchivedInState,
    quickUpdateCaption: quickUpdateCaption,
    toggleFavorite: toggleFavorite,
    setAmbientBackdrop: setAmbientBackdrop,
    setAmbientTintOnly: setAmbientTintOnly,
    openModal: openModal,
    closeModal: closeModal,
    handleSessionExpired: handleSessionExpired,
    printPhotosA4: printPhotosA4,
    printDashboardA4: printDashboardA4
  };

  document.addEventListener('DOMContentLoaded', init);
})(window);
