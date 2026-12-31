/**
 * Family Archive — High-Contrast Flat Bento Home View (ui-bento.js)
 * Upgraded v1.4.0: Numeric Epoch Sorting (3 modes), Normalized Grouping + Expand All,
 * Live Search, and Multi-Photo Batch Grouping Mode (Option A RBAC).
 */
(function (global) {
  'use strict';

  const state = {
    familyFilter: 'ALL',
    groupAxis: 'province_or_city',
    selectedBucket: 'ALL',
    sortMode: 'TAKEN_DESC', // TAKEN_DESC | TAKEN_ASC | UPLOAD_DESC
    searchQuery: '',
    showAllBuckets: false,
    onlyNew: false,
    page: 1,
    batchMode: false,
    selectedIds: {}
  };

  function getAxisLabel(axis) {
    return ({
      province_or_city: 'เมือง / จังหวัด',
      trip_name: 'ทริปการเดินทาง',
      place_name: 'สถานที่',
      country: 'ประเทศ',
      biome_theme: 'บรรยากาศ',
      tags: 'แท็กกำหนดเอง'
    })[axis] || 'เมือง / จังหวัด';
  }

  function normKey(str) {
    return String(str || '').trim().replace(/\s+/g, ' ').toLowerCase();
  }

  function extractBuckets(photos, axis) {
    const map = {};
    photos.forEach(function (p) {
      const raw = String(p[axis] || '').trim();
      const parts = (axis === 'tags' && raw)
        ? raw.split(',').map(function (s) { return s.trim(); }).filter(Boolean)
        : [raw || 'ไม่ระบุ'];
      parts.forEach(function (display) {
        const nk = normKey(display) || 'ไม่ระบุ';
        if (!map[nk]) map[nk] = { key: nk, label: display, count: 0 };
        map[nk].count++;
      });
    });
    return Object.keys(map)
      .map(function (k) { return map[k]; })
      .sort(function (a, b) { return b.count - a.count || a.label.localeCompare(b.label, 'th'); });
  }

  function filterAndSort(photos, lastSeenIso) {
    const parseMs = global.AppApi.parseTimestampMs;
    const lastSeenMs = parseMs(lastSeenIso);
    const q = normKey(state.searchQuery);

    const out = photos.filter(function (p) {
      if (state.onlyNew && lastSeenMs > 0 && parseMs(p.created_at) <= lastSeenMs) return false;
      if (state.familyFilter !== 'ALL') {
        const groups = String(p.family_group || '').split(',').map(function (s) { return s.trim(); });
        if (groups.indexOf(state.familyFilter) === -1 && String(p.uploaded_by || '') !== state.familyFilter) return false;
      }
      if (state.selectedBucket !== 'ALL') {
        const raw = String(p[state.groupAxis] || '').trim() || 'ไม่ระบุ';
        if (state.groupAxis === 'tags') {
          const tags = raw.split(',').map(normKey);
          if (tags.indexOf(state.selectedBucket) === -1) return false;
        } else if (normKey(raw) !== state.selectedBucket) {
          return false;
        }
      }
      if (q) {
        const hay = normKey([p.caption, p.trip_name, p.province_or_city, p.place_name, p.country, p.tags, p.uploaded_by, p.family_group].join(' '));
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    out.sort(function (a, b) {
      const ta = parseMs(a.taken_at) || parseMs(a.created_at);
      const tb = parseMs(b.taken_at) || parseMs(b.created_at);
      const ca = parseMs(a.created_at);
      const cb = parseMs(b.created_at);
      if (state.sortMode === 'UPLOAD_DESC') {
        if (cb !== ca) return cb - ca;
        return tb - ta;
      }
      if (state.sortMode === 'TAKEN_ASC') {
        if (ta !== tb) return ta - tb;
        return ca - cb;
      }
      if (tb !== ta) return tb - ta;
      if (cb !== ca) return cb - ca;
      return String(b.id || '').localeCompare(String(a.id || ''));
    });
    return out;
  }

  function canEditPhoto(photo, session) {
    if (!session) return false;
    return session.role === 'ADMIN' || String(photo.uploaded_by || '') === String(session.actor || '');
  }

  function render(photos, session, lastSeenIso) {
    const root = document.getElementById('view-bento');
    if (!root) return;
    const esc = global.AppApi.escapeHtml;
    const fmtNum = global.AppApi.formatNumber;
    const parseMs = global.AppApi.parseTimestampMs;

    if (!photos || photos.length === 0) {
      root.innerHTML =
        '<div class="bento-grid">' +
          '<div class="bento-card dark bento-span-2 gap-4">' +
            '<span class="inline-flex items-center gap-1.5 text-xs font-bold text-bento-green uppercase"><span class="w-2 h-2 rounded-full bg-bento-green"></span> READY TO ARCHIVE</span>' +
            '<h2 class="text-fluid-display font-bold text-white">ยังไม่มีภาพใน Family Archive</h2>' +
            '<p class="text-sm text-slate-300">เริ่มต้นเก็บความทรงจำแรกของครอบครัว ระบบจะย่อภาพ อ่านพิกัดสถานที่จาก EXIF และจัดเก็บใน Google Drive อัตโนมัติ</p>' +
            '<div><button type="button" data-go-upload="1" class="touch-target inline-flex items-center gap-2 px-6 py-3 rounded-full bg-bento-coral text-white font-bold text-sm"><i data-lucide="cloud-upload" class="w-4 h-4"></i><span>อัปโหลดภาพแรกของครอบครัว</span></button></div>' +
          '</div>' +
          '<div class="bento-card light bento-span-2 items-center justify-center text-center gap-3 min-h-56">' +
            '<div class="w-16 h-16 rounded-full bento-soft-box flex items-center justify-center"><i data-lucide="camera" class="w-7 h-7 text-bento-coral"></i></div>' +
            '<p class="font-bold">รองรับภาพทุกสกุล (JPG, PNG, WebP, GIF, HEIC, AVIF, BMP, TIFF)</p>' +
            '<p class="text-xs bento-muted max-w-sm">ใส่คำบรรยายแยกทีละรูป จัดกลุ่มหลายภาพพร้อมกัน และแชร์เข้า LINE / Email ได้ทันที</p>' +
          '</div>' +
        '</div>';
      bindEmptyEvents(root);
      refreshIcons();
      return;
    }

    const familyGroups = global.AppMain.getFamilyGroups();
    const familyFiltered = photos.filter(function (p) {
      if (state.familyFilter === 'ALL') return true;
      const g = String(p.family_group || '').split(',').map(function (s) { return s.trim(); });
      return g.indexOf(state.familyFilter) > -1 || String(p.uploaded_by || '') === state.familyFilter;
    });
    const buckets = extractBuckets(familyFiltered, state.groupAxis);
    if (state.selectedBucket !== 'ALL' && !buckets.some(function (b) { return b.key === state.selectedBucket; })) {
      state.selectedBucket = 'ALL';
    }

    const visible = filterAndSort(photos, lastSeenIso);
    const totalKb = visible.reduce(function (sum, p) { return sum + (Number(p.file_size_kb) || 0); }, 0);
    const lead = visible[0] || photos[0];
    const second = visible[1] || null;
    const third = visible[2] || null;

    if (lead && lead.drive_file_id) {
      global.AppMain.setAmbientBackdrop(global.AppApi.getThumbUrl(lead.drive_file_id, 1000), lead.dominant_color, lead);
    }

    const lastSeenMs = parseMs(lastSeenIso);
    const newPhotos = lastSeenMs > 0
      ? photos.filter(function (p) { return parseMs(p.created_at) > lastSeenMs; }).slice(0, 4)
      : [];

    const familyChipsHtml =
      '<button type="button" data-fam="ALL" class="bento-chip text-xs ' + (state.familyFilter === 'ALL' ? 'bento-chip-active' : 'bento-chip-idle') + '">ทุกคน <span class="kpi-num ml-1 opacity-80">' + fmtNum(photos.length) + '</span></button>' +
      familyGroups.map(function (g) {
        return '<button type="button" data-fam="' + esc(g) + '" class="bento-chip text-xs ' + (state.familyFilter === g ? 'bento-chip-active' : 'bento-chip-idle') + '">' + esc(g) + '</button>';
      }).join('');

    const shownBuckets = state.showAllBuckets ? buckets : buckets.slice(0, 12);
    const bucketChipsHtml =
      '<button type="button" data-bucket="ALL" class="bento-chip text-xs ' + (state.selectedBucket === 'ALL' ? 'bento-chip-accent' : 'bento-chip-idle') + '">ทั้งหมด <span class="kpi-num ml-1">' + fmtNum(familyFiltered.length) + '</span></button>' +
      shownBuckets.map(function (b) {
        const label = state.groupAxis === 'biome_theme' ? (global.AppConfig.BIOME_LABELS[b.label] || b.label) : b.label;
        return '<button type="button" data-bucket="' + esc(b.key) + '" class="bento-chip text-xs ' + (state.selectedBucket === b.key ? 'bento-chip-accent' : 'bento-chip-idle') + '">' + esc(label) + ' <span class="kpi-num ml-1 opacity-80">' + fmtNum(b.count) + '</span></button>';
      }).join('') +
      (buckets.length > 12 ? '<button type="button" id="bento-toggle-buckets" class="bento-chip bento-chip-idle text-xs">' + (state.showAllBuckets ? 'ย่อกลุ่ม ▲' : '+ ดูทั้งหมด (' + buckets.length + ')') + '</button>' : '');

    const activeBucketObj = buckets.find(function (b) { return b.key === state.selectedBucket; });
    const heroTitle = activeBucketObj
      ? (state.groupAxis === 'biome_theme' ? (global.AppConfig.BIOME_LABELS[activeBucketObj.label] || activeBucketObj.label) : activeBucketObj.label)
      : (state.familyFilter !== 'ALL' ? 'อัลบั้ม: ' + state.familyFilter : (lead.province_or_city || lead.trip_name || 'ความทรงจำครอบครัว'));
    const heroCoords = (lead.latitude && lead.longitude ? lead.latitude + '°, ' + lead.longitude + '°' : (lead.country || 'FAMILY ARCHIVE'));

    const pageSize = global.AppConfig.PAGE_SIZE || 36;
    const totalPages = Math.max(1, Math.ceil(visible.length / pageSize));
    if (state.page > totalPages) state.page = totalPages;
    const pageSlice = visible.slice((state.page - 1) * pageSize, state.page * pageSize);
    const selectedCount = Object.keys(state.selectedIds).filter(function (k) { return state.selectedIds[k]; }).length;

    root.innerHTML =
      '<section class="bento-card light gap-3">' +
        '<div class="flex flex-wrap items-center justify-between gap-2">' +
          '<div class="flex flex-wrap items-center gap-2">' + familyChipsHtml + '</div>' +
          '<div class="flex items-center gap-2 flex-wrap">' +
            '<input id="bento-search-input" type="search" value="' + esc(state.searchQuery) + '" placeholder="ค้นหาคำบรรยาย / ทริป / เมือง / แท็ก..." class="bento-input !rounded-full text-xs !px-4 !py-2 w-48 sm:w-56">' +
            '<select id="bento-axis-select" aria-label="จัดกลุ่มตาม" class="bento-input !rounded-full text-xs font-semibold py-2 px-4">' +
              ['province_or_city', 'trip_name', 'place_name', 'country', 'biome_theme', 'tags'].map(function (ax) {
                return '<option value="' + ax + '"' + (state.groupAxis === ax ? ' selected' : '') + '>จัดกลุ่ม: ' + getAxisLabel(ax) + '</option>';
              }).join('') +
            '</select>' +
            '<select id="bento-sort-select" aria-label="เรียงลำดับภาพ" class="bento-input !rounded-full text-xs font-semibold py-2 px-4">' +
              '<option value="TAKEN_DESC"' + (state.sortMode === 'TAKEN_DESC' ? ' selected' : '') + '>ถ่ายล่าสุดก่อน ↓</option>' +
              '<option value="TAKEN_ASC"' + (state.sortMode === 'TAKEN_ASC' ? ' selected' : '') + '>ถ่ายเก่าสุดก่อน ↑</option>' +
              '<option value="UPLOAD_DESC"' + (state.sortMode === 'UPLOAD_DESC' ? ' selected' : '') + '>อัปโหลดล่าสุด (FIFO) ↓</option>' +
            '</select>' +
          '</div>' +
        '</div>' +
        '<div class="flex flex-wrap items-center gap-2 pt-2">' + bucketChipsHtml + '</div>' +
      '</section>' +

      (newPhotos.length ? buildJustAddedStrip(newPhotos) : '') +

      (visible.length ? buildHeroBento(heroTitle, heroCoords, lead, second, third, visible.length, totalKb) :
        '<div class="bento-card light text-center py-10 text-sm bento-muted">ไม่พบภาพในตัวกรองที่เลือก ลองเปลี่ยนคำค้นหาหรือกลุ่มด้านบน</div>') +

      (state.batchMode ? (
        '<div class="bento-card dark !flex-row flex-wrap items-center justify-between gap-2 !py-3 !px-5">' +
          '<span class="text-sm font-bold text-white">โหมดจัดกลุ่มหลายภาพ · เลือกแล้ว <span class="kpi-num text-bento-green">' + selectedCount + '</span> ภาพ</span>' +
          '<div class="flex flex-wrap items-center gap-2">' +
            '<button id="btn-batch-select-all" type="button" class="touch-target px-4 py-1.5 rounded-full bg-white/15 text-white text-xs font-semibold">เลือกทั้งหน้า</button>' +
            '<button id="btn-batch-apply" type="button"' + (selectedCount === 0 ? ' disabled' : '') + ' class="touch-target px-5 py-1.5 rounded-full bg-bento-coral text-white text-xs font-bold disabled:opacity-40">จัดกลุ่ม / ย้ายทริป (' + selectedCount + ')</button>' +
            '<button id="btn-batch-cancel" type="button" class="touch-target px-4 py-1.5 rounded-full bg-white/10 text-slate-200 text-xs font-semibold">ปิดโหมดเลือก</button>' +
          '</div>' +
        '</div>'
      ) : '') +

      (pageSlice.length ? (
        '<section class="flex flex-col gap-4 pt-2">' +
          '<div class="flex flex-wrap items-center justify-between gap-2 px-1">' +
            '<h2 class="text-lg font-bold">แกลเลอรีทั้งหมด <span class="kpi-num text-bento-coral ml-1">' + fmtNum(visible.length) + '</span> <span class="text-sm font-normal bento-muted">ภาพ</span></h2>' +
            '<div class="flex items-center gap-2">' +
              (state.onlyNew ? '<button id="bento-clear-new" type="button" class="bento-chip bento-chip-accent text-xs">แสดงภาพทั้งหมด</button>' : '') +
              '<button id="btn-toggle-batch" type="button" class="bento-chip ' + (state.batchMode ? 'bento-chip-active' : 'bento-surface-pill') + ' text-xs inline-flex items-center gap-1.5"><i data-lucide="layers" class="w-3.5 h-3.5 text-bento-indigo"></i><span>' + (state.batchMode ? 'กำลังเลือกหลายภาพ' : 'จัดกลุ่มหลายภาพ') + '</span></button>' +
            '</div>' +
          '</div>' +
          '<div class="bento-grid">' +
            pageSlice.map(function (p) { return buildPhotoCard(p, session, lastSeenMs); }).join('') +
          '</div>' +
          (totalPages > 1 ? buildPagination(state.page, totalPages) : '') +
        '</section>'
      ) : '');

    bindEvents(root, visible, pageSlice, session);
    refreshIcons();
  }

  function buildJustAddedStrip(newPhotos) {
    const esc = global.AppApi.escapeHtml;
    return '<section class="bento-card dark gap-3">' +
      '<div class="flex items-center justify-between">' +
        '<span class="text-sm font-bold text-white flex items-center gap-2"><span class="w-2.5 h-2.5 rounded-full bg-bento-green"></span> เพิ่งอัปโหลดล่าสุด (Just Added)</span>' +
        '<span class="kpi-num text-xs px-3 py-1 rounded-full bg-bento-coral text-white font-bold">+' + newPhotos.length + ' NEW</span>' +
      '</div>' +
      '<div class="grid grid-cols-2 sm:grid-cols-4 gap-3">' +
        newPhotos.map(function (p) {
          return '<button type="button" data-open-slider="' + esc(p.id) + '" class="text-left bg-white/10 hover:bg-white/15 p-2 rounded-[20px] transition-colors">' +
            '<div class="h-28 rounded-[14px] overflow-hidden bg-black/20"><img src="' + esc(global.AppApi.getThumbUrl(p.drive_file_id, 400)) + '" referrerpolicy="no-referrer" loading="lazy" decoding="async" alt="" class="w-full h-full object-cover" onerror="window.AppApi.handleImgFallback(this,\'' + esc(p.drive_file_id) + '\',400)"></div>' +
            '<p class="text-xs font-bold text-white truncate mt-2 px-1">' + esc(p.caption || p.province_or_city || 'ภาพใหม่') + '</p>' +
            '<p class="text-[11px] text-slate-300 truncate px-1">' + esc(p.uploaded_by || '') + ' · ' + esc(global.AppApi.formatDateDisplay(p.taken_at)) + '</p>' +
          '</button>';
        }).join('') +
      '</div>' +
    '</section>';
  }

  function buildHeroBento(heroTitle, heroCoords, lead, second, third, count, totalKb) {
    const esc = global.AppApi.escapeHtml;
    const fmtNum = global.AppApi.formatNumber;
    return '<div class="bento-grid">' +
      '<section class="bento-card dark bento-span-2 gap-5">' +
        '<div class="flex items-center justify-between gap-2">' +
          '<span class="kpi-num text-xs font-semibold text-bento-green uppercase tracking-wide">' + esc(heroCoords) + '</span>' +
          '<span class="kpi-num text-xs px-3 py-1 rounded-full bg-white/10 text-slate-200">' + fmtNum(count) + ' PHOTOS</span>' +
        '</div>' +
        '<div class="flex flex-col gap-2">' +
          '<h1 class="text-fluid-display font-bold text-white">' + esc(heroTitle) + '</h1>' +
          '<p class="text-sm text-slate-300 line-clamp-2">' + esc(lead.caption || 'บันทึกความทรงจำการเดินทางและช่วงเวลาสำคัญของครอบครัว') + '</p>' +
        '</div>' +
        '<div class="flex flex-wrap items-center gap-2.5">' +
          '<button type="button" data-open-slider="' + esc(lead.id) + '" class="touch-target inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-bento-coral hover:opacity-95 text-white text-sm font-bold"><i data-lucide="gallery-horizontal-end" class="w-4 h-4"></i><span>เปิดสไลด์การ์ด</span></button>' +
          '<button type="button" data-go-upload="1" class="touch-target inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white/12 hover:bg-white/20 text-white text-sm font-semibold"><i data-lucide="image-plus" class="w-4 h-4 text-bento-green"></i><span>อัปโหลดเพิ่ม</span></button>' +
          '<button type="button" id="btn-print-bento-a4" class="touch-target inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white text-sm font-semibold"><i data-lucide="printer" class="w-4 h-4"></i><span>พิมพ์ A4</span></button>' +
        '</div>' +
      '</section>' +

      '<button type="button" data-open-slider="' + esc(lead.id) + '" class="bento-card light bento-span-2 !p-3 text-left gap-2.5 hover:-translate-y-0.5">' +
        '<div class="w-full h-64 rounded-[20px] overflow-hidden bento-soft-box">' +
          '<img src="' + esc(global.AppApi.getThumbUrl(lead.drive_file_id, 900)) + '" referrerpolicy="no-referrer" decoding="async" alt="" class="w-full h-full object-cover" onerror="window.AppApi.handleImgFallback(this,\'' + esc(lead.drive_file_id) + '\',900)">' +
        '</div>' +
        '<div class="flex items-center justify-between gap-2 px-2">' +
          '<span class="font-bold text-sm truncate">' + esc(lead.caption || lead.place_name || 'ภาพเด่นประจำกลุ่ม') + '</span>' +
          '<span class="px-3 py-1 rounded-full bento-soft-box text-xs font-semibold shrink-0">' + esc(lead.family_group || 'ครอบครัว') + '</span>' +
        '</div>' +
      '</button>' +

      (second ? (
        '<button type="button" data-open-slider="' + esc(second.id) + '" class="bento-card light !p-3 text-left gap-2 hover:-translate-y-0.5">' +
          '<div class="w-full h-44 rounded-[20px] overflow-hidden bento-soft-box">' +
            '<img src="' + esc(global.AppApi.getThumbUrl(second.drive_file_id, 600)) + '" referrerpolicy="no-referrer" loading="lazy" decoding="async" alt="" class="w-full h-full object-cover" onerror="window.AppApi.handleImgFallback(this,\'' + esc(second.drive_file_id) + '\',600)">' +
          '</div>' +
          '<span class="font-bold text-xs truncate px-2">' + esc(second.caption || second.province_or_city || 'ภาพล่าสุด') + '</span>' +
        '</button>'
      ) : '<div class="bento-card light items-center justify-center text-center text-xs bento-muted">อัปโหลดภาพเพิ่มเพื่อแสดงในช่องนี้</div>') +

      '<div class="bento-card dark gap-3">' +
        '<div class="flex items-center justify-between"><span class="text-[11px] font-bold tracking-wider uppercase text-slate-400">COLLECTION</span><span class="w-2.5 h-2.5 rounded-full bg-bento-green"></span></div>' +
        '<div><p class="kpi-num text-3xl font-bold text-white">' + fmtNum(count) + '</p><p class="text-xs text-slate-300 mt-0.5">ภาพในมุมมองนี้</p></div>' +
        '<div class="flex items-center justify-between pt-2 border-t border-white/10 text-xs"><span class="text-slate-400">ความจุรวม</span><span class="kpi-num font-bold text-bento-green">' + fmtNum(totalKb / 1024, 2) + ' MB</span></div>' +
      '</div>' +

      '<button type="button" data-open-slider="' + esc((third || lead).id) + '" class="bento-card light bento-span-2 !p-3 !flex-row items-center gap-4 text-left hover:-translate-y-0.5">' +
        '<div class="w-32 sm:w-44 h-36 rounded-[20px] overflow-hidden bento-soft-box shrink-0">' +
          '<img src="' + esc(global.AppApi.getThumbUrl((third || lead).drive_file_id, 600)) + '" referrerpolicy="no-referrer" loading="lazy" decoding="async" alt="" class="w-full h-full object-cover" onerror="window.AppApi.handleImgFallback(this,\'' + esc((third || lead).drive_file_id) + '\',600)">' +
        '</div>' +
        '<div class="flex flex-col gap-1.5 pr-2 min-w-0">' +
          '<span class="text-xs font-bold text-bento-coral uppercase">CARD SLIDER &amp; TV MODE</span>' +
          '<span class="font-bold text-base">ชมภาพถ่ายแบบเต็มตา</span>' +
          '<span class="text-xs bento-muted">เลื่อนดูภาพลื่นไหล ขยายเต็มจอ Lightbox และเปิดโหมด TV Cinema ได้ทันที</span>' +
        '</div>' +
      '</button>' +
    '</div>';
  }

  function buildPhotoCard(photo, session, lastSeenMs) {
    const esc = global.AppApi.escapeHtml;
    const isNew = Boolean(lastSeenMs > 0 && global.AppApi.parseTimestampMs(photo.created_at) > lastSeenMs);
    const editable = canEditPhoto(photo, session);
    const fav = photo.is_favorite === true || String(photo.is_favorite).toLowerCase() === 'true';
    const picked = Boolean(state.selectedIds[photo.id]);

    return '<article data-card-id="' + esc(photo.id) + '" data-card-color="' + esc(photo.dominant_color || '#6360E8') + '" class="photo-card bento-card light !p-3 gap-2.5 hover:-translate-y-0.5 ' + (picked ? 'ring-2 ring-bento-indigo' : (isNew ? 'new-photo-shimmer' : '')) + '">' +
      '<div class="relative w-full h-48 rounded-[18px] overflow-hidden bento-soft-box cursor-pointer" ' + (state.batchMode && editable ? 'data-pick-id="' + esc(photo.id) + '"' : 'data-open-slider="' + esc(photo.id) + '"') + '>' +
        '<img src="' + esc(global.AppApi.getThumbUrl(photo.drive_file_id, 600)) + '" referrerpolicy="no-referrer" loading="lazy" decoding="async" alt="' + esc(photo.caption || '') + '" class="w-full h-full object-cover" onerror="window.AppApi.handleImgFallback(this,\'' + esc(photo.drive_file_id) + '\',600)">' +
        (state.batchMode && editable
          ? '<span class="absolute top-2.5 right-2.5 w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold ' + (picked ? 'bg-bento-indigo text-white' : 'bg-white/90 text-slate-700') + '">' + (picked ? '✓' : '') + '</span>'
          : (isNew ? '<span class="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-bento-coral text-white text-[11px] font-bold">NEW</span>' : '')) +
        '<span class="absolute bottom-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-bento-dark/80 text-white text-[11px] font-medium">' + esc(photo.province_or_city || photo.place_name || 'ทั่วไป') + '</span>' +
      '</div>' +
      '<div class="flex flex-col gap-1 px-1 flex-1">' +
        '<div class="flex items-center justify-between gap-1" data-cap-wrap="' + esc(photo.id) + '">' +
          '<p class="font-bold text-sm line-clamp-1">' + esc(photo.caption || photo.place_name || photo.province_or_city || photo.trip_name || 'ความทรงจำครอบครัว') + '</p>' +
          (editable ? '<button type="button" data-qcap-id="' + esc(photo.id) + '" aria-label="แก้คำบรรยายด่วน" class="shrink-0 bento-muted hover:text-bento-coral p-1" title="แก้คำบรรยายด่วน"><i data-lucide="edit-3" class="w-3.5 h-3.5"></i></button>' : '') +
        '</div>' +
        '<p class="text-xs bento-muted">' + esc(global.AppApi.formatDateDisplay(photo.taken_at)) + ' · ' + esc(photo.family_group || 'ครอบครัว') + '</p>' +
        '<p class="text-[11px] bento-muted">โดย ' + esc(photo.uploaded_by || '-') + (photo.trip_name ? ' · ' + esc(photo.trip_name) : '') + '</p>' +
      '</div>' +
      '<div class="flex items-center justify-between pt-2">' +
        '<button type="button" data-fav-id="' + esc(photo.id) + '" aria-label="รายการโปรด" class="touch-target px-3 rounded-full bento-soft-box text-xs font-semibold inline-flex items-center gap-1 ' + (fav ? 'text-bento-coral' : 'bento-muted hover:text-bento-coral') + '"><i data-lucide="heart" class="w-4 h-4' + (fav ? ' fill-current' : '') + '"></i><span>' + (fav ? 'โปรด' : '') + '</span></button>' +
        '<div class="flex items-center gap-1">' +
          '<button type="button" data-share-id="' + esc(photo.id) + '" aria-label="แชร์ภาพ" class="touch-target px-2.5 rounded-full bento-soft-box text-xs font-semibold inline-flex items-center justify-center hover:text-bento-indigo" title="แชร์ LINE / Email / ดาวน์โหลด"><i data-lucide="share-2" class="w-3.5 h-3.5"></i></button>' +
          (editable ? (
            '<button type="button" data-edit-id="' + esc(photo.id) + '" aria-label="แก้ไขข้อมูลภาพ" class="touch-target px-3 rounded-full bento-soft-box text-xs font-semibold hover:text-bento-indigo inline-flex items-center gap-1"><i data-lucide="pencil" class="w-3.5 h-3.5"></i><span>แก้</span></button>' +
            '<button type="button" data-del-id="' + esc(photo.id) + '" aria-label="ย้ายลงถังขยะ" class="touch-target px-2.5 rounded-full bento-soft-box text-xs font-semibold text-red-600 inline-flex items-center justify-center"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>'
          ) : '') +
        '</div>' +
      '</div>' +
    '</article>';
  }

  function buildPagination(page, totalPages) {
    return '<div class="flex items-center justify-center gap-3 pt-2">' +
      '<button type="button" data-page="' + (page - 1) + '"' + (page <= 1 ? ' disabled' : '') + ' class="bento-chip bento-surface-pill text-sm disabled:opacity-40">ก่อนหน้า</button>' +
      '<span class="kpi-num text-sm font-bold px-4 py-2 rounded-full bento-surface-pill">' + page + ' / ' + totalPages + '</span>' +
      '<button type="button" data-page="' + (page + 1) + '"' + (page >= totalPages ? ' disabled' : '') + ' class="bento-chip bento-surface-pill text-sm disabled:opacity-40">ถัดไป</button>' +
    '</div>';
  }

  function bindEmptyEvents(root) {
    root.querySelectorAll('[data-go-upload]').forEach(function (btn) {
      btn.addEventListener('click', function () { global.AppMain.switchView('upload'); });
    });
  }

  function bindEvents(root, visible, pageSlice, session) {
    bindEmptyEvents(root);
    root.querySelectorAll('[data-fam]').forEach(function (btn) {
      btn.addEventListener('click', function () { state.familyFilter = btn.getAttribute('data-fam'); state.selectedBucket = 'ALL'; state.page = 1; global.AppMain.renderCurrentView(); });
    });
    root.querySelectorAll('[data-bucket]').forEach(function (btn) {
      btn.addEventListener('click', function () { state.selectedBucket = btn.getAttribute('data-bucket'); state.page = 1; global.AppMain.renderCurrentView(); });
    });
    const toggleBuckets = root.querySelector('#bento-toggle-buckets');
    if (toggleBuckets) toggleBuckets.addEventListener('click', function () { state.showAllBuckets = !state.showAllBuckets; global.AppMain.renderCurrentView(); });

    const searchInp = root.querySelector('#bento-search-input');
    if (searchInp) {
      let timer = null;
      searchInp.addEventListener('input', function () {
        clearTimeout(timer);
        timer = setTimeout(function () {
          state.searchQuery = searchInp.value;
          state.page = 1;
          global.AppMain.renderCurrentView();
          const re = document.getElementById('bento-search-input');
          if (re) { re.focus(); re.setSelectionRange(re.value.length, re.value.length); }
        }, 250);
      });
    }

    const axisSel = root.querySelector('#bento-axis-select');
    if (axisSel) axisSel.addEventListener('change', function () { state.groupAxis = axisSel.value; state.selectedBucket = 'ALL'; state.showAllBuckets = false; state.page = 1; global.AppMain.renderCurrentView(); });

    const sortSel = root.querySelector('#bento-sort-select');
    if (sortSel) sortSel.addEventListener('change', function () { state.sortMode = sortSel.value; state.page = 1; global.AppMain.renderCurrentView(); });

    const clearNew = root.querySelector('#bento-clear-new');
    if (clearNew) clearNew.addEventListener('click', function () { state.onlyNew = false; global.AppMain.renderCurrentView(); });

    const toggleBatch = root.querySelector('#btn-toggle-batch');
    if (toggleBatch) toggleBatch.addEventListener('click', function () { state.batchMode = !state.batchMode; if (!state.batchMode) state.selectedIds = {}; global.AppMain.renderCurrentView(); });

    const batchSelAll = root.querySelector('#btn-batch-select-all');
    if (batchSelAll) {
      batchSelAll.addEventListener('click', function () {
        pageSlice.forEach(function (p) { if (canEditPhoto(p, session)) state.selectedIds[p.id] = true; });
        global.AppMain.renderCurrentView();
      });
    }
    const batchApply = root.querySelector('#btn-batch-apply');
    if (batchApply) {
      batchApply.addEventListener('click', function () {
        const ids = Object.keys(state.selectedIds).filter(function (k) { return state.selectedIds[k]; });
        global.AppAdmin.openBatchGroupModal(ids, function () { state.batchMode = false; state.selectedIds = {}; });
      });
    }
    const batchCancel = root.querySelector('#btn-batch-cancel');
    if (batchCancel) batchCancel.addEventListener('click', function () { state.batchMode = false; state.selectedIds = {}; global.AppMain.renderCurrentView(); });

    root.querySelectorAll('[data-pick-id]').forEach(function (el) {
      el.addEventListener('click', function () {
        const id = el.getAttribute('data-pick-id');
        state.selectedIds[id] = !state.selectedIds[id];
        global.AppMain.renderCurrentView();
      });
    });

    const printBtn = root.querySelector('#btn-print-bento-a4');
    if (printBtn) printBtn.addEventListener('click', function () { global.AppMain.printPhotosA4(visible.slice(0, 12)); });

    root.querySelectorAll('[data-open-slider]').forEach(function (el) {
      el.addEventListener('click', function () { global.AppSlider.openWithPhoto(el.getAttribute('data-open-slider'), visible); });
    });
    root.querySelectorAll('[data-fav-id]').forEach(function (btn) {
      btn.addEventListener('click', function () { global.AppMain.toggleFavorite(btn.getAttribute('data-fav-id')); });
    });
    root.querySelectorAll('[data-share-id]').forEach(function (btn) {
      btn.addEventListener('click', function () { global.AppShare.openShareModal(btn.getAttribute('data-share-id')); });
    });
    root.querySelectorAll('[data-qcap-id]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const id = btn.getAttribute('data-qcap-id');
        const target = visible.find(function (p) { return p.id === id; });
        const wrap = root.querySelector('[data-cap-wrap="' + id + '"]');
        if (!target || !wrap) return;
        const esc = global.AppApi.escapeHtml;
        wrap.innerHTML =
          '<input type="text" data-qcap-inp="' + esc(id) + '" value="' + esc(target.caption || '') + '" placeholder="พิมพ์คำบรรยายภาพ..." class="bento-input flex-1 min-w-0 !min-h-0 text-xs !px-2.5 !py-1.5">' +
          '<button type="button" data-qcap-save="' + esc(id) + '" class="px-3 py-1.5 rounded-full bg-bento-coral text-white text-xs font-bold shrink-0">บันทึก</button>' +
          '<button type="button" data-qcap-cancel="1" class="px-2 py-1.5 rounded-full bento-soft-box text-xs shrink-0">✕</button>';
        const inp = wrap.querySelector('[data-qcap-inp]');
        const saveBtn = wrap.querySelector('[data-qcap-save]');
        const cancelBtn = wrap.querySelector('[data-qcap-cancel]');
        if (inp) { inp.focus(); inp.select(); }
        const doSave = async function () { saveBtn.disabled = true; await global.AppMain.quickUpdateCaption(id, inp.value); };
        saveBtn.addEventListener('click', doSave);
        cancelBtn.addEventListener('click', function () { global.AppMain.renderCurrentView(); });
        inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') doSave(); if (e.key === 'Escape') global.AppMain.renderCurrentView(); });
      });
    });
    root.querySelectorAll('[data-edit-id]').forEach(function (btn) {
      btn.addEventListener('click', function () { global.AppAdmin.openEditModal(btn.getAttribute('data-edit-id')); });
    });
    root.querySelectorAll('[data-del-id]').forEach(function (btn) {
      btn.addEventListener('click', function () { global.AppAdmin.confirmArchivePhoto(btn.getAttribute('data-del-id')); });
    });
    root.querySelectorAll('[data-page]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const p = Number(btn.getAttribute('data-page'));
        if (p >= 1) { state.page = p; global.AppMain.renderCurrentView(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
      });
    });
    root.querySelectorAll('.photo-card').forEach(function (card) {
      card.addEventListener('mouseenter', function () {
        const hovered = visible.find(function (p) { return p.id === card.getAttribute('data-card-id'); });
        if (hovered && global.AppBgEngine) global.AppBgEngine.previewPhotoHover(hovered);
      });
    });
  }

  function refreshIcons() {
    if (global.lucide && typeof global.lucide.createIcons === 'function') global.lucide.createIcons();
  }

  function showOnlyNewPhotos() {
    state.onlyNew = true; state.familyFilter = 'ALL'; state.selectedBucket = 'ALL'; state.page = 1;
    global.AppMain.switchView('bento');
  }

  global.AppBento = { render: render, showOnlyNewPhotos: showOnlyNewPhotos };
})(window);
