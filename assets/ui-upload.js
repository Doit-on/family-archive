/**
 * Family Archive — Upload & Multi-User FIFO Queue View (ui-upload.js)
 * Stage-Before-Upload: Per-photo caption inputs + Instant local previews + Server FIFO Queue
 */
(function (global) {
  'use strict';

  const queueItems = [];
  let isProcessing = false;
  let selectedGroups = ['ครอบครัว'];
  let serverQueueSnapshot = { count: 0, activeActor: '' };

  function render(photos, session) {
    const root = document.getElementById('view-upload');
    if (!root) return;
    const esc = global.AppApi.escapeHtml;
    const fmtNum = global.AppApi.formatNumber;
    const familyGroups = global.AppMain.getFamilyGroups();

    if (session && session.memberGroup && selectedGroups.length === 1 && selectedGroups[0] === 'ครอบครัว' && !queueItems.length) {
      selectedGroups = [session.memberGroup];
    }

    const existingTrips = Array.from(new Set((photos || []).map(function (p) { return String(p.trip_name || '').trim(); }).filter(Boolean)));
    const totalMb = (photos || []).reduce(function (sum, p) { return sum + (Number(p.file_size_kb) || 0); }, 0) / 1024;

    root.innerHTML =
      '<div class="flex flex-col gap-1">' +
        '<span class="text-xs font-semibold text-light-primary uppercase tracking-wide">UPLOAD &amp; MULTI-USER QUEUE</span>' +
        '<h1 class="text-fluid-h1 font-bold">อัปโหลดภาพถ่ายครอบครัว</h1>' +
      '</div>' +

      '<div id="server-queue-alert" class="' + (serverQueueSnapshot.count > 0 ? '' : 'hidden ') + 'rounded-xl bg-amber-50 border border-amber-300 px-4 py-3 text-sm text-amber-900 flex items-center gap-2">' +
        '<i data-lucide="clock" class="w-4 h-4 shrink-0"></i>' +
        '<span id="server-queue-text">' + buildServerQueueText() + '</span>' +
      '</div>' +

      '<div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">' +
        '<section class="lg:col-span-6 flex flex-col gap-4">' +
          '<div class="bg-light-surface-container-lowest/95 border border-light-outline-variant rounded-2xl p-5 flex flex-col gap-4">' +
            '<div>' +
              '<label class="block text-sm font-bold mb-2">1. เลือกกลุ่มสมาชิกในภาพ (เลือกได้หลายกลุ่ม)</label>' +
              '<div id="upload-group-chips" class="flex flex-wrap gap-2">' +
                familyGroups.map(function (g) {
                  const active = selectedGroups.indexOf(g) > -1;
                  return '<button type="button" data-up-group="' + esc(g) + '" class="touch-target px-4 py-1.5 rounded-full text-sm font-semibold border transition-colors ' +
                    (active ? 'bg-light-primary text-white border-light-primary' : 'bg-light-surface border-light-outline-variant hover:bg-light-surface-container-low') +
                  '">' + esc(g) + '</button>';
                }).join('') +
              '</div>' +
            '</div>' +

            '<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">' +
              '<div>' +
                '<label for="upload-trip" class="block text-xs font-semibold mb-1">2. ชื่ออัลบั้ม / ทริป (ใช้ร่วมกันทั้งชุด)</label>' +
                '<input id="upload-trip" list="trip-datalist" type="text" placeholder="เช่น ทริปเชียงใหม่ ธ.ค. 2026" class="w-full rounded-xl border-light-outline-variant bg-light-surface text-sm px-3 py-2">' +
                '<datalist id="trip-datalist">' + existingTrips.map(function (t) { return '<option value="' + esc(t) + '"></option>'; }).join('') + '</datalist>' +
              '</div>' +
              '<div>' +
                '<label for="upload-city" class="block text-xs font-semibold mb-1">เมือง / จังหวัด (ปล่อยว่างเพื่ออ่านจาก GPS)</label>' +
                '<input id="upload-city" type="text" placeholder="อ่านจากพิกัด GPS อัตโนมัติ" class="w-full rounded-xl border-light-outline-variant bg-light-surface text-sm px-3 py-2">' +
              '</div>' +
              '<div>' +
                '<label for="upload-caption" class="block text-xs font-semibold mb-1">คำบรรยายร่วม (ไม่บังคับ — พิมพ์แยกรายภาพด้านขวาได้)</label>' +
                '<input id="upload-caption" type="text" placeholder="ปล่อยว่างไว้เพื่อใส่คำบรรยายทีละภาพ" class="w-full rounded-xl border-light-outline-variant bg-light-surface text-sm px-3 py-2">' +
              '</div>' +
              '<div>' +
                '<label for="upload-tags" class="block text-xs font-semibold mb-1">แท็กกำหนดเอง (คั่นด้วยจุลภาค)</label>' +
                '<input id="upload-tags" type="text" placeholder="เช่น วันเกิด, คาเฟ่, ทะเล" class="w-full rounded-xl border-light-outline-variant bg-light-surface text-sm px-3 py-2">' +
              '</div>' +
            '</div>' +
          '</div>' +

          '<div id="upload-dropzone" class="bg-light-surface-container-low/95 border-2 border-dashed border-light-outline rounded-2xl p-7 flex flex-col items-center justify-center text-center gap-3 min-h-52 transition-colors">' +
            '<div class="w-14 h-14 rounded-full bg-white border border-light-outline-variant flex items-center justify-center text-light-primary">' +
              '<i data-lucide="image-plus" class="w-7 h-7"></i>' +
            '</div>' +
            '<h2 class="font-bold text-base">ลากวางไฟล์ภาพที่นี่ หรือเลือกจากเครื่อง / มือถือ</h2>' +
            '<p class="text-xs text-light-on-surface-variant max-w-md">รองรับ JPG, PNG, WebP และ <strong>.HEIC จาก iPhone</strong> · เมื่อเลือกภาพแล้วสามารถพิมพ์คำบรรยายแยกทีละภาพด้านขวาก่อนกดอัปโหลดได้</p>' +
            '<div class="flex flex-wrap items-center justify-center gap-2 pt-2">' +
              '<label class="touch-target cursor-pointer inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-light-primary hover:bg-light-primary-container text-white text-sm font-semibold">' +
                '<i data-lucide="folder-open" class="w-4 h-4"></i><span>เลือกหลายภาพ</span>' +
                '<input id="upload-file-input" type="file" multiple accept="image/*" class="hidden">' +
              '</label>' +
              '<label class="touch-target cursor-pointer inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white border border-light-outline-variant hover:bg-light-surface-container text-sm font-semibold">' +
                '<i data-lucide="camera" class="w-4 h-4 text-light-primary"></i><span>ถ่ายภาพด้วยกล้อง</span>' +
                '<input id="upload-camera-input" type="file" accept="image/*" capture="environment" class="hidden">' +
              '</label>' +
            '</div>' +
          '</div>' +
        '</section>' +

        '<aside class="lg:col-span-6 flex flex-col gap-4">' +
          '<div class="bg-light-surface-container-lowest/95 border border-light-outline-variant rounded-2xl p-5 flex flex-col gap-3">' +
            '<div class="flex items-center justify-between">' +
              '<span id="upload-batch-title" class="font-bold text-sm">สถานะคิวอัปโหลด</span>' +
              '<span id="upload-batch-pct" class="text-xs font-bold text-light-primary">0%</span>' +
            '</div>' +
            '<progress id="upload-batch-progress" value="0" max="100" class="warm-progress w-full"></progress>' +
            '<p id="upload-batch-sub" class="text-xs text-light-on-surface-variant">เลือกภาพทางซ้าย -> ใส่คำบรรยายแต่ละภาพ -> กดปุ่มเริ่มอัปโหลด</p>' +
            '<button id="btn-start-upload-queue" type="button" class="hidden touch-target w-full rounded-full bg-light-primary hover:bg-light-primary-container text-white font-semibold py-2.5 px-5 text-sm inline-flex items-center justify-center gap-2">' +
              '<i data-lucide="upload-cloud" class="w-4 h-4"></i><span id="btn-start-upload-label">เริ่มอัปโหลดทั้งหมด</span>' +
            '</button>' +
          '</div>' +

          '<div class="bg-light-surface-container-lowest/95 border border-light-outline-variant rounded-2xl p-4 flex flex-col gap-2">' +
            '<div class="flex items-center justify-between pb-2 border-b border-light-outline-variant/60">' +
              '<span class="text-sm font-bold">รายการภาพและคำบรรยายรายรูป</span>' +
              '<div class="flex items-center gap-2">' +
                '<span id="upload-queue-count" class="text-xs text-light-on-surface-variant">' + queueItems.length + ' ไฟล์</span>' +
                '<button id="btn-clear-err-queue" type="button" class="hidden text-xs text-light-error font-semibold underline">ล้างที่พลาด</button>' +
                '<button id="btn-clear-done-queue" type="button" class="hidden text-xs text-light-primary underline">ล้างที่เสร็จ</button>' +
              '</div>' +
            '</div>' +
            '<div id="upload-queue-list" class="flex flex-col gap-2.5 max-h-[420px] overflow-y-auto pr-1"></div>' +
          '</div>' +

          '<div class="bg-light-surface-container-low/95 border border-light-outline-variant rounded-2xl p-4 flex flex-col gap-1">' +
            '<div class="flex items-center justify-between text-xs font-semibold">' +
              '<span>พื้นที่ภาพในแอปปัจจุบัน</span>' +
              '<span>' + fmtNum((photos || []).length) + ' ภาพ · ' + fmtNum(totalMb, 2) + ' MB</span>' +
            '</div>' +
            '<p class="text-[11px] text-light-on-surface-variant">ดูความจุ Google Drive คงเหลือและสรุปรายคนได้ในแท็บ <strong>สรุปผล</strong></p>' +
          '</div>' +
        '</aside>' +
      '</div>';

    bindUploadEvents(root);
    renderQueueList();
    if (global.lucide) global.lucide.createIcons();
  }

  function bindUploadEvents(root) {
    root.querySelectorAll('[data-up-group]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const g = btn.getAttribute('data-up-group');
        const idx = selectedGroups.indexOf(g);
        if (idx > -1) {
          if (selectedGroups.length > 1) selectedGroups.splice(idx, 1);
        } else {
          selectedGroups.push(g);
        }
        render(global.AppMain.getPhotos(), global.AppApi.getSession());
      });
    });

    const onFiles = function (fileList) {
      const files = Array.from(fileList || []).filter(function (f) {
        return f.type.startsWith('image/') || /\.(jpg|jpeg|png|webp|heic|heif)$/i.test(f.name);
      });
      if (!files.length) {
        global.AppApi.showToast('กรุณาเลือกไฟล์รูปภาพ (JPG, PNG, WebP, HEIC)', 'warn');
        return;
      }
      const sharedCaption = ((document.getElementById('upload-caption') || {}).value || '').trim();

      files.forEach(function (file) {
        const isHeic = /\.(heic|heif)$/i.test(file.name);
        queueItems.push({
          id: global.AppApi.generateRequestId(),
          file: file,
          name: file.name,
          status: 'READY', // READY | QUEUED | COMPRESSING | UPLOADING | WAITING_QUEUE | DONE | ERROR
          progress: 0,
          detail: 'พร้อมส่ง · พิมพ์คำบรรยายเฉพาะภาพด้านล่างแล้วกดเริ่มอัปโหลด',
          previewUrl: isHeic ? '' : URL.createObjectURL(file),
          caption: sharedCaption,
          meta: {}
        });
      });

      renderQueueList();
      global.AppApi.showToast('เพิ่ม ' + files.length + ' ภาพลงคิวแล้ว ใส่คำบรรยายรายภาพแล้วกดเริ่มอัปโหลดได้เลย', 'info');
    };

    const fileInput = root.querySelector('#upload-file-input');
    const camInput = root.querySelector('#upload-camera-input');
    if (fileInput) fileInput.addEventListener('change', function () { onFiles(fileInput.files); fileInput.value = ''; });
    if (camInput) camInput.addEventListener('change', function () { onFiles(camInput.files); camInput.value = ''; });

    const dropzone = root.querySelector('#upload-dropzone');
    if (dropzone) {
      dropzone.addEventListener('dragover', function (e) { e.preventDefault(); dropzone.classList.add('border-light-primary', 'bg-light-surface-container'); });
      dropzone.addEventListener('dragleave', function () { dropzone.classList.remove('border-light-primary', 'bg-light-surface-container'); });
      dropzone.addEventListener('drop', function (e) {
        e.preventDefault();
        dropzone.classList.remove('border-light-primary', 'bg-light-surface-container');
        onFiles(e.dataTransfer.files);
      });
    }

    const startBtn = root.querySelector('#btn-start-upload-queue');
    if (startBtn) {
      startBtn.addEventListener('click', startQueuedUploads);
    }

    const clearBtn = root.querySelector('#btn-clear-done-queue');
    if (clearBtn) {
      clearBtn.addEventListener('click', function () {
        for (let i = queueItems.length - 1; i >= 0; i--) {
          if (queueItems[i].status === 'DONE') removeItemAt(i);
        }
        syncUploadingGuard();
        renderQueueList();
      });
    }

    const clearErrBtn = root.querySelector('#btn-clear-err-queue');
    if (clearErrBtn) {
      clearErrBtn.addEventListener('click', function () {
        for (let i = queueItems.length - 1; i >= 0; i--) {
          if (queueItems[i].status === 'ERROR') removeItemAt(i);
        }
        syncUploadingGuard();
        renderQueueList();
        global.AppApi.showToast('ล้างรายการที่อัปโหลดไม่สำเร็จแล้ว', 'info');
      });
    }
  }

  function removeItemAt(idx) {
    const it = queueItems[idx];
    if (it && it.previewUrl && it.previewUrl.startsWith('blob:')) {
      try { URL.revokeObjectURL(it.previewUrl); } catch (e) { /* noop */ }
    }
    queueItems.splice(idx, 1);
  }

  function startQueuedUploads() {
    const trip = ((document.getElementById('upload-trip') || {}).value || '').trim();
    const city = ((document.getElementById('upload-city') || {}).value || '').trim();
    const tags = ((document.getElementById('upload-tags') || {}).value || '').trim();
    const fam = selectedGroups.join(', ');

    let count = 0;
    queueItems.forEach(function (item) {
      if (item.status === 'READY' || item.status === 'ERROR') {
        item.status = 'QUEUED';
        item.progress = 5;
        item.detail = 'รอคิวประมวลผล...';
        item.meta = {
          familyGroup: fam,
          tripName: trip,
          provinceOrCity: city,
          tags: tags
        };
        count++;
      }
    });
    if (!count) return;
    renderQueueList();
    processQueueSequentially();
  }

  function syncUploadingGuard() {
    const active = queueItems.filter(function (i) {
      return i.status === 'QUEUED' || i.status === 'COMPRESSING' || i.status === 'UPLOADING' || i.status === 'WAITING_QUEUE';
    }).length;
    global.AppGuard.setUploading(active);
  }

  async function processQueueSequentially() {
    if (isProcessing) return;
    isProcessing = true;

    while (true) {
      const next = queueItems.find(function (item) { return item.status === 'QUEUED'; });
      if (!next) break;
      syncUploadingGuard();

      try {
        next.status = 'COMPRESSING';
        next.progress = 25;
        next.detail = 'กำลังอ่าน EXIF และเตรียมภาพ...';
        renderQueueList();

        const processed = await global.AppExif.processPhotoFile(next.file);
        if (processed.previewUrl) next.previewUrl = processed.previewUrl;
        next.status = 'UPLOADING';
        next.progress = 60;
        next.detail = (processed.isHeicPassthrough ? 'กำลังส่ง .HEIC ต้นฉบับ (' : 'กำลังส่งขึ้น Google Drive (') +
          processed.estKb + ' KB)' + (processed.hasExifGps ? ' · พบ GPS' : '');
        renderQueueList();

        const res = await global.AppApi.uploadPhotoWithQueueRetry({
          requestId: next.id,
          sourceType: 'MANUAL_UPLOAD',
          fileName: processed.fileName,
          mimeType: processed.mimeType,
          base64Data: processed.base64Data,
          width: processed.width,
          height: processed.height,
          takenAt: processed.takenAt,
          latitude: processed.latitude,
          longitude: processed.longitude,
          dominantColor: processed.dominantColor,
          familyGroup: next.meta.familyGroup || selectedGroups.join(', '),
          tripName: next.meta.tripName || '',
          provinceOrCity: next.meta.provinceOrCity || '',
          caption: String(next.caption || '').trim(),
          tags: next.meta.tags || ''
        }, function (attempt, waitSec, queueInfo) {
          next.status = 'WAITING_QUEUE';
          const active = queueInfo && queueInfo.activeActor ? ('ต่อจาก ' + queueInfo.activeActor) : 'เซิร์ฟเวอร์';
          next.detail = 'รอคิว ' + active + ' (รอบ ' + attempt + ' · ลองใหม่ใน ' + waitSec + ' วิ)';
          renderQueueList();
        });

        if (res.ok && res.data && res.data.photo) {
          next.status = 'DONE';
          next.progress = 100;
          const place = res.data.photo.province_or_city || res.data.photo.place_name || 'บันทึกเรียบร้อย';
          next.detail = place + ' · ' + res.data.photo.file_size_kb + ' KB';
          global.AppMain.onPhotoUploaded(res.data.photo);
        } else {
          next.status = 'ERROR';
          next.detail = '[' + (res.code || 'ERR') + '] ' + (res.message || 'อัปโหลดไม่สำเร็จ');
        }
      } catch (err) {
        next.status = 'ERROR';
        next.detail = String(err && err.message ? err.message : err);
      }
      renderQueueList();
    }

    isProcessing = false;
    syncUploadingGuard();
    const doneCount = queueItems.filter(function (i) { return i.status === 'DONE'; }).length;
    if (doneCount > 0) {
      global.AppApi.showToast('อัปโหลดภาพเสร็จสิ้น ' + doneCount + ' ภาพ', 'info');
    }
    renderQueueList();
  }

  function renderQueueList() {
    const listEl = document.getElementById('upload-queue-list');
    const countEl = document.getElementById('upload-queue-count');
    const pctEl = document.getElementById('upload-batch-pct');
    const progEl = document.getElementById('upload-batch-progress');
    const titleEl = document.getElementById('upload-batch-title');
    const subEl = document.getElementById('upload-batch-sub');
    const startBtn = document.getElementById('btn-start-upload-queue');
    const startLbl = document.getElementById('btn-start-upload-label');
    if (!listEl) return;

    const esc = global.AppApi.escapeHtml;
    const total = queueItems.length;
    const readyCnt = queueItems.filter(function (i) { return i.status === 'READY'; }).length;
    const done = queueItems.filter(function (i) { return i.status === 'DONE'; }).length;
    const errCnt = queueItems.filter(function (i) { return i.status === 'ERROR'; }).length;
    const pct = total ? Math.round((done / total) * 100) : 0;

    const clearDoneBtn = document.getElementById('btn-clear-done-queue');
    const clearErrBtn = document.getElementById('btn-clear-err-queue');
    if (clearDoneBtn) clearDoneBtn.classList.toggle('hidden', done === 0);
    if (clearErrBtn) clearErrBtn.classList.toggle('hidden', errCnt === 0);

    if (startBtn && startLbl) {
      const sendable = readyCnt + errCnt;
      startBtn.classList.toggle('hidden', isProcessing || sendable === 0);
      startLbl.textContent = 'เริ่มอัปโหลดทั้งหมด (' + sendable + ' ภาพ)';
    }

    if (countEl) countEl.textContent = total + ' ไฟล์';
    if (pctEl) pctEl.textContent = pct + '%';
    if (progEl) progEl.value = pct;
    if (titleEl) {
      titleEl.textContent = total === 0 ? 'สถานะคิวอัปโหลด' :
        (isProcessing ? 'กำลังอัปโหลดทีละภาพอย่างปลอดภัย...' :
          (readyCnt > 0 ? 'รอตรวจสอบคำบรรยายก่อนส่ง (' + readyCnt + ' ภาพ)' :
            (errCnt > 0 ? 'เสร็จสิ้นบางส่วน (พบ ' + errCnt + ' ไฟล์ผิดพลาด)' : 'อัปโหลดครบทุกภาพแล้ว')));
    }
    if (subEl) {
      subEl.textContent = total === 0
        ? 'เลือกภาพทางซ้าย -> พิมพ์คำบรรยายเฉพาะแต่ละภาพ -> กดเริ่มอัปโหลด'
        : ('สำเร็จ ' + done + ' / ' + total + ' ภาพ' + (readyCnt > 0 ? ' · สามารถพิมพ์คำบรรยายแยกทีละรูปด้านล่างก่อนกดส่ง' : ''));
    }

    if (!total) {
      listEl.innerHTML = '<p class="text-xs text-light-on-surface-variant text-center py-6">ยังไม่มีไฟล์ในคิว</p>';
      return;
    }

    listEl.innerHTML = queueItems.map(function (item) {
      const editableCap = item.status === 'READY' || item.status === 'ERROR';
      const canRemove = item.status === 'READY' || item.status === 'ERROR' || item.status === 'QUEUED' || item.status === 'DONE';
      const removeBtn = canRemove
        ? '<button type="button" data-remove-q="' + esc(item.id) + '" aria-label="ลบออกจากคิว" title="ลบออกจากคิว" class="w-8 h-8 rounded-full border border-light-outline-variant bg-white hover:bg-red-50 hover:text-red-800 inline-flex items-center justify-center text-xs font-bold shrink-0">✕</button>'
        : '';

      const statusBadge = item.status === 'DONE'
        ? '<span class="text-emerald-700 font-bold text-xs">✓ เสร็จ</span>'
        : item.status === 'READY'
          ? '<span class="px-2 py-0.5 rounded-full bg-light-surface-container text-light-primary font-semibold text-[11px]">รอส่ง</span>'
          : item.status === 'ERROR'
            ? '<button type="button" data-retry-q="' + esc(item.id) + '" class="px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 text-xs font-semibold">ลองใหม่</button>'
            : '<span class="inline-flex items-center justify-center w-9 h-9 rounded-full border-2 border-light-surface-container border-t-light-primary text-[11px] font-bold">' + item.progress + '%</span>';

      return '<div class="flex flex-col gap-2 p-2.5 rounded-xl bg-light-surface-container-low border border-light-outline-variant/60">' +
        '<div class="flex items-center justify-between gap-2">' +
          '<div class="flex items-center gap-2.5 min-w-0">' +
            (item.previewUrl
              ? '<img src="' + item.previewUrl + '" alt="" class="w-12 h-12 rounded-lg object-cover shrink-0 border border-light-outline-variant">'
              : '<div class="w-12 h-12 rounded-lg bg-light-surface-container flex items-center justify-center shrink-0 text-light-primary"><i data-lucide="image" class="w-5 h-5"></i></div>') +
            '<div class="min-w-0">' +
              '<p class="text-xs font-bold truncate">' + esc(item.name) + '</p>' +
              '<p class="text-[11px] ' + (item.status === 'ERROR' ? 'text-light-error' : 'text-light-on-surface-variant') + ' truncate">' + esc(item.detail) + '</p>' +
            '</div>' +
          '</div>' +
          '<div class="flex items-center gap-1.5 shrink-0">' + statusBadge + removeBtn + '</div>' +
        '</div>' +
        (editableCap
          ? '<input type="text" data-cap-q="' + esc(item.id) + '" value="' + esc(item.caption || '') + '" placeholder="พิมพ์คำบรรยายเฉพาะภาพนี้... (ไม่บังคับ)" class="w-full rounded-lg border-light-outline-variant bg-white text-xs px-3 py-1.5">'
          : (item.caption ? '<p class="text-xs text-light-on-surface px-1">💬 ' + esc(item.caption) + '</p>' : '')) +
      '</div>';
    }).join('');

    listEl.querySelectorAll('[data-cap-q]').forEach(function (inp) {
      inp.addEventListener('input', function () {
        const target = queueItems.find(function (i) { return i.id === inp.getAttribute('data-cap-q'); });
        if (target) target.caption = inp.value;
      });
    });

    listEl.querySelectorAll('[data-retry-q]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const target = queueItems.find(function (i) { return i.id === btn.getAttribute('data-retry-q'); });
        if (target) {
          target.status = 'READY';
          startQueuedUploads();
        }
      });
    });

    listEl.querySelectorAll('[data-remove-q]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const id = btn.getAttribute('data-remove-q');
        const idx = queueItems.findIndex(function (i) { return i.id === id; });
        if (idx > -1) {
          removeItemAt(idx);
          syncUploadingGuard();
          renderQueueList();
        }
      });
    });
    if (global.lucide) global.lucide.createIcons();
  }

  function buildServerQueueText() {
    if (!serverQueueSnapshot || !serverQueueSnapshot.count) return '';
    return 'ขณะนี้ ' + (serverQueueSnapshot.activeActor || 'สมาชิกอื่น') +
      ' กำลังอัปโหลดภาพอยู่ (' + serverQueueSnapshot.count + ' คิว) — หากคุณอัปโหลดพร้อมกัน ระบบจะจัดคิว FIFO ให้อัตโนมัติ';
  }

  function updateServerQueueIndicator(snapshot) {
    serverQueueSnapshot = snapshot || { count: 0, activeActor: '' };
    const box = document.getElementById('server-queue-alert');
    const txt = document.getElementById('server-queue-text');
    if (!box || !txt) return;
    if (serverQueueSnapshot.count > 0) {
      txt.textContent = buildServerQueueText();
      box.classList.remove('hidden');
    } else {
      box.classList.add('hidden');
    }
  }

  global.AppUpload = {
    render: render,
    updateServerQueueIndicator: updateServerQueueIndicator
  };
})(window);
