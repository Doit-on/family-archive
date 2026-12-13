/**
 * Family Archive — Edit Photo Modal, Soft Delete & Admin Panel (ui-admin.js)
 * RBAC Option A: Members edit/soft-delete own uploads; Admin unlocks full control via GAS PIN Hash.
 */
(function (global) {
  'use strict';

  async function openEditModal(photoId) {
    const photos = global.AppMain.getPhotos(true);
    const photo = photos.find(function (p) { return p.id === photoId; });
    const session = global.AppApi.getSession();
    if (!photo || !session) return;

    const isOwner = String(photo.uploaded_by || '') === String(session.actor || '');
    if (session.role !== 'ADMIN' && !isOwner) {
      global.AppApi.showToast('แก้ไขได้เฉพาะภาพที่ตนเองอัปโหลด หรือปลดล็อกโหมด Admin', 'warn');
      return;
    }

    // Acquire Soft Queue Lock before opening editor
    const lockRes = await global.AppGuard.acquireEditLock(photoId, function () {
      openEditModal(photoId);
    });
    if (!lockRes.locked) return;

    const esc = global.AppApi.escapeHtml;
    const familyGroups = global.AppMain.getFamilyGroups();
    const currentGroups = String(photo.family_group || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);

    global.AppGuard.setDirty(true);
    global.AppMain.openModal(
      '<form id="edit-photo-form" class="flex flex-col gap-4">' +
        '<div class="flex items-center justify-between gap-2 pb-2 border-b border-light-outline-variant">' +
          '<h2 class="text-lg font-bold">แก้ไขข้อมูลภาพ</h2>' +
          '<span class="text-xs px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">ล็อกสิทธิ์แก้ไขชั่วคราวแล้ว</span>' +
        '</div>' +

        '<div class="flex items-center gap-3 bg-light-surface-container-low rounded-xl p-2.5">' +
          '<img src="' + esc(global.AppApi.getThumbUrl(photo.drive_file_id, 300)) + '" alt="" class="w-16 h-16 rounded-lg object-cover shrink-0">' +
          '<div class="text-xs text-light-on-surface-variant">' +
            '<p class="font-bold text-light-on-surface">อัปโหลดโดย: ' + esc(photo.uploaded_by || '-') + '</p>' +
            '<p>รหัสภาพ: ' + esc(photo.id) + ' · ขนาด ' + global.AppApi.formatNumber(photo.file_size_kb || 0, 1) + ' KB</p>' +
          '</div>' +
        '</div>' +

        '<div>' +
          '<label class="block text-xs font-semibold mb-1.5">กลุ่มสมาชิกในภาพ</label>' +
          '<div id="edit-family-chips" class="flex flex-wrap gap-2">' +
            familyGroups.map(function (g) {
              const checked = currentGroups.indexOf(g) > -1;
              return '<label class="touch-target inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-semibold cursor-pointer ' +
                (checked ? 'bg-light-primary text-white border-light-primary' : 'bg-white border-light-outline-variant') + '">' +
                '<input type="checkbox" name="editFamilyGroup" value="' + esc(g) + '"' + (checked ? ' checked' : '') + ' class="hidden">' +
                '<span>' + esc(g) + '</span>' +
              '</label>';
            }).join('') +
          '</div>' +
        '</div>' +

        '<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">' +
          '<div class="sm:col-span-2">' +
            '<label for="ed-caption" class="block text-xs font-semibold mb-1">คำบรรยายภาพ</label>' +
            '<input id="ed-caption" type="text" value="' + esc(photo.caption || '') + '" class="w-full rounded-xl border-light-outline-variant bg-light-surface text-sm px-3 py-2">' +
          '</div>' +
          '<div>' +
            '<label for="ed-taken" class="block text-xs font-semibold mb-1">วันเวลาที่ถ่ายจริง (YYYY-MM-DDTHH:mm)</label>' +
            '<input id="ed-taken" type="text" value="' + esc(photo.taken_at || '') + '" class="w-full rounded-xl border-light-outline-variant bg-light-surface text-sm px-3 py-2">' +
          '</div>' +
          '<div>' +
            '<label for="ed-trip" class="block text-xs font-semibold mb-1">ชื่อทริป</label>' +
            '<input id="ed-trip" type="text" value="' + esc(photo.trip_name || '') + '" class="w-full rounded-xl border-light-outline-variant bg-light-surface text-sm px-3 py-2">' +
          '</div>' +
          '<div>' +
            '<label for="ed-place" class="block text-xs font-semibold mb-1">ชื่อสถานที่</label>' +
            '<input id="ed-place" type="text" value="' + esc(photo.place_name || '') + '" class="w-full rounded-xl border-light-outline-variant bg-light-surface text-sm px-3 py-2">' +
          '</div>' +
          '<div>' +
            '<label for="ed-city" class="block text-xs font-semibold mb-1">จังหวัด / เมือง</label>' +
            '<input id="ed-city" type="text" value="' + esc(photo.province_or_city || '') + '" class="w-full rounded-xl border-light-outline-variant bg-light-surface text-sm px-3 py-2">' +
          '</div>' +
          '<div>' +
            '<label for="ed-country" class="block text-xs font-semibold mb-1">ประเทศ</label>' +
            '<input id="ed-country" type="text" value="' + esc(photo.country || '') + '" class="w-full rounded-xl border-light-outline-variant bg-light-surface text-sm px-3 py-2">' +
          '</div>' +
          '<div>' +
            '<label for="ed-biome" class="block text-xs font-semibold mb-1">บรรยากาศ / ธีม</label>' +
            '<select id="ed-biome" class="w-full rounded-xl border-light-outline-variant bg-light-surface text-sm px-3 py-2">' +
              ['URBAN', 'COASTAL', 'MOUNTAIN', 'HERITAGE'].map(function (b) {
                return '<option value="' + b + '"' + (photo.biome_theme === b ? ' selected' : '') + '>' + esc(global.AppConfig.BIOME_LABELS[b] || b) + '</option>';
              }).join('') +
            '</select>' +
          '</div>' +
          '<div class="sm:col-span-2">' +
            '<label for="ed-tags" class="block text-xs font-semibold mb-1">แท็กกำหนดเอง (คั่นด้วยจุลภาค)</label>' +
            '<input id="ed-tags" type="text" value="' + esc(photo.tags || '') + '" class="w-full rounded-xl border-light-outline-variant bg-light-surface text-sm px-3 py-2">' +
          '</div>' +
        '</div>' +

        '<div class="flex justify-end gap-2 pt-2 border-t border-light-outline-variant">' +
          '<button id="btn-edit-cancel" type="button" class="touch-target px-5 py-2 rounded-full border border-light-outline-variant text-sm font-semibold">ยกเลิก</button>' +
          '<button id="btn-edit-save" type="submit" class="touch-target px-6 py-2 rounded-full bg-light-primary text-white text-sm font-semibold">บันทึกการแก้ไข</button>' +
        '</div>' +
      '</form>'
    );

    document.querySelectorAll('#edit-family-chips input[type="checkbox"]').forEach(function (cb) {
      cb.addEventListener('change', function () {
        const lbl = cb.parentElement;
        if (cb.checked) {
          lbl.classList.add('bg-light-primary', 'text-white', 'border-light-primary');
          lbl.classList.remove('bg-white', 'border-light-outline-variant');
        } else {
          lbl.classList.remove('bg-light-primary', 'text-white', 'border-light-primary');
          lbl.classList.add('bg-white', 'border-light-outline-variant');
        }
      });
    });

    document.getElementById('btn-edit-cancel').addEventListener('click', async function () {
      global.AppGuard.setDirty(false);
      await global.AppGuard.releaseEditLock(photoId);
      global.AppMain.closeModal();
    });

    document.getElementById('edit-photo-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      const saveBtn = document.getElementById('btn-edit-save');
      saveBtn.disabled = true;
      saveBtn.textContent = 'กำลังบันทึก...';

      const pickedGroups = Array.from(document.querySelectorAll('input[name="editFamilyGroup"]:checked')).map(function (c) { return c.value; });
      const res = await global.AppApi.postAction('updatePhoto', {
        photoId: photoId,
        expectedUpdatedAt: photo.updated_at || '',
        patch: {
          caption: document.getElementById('ed-caption').value,
          taken_at: document.getElementById('ed-taken').value,
          trip_name: document.getElementById('ed-trip').value,
          place_name: document.getElementById('ed-place').value,
          province_or_city: document.getElementById('ed-city').value,
          country: document.getElementById('ed-country').value,
          biome_theme: document.getElementById('ed-biome').value,
          tags: document.getElementById('ed-tags').value,
          family_group: pickedGroups.length ? pickedGroups.join(', ') : 'ครอบครัว'
        }
      });

      if (res.ok && res.data && res.data.photo) {
        global.AppGuard.setDirty(false);
        global.AppMain.closeModal();
        global.AppMain.replacePhotoInState(res.data.photo);
        global.AppApi.showToast('บันทึกการแก้ไขเรียบร้อย', 'info');
      } else {
        saveBtn.disabled = false;
        saveBtn.textContent = 'บันทึกการแก้ไข';
        global.AppApi.showToast('[' + (res.code || 'ERR') + '] ' + (res.message || 'บันทึกไม่สำเร็จ'), 'error');
      }
    });
  }

  function confirmArchivePhoto(photoId) {
    const photo = global.AppMain.getPhotos(true).find(function (p) { return p.id === photoId; });
    if (!photo) return;
    const esc = global.AppApi.escapeHtml;

    global.AppMain.openModal(
      '<div class="flex flex-col gap-4">' +
        '<h2 class="text-lg font-bold text-light-error">ย้ายภาพลงถังขยะ?</h2>' +
        '<p class="text-sm text-light-on-surface-variant">ภาพ <strong>' + esc(photo.caption || photo.id) + '</strong> จะถูกซ่อนจากแกลเลอรี (ระบบใช้ Soft Delete — Admin สามารถกู้คืนจากถังขยะได้ภายหลัง)</p>' +
        '<div class="flex justify-end gap-2 pt-2">' +
          '<button id="btn-arc-cancel" type="button" class="touch-target px-5 py-2 rounded-full border border-light-outline-variant text-sm font-semibold">ยกเลิก</button>' +
          '<button id="btn-arc-confirm" type="button" class="touch-target px-5 py-2 rounded-full bg-light-error text-white text-sm font-semibold">ย้ายลงถังขยะ</button>' +
        '</div>' +
      '</div>'
    );

    document.getElementById('btn-arc-cancel').addEventListener('click', global.AppMain.closeModal);
    document.getElementById('btn-arc-confirm').addEventListener('click', async function () {
      const btn = document.getElementById('btn-arc-confirm');
      btn.disabled = true;
      btn.textContent = 'กำลังย้าย...';
      const res = await global.AppApi.postAction('archivePhoto', { photoId: photoId });
      if (res.ok) {
        global.AppMain.closeModal();
        global.AppMain.markPhotoArchivedInState(photoId);
        global.AppApi.showToast('ย้ายภาพลงถังขยะแล้ว', 'info');
      } else {
        btn.disabled = false;
        btn.textContent = 'ย้ายลงถังขยะ';
        global.AppApi.showToast('[' + (res.code || 'ERR') + '] ' + (res.message || 'ลบไม่สำเร็จ'), 'error');
      }
    });
  }

  function openAdminPanel(defaultTab) {
    const session = global.AppApi.getSession();
    if (!session) return;
    if (session.role !== 'ADMIN') {
      openAdminUnlockModal();
      return;
    }
    renderAdminConsole(defaultTab || 'trash');
  }

  function openAdminUnlockModal() {
    global.AppMain.openModal(
      '<form id="admin-unlock-form" class="flex flex-col gap-4">' +
        '<div class="flex items-center gap-2">' +
          '<i data-lucide="shield-check" class="w-5 h-5 text-light-primary"></i>' +
          '<h2 class="text-lg font-bold">ปลดล็อกโหมดผู้ดูแลระบบ (Admin)</h2>' +
        '</div>' +
        '<p class="text-xs text-light-on-surface-variant">กรอกรหัส Admin เพื่อเข้าแก้ไข/ปรับปรุงภาพทุกสมาชิก กู้คืนถังขยะ และดูประวัติ Activity Logs (ตรวจสอบผ่าน SHA-256 บน Google Apps Script)</p>' +
        '<input id="input-admin-pin" type="password" required placeholder="กรอกรหัส Admin" class="w-full rounded-xl border-light-outline-variant bg-light-surface px-4 py-2.5 text-sm">' +
        '<p id="admin-unlock-err" class="hidden text-xs text-light-error font-semibold"></p>' +
        '<div class="flex justify-end gap-2">' +
          '<button id="btn-unlock-cancel" type="button" class="touch-target px-5 py-2 rounded-full border border-light-outline-variant text-sm font-semibold">ยกเลิก</button>' +
          '<button id="btn-unlock-go" type="submit" class="touch-target px-6 py-2 rounded-full bg-light-primary text-white text-sm font-semibold">ยืนยันปลดล็อก</button>' +
        '</div>' +
      '</form>'
    );

    document.getElementById('btn-unlock-cancel').addEventListener('click', global.AppMain.closeModal);
    document.getElementById('admin-unlock-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      const btn = document.getElementById('btn-unlock-go');
      const errEl = document.getElementById('admin-unlock-err');
      btn.disabled = true;
      btn.textContent = 'กำลังตรวจสอบ...';
      errEl.classList.add('hidden');

      const res = await global.AppApi.postAction('unlockAdmin', {
        adminPin: document.getElementById('input-admin-pin').value
      });
      if (res.ok) {
        const s = global.AppApi.getSession();
        s.role = 'ADMIN';
        global.AppApi.saveSession(s);
        global.AppMain.syncHeaderUserUI();
        await global.AppMain.fetchPhotos(true);
        global.AppApi.showToast('เข้าสู่โหมด Admin เรียบร้อย', 'info');
        renderAdminConsole('trash');
      } else {
        btn.disabled = false;
        btn.textContent = 'ยืนยันปลดล็อก';
        errEl.textContent = res.message || 'รหัส Admin ไม่ถูกต้อง';
        errEl.classList.remove('hidden');
      }
    });
  }

  async function renderAdminConsole(activeTab) {
    const esc = global.AppApi.escapeHtml;
    global.AppMain.openModal(
      '<div class="flex flex-col gap-4">' +
        '<div class="flex items-center justify-between border-b border-light-outline-variant pb-3">' +
          '<div class="flex items-center gap-2"><i data-lucide="shield" class="w-5 h-5 text-light-primary"></i><h2 class="text-lg font-bold">ศูนย์ควบคุมผู้ดูแลระบบ (Admin)</h2></div>' +
          '<button id="btn-admin-close" type="button" class="touch-target px-3 py-1 rounded-full border border-light-outline-variant text-xs font-semibold">ปิด</button>' +
        '</div>' +
        '<div class="flex flex-wrap gap-2">' +
          '<button type="button" data-adm-tab="trash" class="touch-target px-4 py-1.5 rounded-full text-xs font-semibold ' + (activeTab === 'trash' ? 'bg-light-primary text-white' : 'bg-light-surface-container-low') + '">ถังขยะ &amp; กู้คืน</button>' +
          '<button type="button" data-adm-tab="all" class="touch-target px-4 py-1.5 rounded-full text-xs font-semibold ' + (activeTab === 'all' ? 'bg-light-primary text-white' : 'bg-light-surface-container-low') + '">จัดการภาพทั้งหมด</button>' +
          '<button type="button" data-adm-tab="logs" class="touch-target px-4 py-1.5 rounded-full text-xs font-semibold ' + (activeTab === 'logs' ? 'bg-light-primary text-white' : 'bg-light-surface-container-low') + '">Activity Logs</button>' +
        '</div>' +
        '<div id="admin-tab-body" class="min-h-48 text-sm">กำลังโหลดข้อมูล...</div>' +
      '</div>'
    );

    document.getElementById('btn-admin-close').addEventListener('click', global.AppMain.closeModal);
    document.querySelectorAll('[data-adm-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () { renderAdminConsole(btn.getAttribute('data-adm-tab')); });
    });

    const body = document.getElementById('admin-tab-body');
    if (activeTab === 'logs') {
      const res = await global.AppApi.postAction('listLogs', { limit: 80 });
      if (!res.ok) {
        body.innerHTML = '<p class="text-light-error">' + esc(res.message) + '</p>';
        return;
      }
      const logs = (res.data && res.data.logs) || [];
      body.innerHTML = logs.length ? (
        '<div class="overflow-x-auto"><table class="w-full text-xs border-collapse">' +
          '<thead><tr class="border-b border-light-outline-variant text-left"><th class="py-2 pr-2">เวลา</th><th class="py-2 pr-2">ผู้ใช้</th><th class="py-2 pr-2">คำสั่ง</th><th class="py-2">รายละเอียด</th></tr></thead>' +
          '<tbody>' + logs.map(function (l) {
            return '<tr class="border-b border-light-outline-variant/40"><td class="py-1.5 pr-2 whitespace-nowrap">' + esc(global.AppApi.formatDateDisplay(l.timestamp)) + '</td><td class="py-1.5 pr-2 font-semibold">' + esc(l.actor) + ' (' + esc(l.role) + ')</td><td class="py-1.5 pr-2">' + esc(l.action) + '</td><td class="py-1.5">' + esc(l.detail) + '</td></tr>';
          }).join('') + '</tbody></table></div>'
      ) : '<p class="text-light-on-surface-variant text-center py-6">ยังไม่มีประวัติ Log</p>';
      return;
    }

    const list = global.AppMain.getPhotos(true).filter(function (p) {
      return activeTab === 'trash' ? p.status === 'ARCHIVED' : p.status !== 'ARCHIVED';
    });

    if (!list.length) {
      body.innerHTML = '<p class="text-light-on-surface-variant text-center py-8">' + (activeTab === 'trash' ? 'ถังขยะว่างเปล่า' : 'ยังไม่มีภาพในระบบ') + '</p>';
      return;
    }

    body.innerHTML = '<div class="flex flex-col gap-2 max-h-96 overflow-y-auto">' + list.map(function (p) {
      return '<div class="p-2.5 rounded-xl bg-light-surface-container-low flex items-center justify-between gap-2">' +
        '<div class="flex items-center gap-2.5 min-w-0">' +
          '<img src="' + esc(global.AppApi.getThumbUrl(p.drive_file_id, 200)) + '" alt="" class="w-11 h-11 rounded object-cover shrink-0">' +
          '<div class="min-w-0">' +
            '<p class="font-bold text-xs truncate">' + esc(p.caption || p.province_or_city || p.id) + '</p>' +
            '<p class="text-[11px] text-light-on-surface-variant">' + esc(p.uploaded_by) + ' · ' + esc(p.family_group) + ' · ' + global.AppApi.formatNumber(p.file_size_kb || 0, 0) + ' KB</p>' +
          '</div>' +
        '</div>' +
        '<div class="flex items-center gap-1.5 shrink-0">' +
          (activeTab === 'trash'
            ? '<button type="button" data-adm-restore="' + esc(p.id) + '" class="px-3 py-1.5 rounded-full bg-emerald-700 text-white text-xs font-semibold">กู้คืน</button>' +
              '<button type="button" data-adm-perm="' + esc(p.id) + '" class="px-3 py-1.5 rounded-full bg-light-error text-white text-xs font-semibold">ลบถาวร</button>'
            : '<button type="button" data-adm-edit="' + esc(p.id) + '" class="px-3 py-1.5 rounded-full bg-light-primary text-white text-xs font-semibold">แก้ไข</button>' +
              '<button type="button" data-adm-arc="' + esc(p.id) + '" class="px-3 py-1.5 rounded-full border border-red-300 text-red-800 text-xs font-semibold">ถังขยะ</button>') +
        '</div>' +
      '</div>';
    }).join('') + '</div>';

    body.querySelectorAll('[data-adm-edit]').forEach(function (b) {
      b.addEventListener('click', function () { openEditModal(b.getAttribute('data-adm-edit')); });
    });
    body.querySelectorAll('[data-adm-arc]').forEach(function (b) {
      b.addEventListener('click', function () { confirmArchivePhoto(b.getAttribute('data-adm-arc')); });
    });
    body.querySelectorAll('[data-adm-restore]').forEach(function (b) {
      b.addEventListener('click', async function () {
        const id = b.getAttribute('data-adm-restore');
        const res = await global.AppApi.postAction('restorePhoto', { photoId: id });
        if (res.ok) {
          global.AppApi.showToast('กู้คืนภาพเรียบร้อย', 'info');
          await global.AppMain.fetchPhotos(true);
          renderAdminConsole('trash');
        } else {
          global.AppApi.showToast(res.message || 'กู้คืนไม่สำเร็จ', 'error');
        }
      });
    });
    body.querySelectorAll('[data-adm-perm]').forEach(function (b) {
      b.addEventListener('click', async function () {
        const id = b.getAttribute('data-adm-perm');
        if (!global.confirm('ยืนยันย้ายไฟล์ลงถังขยะ Google Drive และบันทึก Snapshot สำรองสำหรับภาพ ' + id + ' ?')) return;
        const res = await global.AppApi.postAction('permanentDeletePhoto', {
          photoId: id,
          confirmToken: 'CONFIRM_DELETE_' + id
        });
        if (res.ok) {
          global.AppApi.showToast('ดำเนินการลบถาวรพร้อมสำรอง Log แล้ว', 'info');
          await global.AppMain.fetchPhotos(true);
          renderAdminConsole('trash');
        } else {
          global.AppApi.showToast(res.message || 'ลบถาวรไม่สำเร็จ', 'error');
        }
      });
    });
  }

  global.AppAdmin = {
    openEditModal: openEditModal,
    confirmArchivePhoto: confirmArchivePhoto,
    openAdminPanel: openAdminPanel
  };
})(window);
