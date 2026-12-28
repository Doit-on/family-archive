/**
 * Family Archive — High-Contrast Flat Bento Home View (ui-bento.js)
 * Skills: bento-grid-ui (4-col Flat Widgets, Carbon Dark vs Crisp White, Pill Chips)
 * Preserves 100% existing features: 7-Axis Grouping, Quick Inline Caption, Share, RBAC Option A
 */
(function (global) {
  'use strict';

  const state = {
    familyFilter: 'ALL',
    groupAxis: 'province_or_city',
    selectedBucket: 'ALL',
    sortOrder: 'DESC',
    onlyNew: false,
    page: 1
  };

  function getAxisLabel(axis) {
    const map = {
      province_or_city: 'เมือง / จังหวัด',
      trip_name: 'ทริปการเดินทาง',
      place_name: 'สถานที่',
      country: 'ประเทศ',
      biome_theme: 'บรรยากาศ',
      tags: 'แท็กกำหนดเอง'
    };
    return map[axis] || 'เมือง / จังหวัด';
  }

  function extractBuckets(photos, axis) {
    const counts = {};
    photos.forEach(function (p) {
      const raw = String(p[axis] || '').trim();
      const parts = (axis === 'tags' && raw)
        ? raw.split(',').map(function (s) { return s.trim(); }).filter(Boolean)
        : [raw || 'ไม่ระบุ'];
      parts.forEach(function (k) { counts[k] = (counts[k] || 0) + 1; });
    });
    return Object.keys(counts)
      .map(function (k) { return { key: k, count: counts[k] }; })
      .sort(function (a, b) { return b.count - a.count; });
  }

  function filterAndSort(photos, lastSeenIso) {
    const out = photos.filter(function (p) {
      if (state.onlyNew && lastSeenIso && String(p.created_at || '') <= lastSeenIso) return false;
      if (state.familyFilter !== 'ALL') {
        const groups = String(p.family_group || '').split(',').map(function (s) { return s.trim(); });
        const matchesGroup = groups.indexOf(state.familyFilter) > -1 || String(p.uploaded_by || '') === state.familyFilter;
        if (!matchesGroup) return false;
      }
      if (state.selectedBucket !== 'ALL') {
        const val = String(p[state.groupAxis] || '').trim() || 'ไม่ระบุ';
        if (state.groupAxis === 'tags') {
          const tags = val.split(',').map(function (s) { return s.trim(); });
          if (tags.indexOf(state.selectedBucket) === -1) return false;
        } else if (val !== state.selectedBucket) {
          return false;
        }
      }
      return true;
    });

    out.sort(function (a, b) {
      const da = String(a.taken_at || a.created_at || '');
      const db = String(b.taken_at || b.created_at || '');
      return state.sortOrder === 'DESC' ? db.localeCompare(da) : da.localeCompare(db);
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
            '<p class="font-bold">รองรับภาพจาก iPhone (.HEIC) และ JPG/PNG/WebP</p>' +
            '<p class="text-xs bento-muted max-w-sm">ใส่คำบรรยายแยกทีละรูป เลือกกลุ่ม พ่อ แม่ ลูกชาย ลูกสาว และแชร์เข้า LINE / Email ได้ทันที</p>' +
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
      global.AppMain.setAmbientBackdrop(global.AppApi.getThumbUrl(lead.drive_file_id, 1200), lead.dominant_color, lead);
    }

    const newPhotos = lastSeenIso
      ? photos.filter(function (p) { return String(p.created_at || '') > lastSeenIso; }).slice(0, 4)
      : [];

    const familyChipsHtml =
      '<button type="button" data-fam="ALL" class="bento-chip text-xs ' +
        (state.familyFilter === 'ALL' ? 'bento-chip-active' : 'bento-chip-idle') +
      '">ทุกคน <span class="kpi-num ml-1 opacity-80">' + fmtNum(photos.length) + '</span></button>' +
      familyGroups.map(function (g) {
        return '<button type="button" data-fam="' + esc(g) + '" class="bento-chip text-xs ' +
          (state.familyFilter === g ? 'bento-chip-active' : 'bento-chip-idle') +
        '">' + esc(g) + '</button>';
      }).join('');

    const bucketChipsHtml =
      '<button type="button" data-bucket="ALL" class="bento-chip text-xs ' +
        (state.selectedBucket === 'ALL' ? 'bento-chip-accent' : 'bento-chip-idle') +
      '">ทั้งหมด <span class="kpi-num ml-1">' + fmtNum(familyFiltered.length) + '</span></button>' +
      buckets.slice(0, 12).map(function (b) {
        const label = state.groupAxis === 'biome_theme' ? (global.AppConfig.BIOME_LABELS[b.key] || b.key) : b.key;
        return '<button type="button" data-bucket="' + esc(b.key) + '" class="bento-chip text-xs ' +
          (state.selectedBucket === b.key ? 'bento-chip-accent' : 'bento-chip-idle') +
        '">' + esc(label) + ' <span class="kpi-num ml-1 opacity-80">' + fmtNum(b.count) + '</span></button>';
      }).join('');

    const heroTitle = state.selectedBucket !== 'ALL'
      ? (state.groupAxis === 'biome_theme' ? (global.AppConfig.BIOME_LABELS[state.selectedBucket] || state.selectedBucket) : state.selectedBucket)
      : (state.familyFilter !== 'ALL' ? 'อัลบั้ม: ' + state.familyFilter : (lead.province_or_city || lead.trip_name || 'ความทรงจำครอบครัว'));

    const heroCoords = (lead.latitude && lead.longitude ? lead.latitude + '°, ' + lead.longitude + '°' : (lead.country || 'FAMILY ARCHIVE'));

    const pageSize = global.AppConfig.PAGE_SIZE || 36;
    const totalPages = Math.max(1, Math.ceil(visible.length / pageSize));
    if (state.page > totalPages) state.page = totalPages;
    const pageSlice = visible.slice((state.page - 1) * pageSize, state.page * pageSize);

    root.innerHTML =
      // Bento Filter Module (Flat White Card)
      '<section class="bento-card light gap-3">' +
        '<div class="flex flex-wrap items-center justify-between gap-2">' +
          '<div class="flex flex-wrap items-center gap-2">' + familyChipsHtml + '</div>' +
          '<div class="flex items-center gap-2 flex-wrap">' +
            '<select id="bento-axis-select" aria-label="จัดกลุ่มตาม" class="bento-input !rounded-full text-xs font-semibold py-2 px-4">' +
              ['province_or_city', 'trip_name', 'place_name', 'country', 'biome_theme', 'tags'].map(function (ax) {
                return '<option value="' + ax + '"' + (state.groupAxis === ax ? ' selected' : '') + '>จัดกลุ่ม: ' + getAxisLabel(ax) + '</option>';
              }).join('') +
            '</select>' +
            '<button id="bento-sort-btn" type="button" class="bento-chip bento-chip-idle text-xs">' +
              (state.sortOrder === 'DESC' ? 'ถ่ายล่าสุดก่อน ↓' : 'เรียงตามเวลา ↑') +
            '</button>' +
          '</div>' +
        '</div>' +
        '<div class="flex flex-wrap items-center gap-2 pt-2">' + bucketChipsHtml + '</div>' +
      '</section>' +

      // Just Added Strip (when newer uploads exist)
      (newPhotos.length ? buildJustAddedStrip(newPhotos) : '') +

      // 4-Column High-Contrast Flat Bento Hero Showcase
      (visible.length ? buildHeroBento(heroTitle, heroCoords, lead, second, third, visible.length, totalKb) :
        '<div class="bento-card light text-center py-10 text-sm bento-muted">ไม่พบภาพในตัวกรองที่เลือก ลองเปลี่ยนสมาชิกหรือหมวดหมู่ด้านบน</div>') +

      // Full Gallery Bento Cards
      (pageSlice.length ? (
        '<section class="flex flex-col gap-4 pt-2">' +
          '<div class="flex items-center justify-between px-1">' +
            '<h2 class="text-lg font-bold">แกลเลอรีทั้งหมด <span class="kpi-num text-bento-coral ml-1">' + fmtNum(visible.length) + '</span> <span class="text-sm font-normal bento-muted">ภาพ</span></h2>' +
            (state.onlyNew ? '<button id="bento-clear-new" type="button" class="bento-chip bento-chip-accent text-xs">แสดงภาพทั้งหมด</button>' : '') +
          '</div>' +
          '<div class="bento-grid">' +
            pageSlice.map(function (p) { return buildPhotoCard(p, session, lastSeenIso); }).join('') +
          '</div>' +
          (totalPages > 1 ? buildPagination(state.page, totalPages) : '') +
        '</section>'
      ) : '');

    bindEvents(root, visible);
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
            '<div class="h-28 rounded-[14px] overflow-hidden bg-black/20"><img src="' + esc(global.AppApi.getThumbUrl(p.drive_file_id, 400)) + '" loading="lazy" alt="" class="w-full h-full object-cover" onerror="window.AppApi.handleImgFallback(this,\'' + esc(p.drive_file_id) + '\')"></div>' +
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
      // Tile 1: Carbon Dark Editorial Hero Widget (col-span-2)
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
          '<button type="button" data-open-slider="' + esc(lead.id) + '" class="touch-target inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-bento-coral hover:opacity-95 text-white text-sm font-bold">' +
            '<i data-lucide="gallery-horizontal-end" class="w-4 h-4"></i><span>เปิดสไลด์การ์ด</span>' +
          '</button>' +
          '<button type="button" data-go-upload="1" class="touch-target inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white/12 hover:bg-white/20 text-white text-sm font-semibold">' +
            '<i data-lucide="image-plus" class="w-4 h-4 text-bento-green"></i><span>อัปโหลดเพิ่ม</span>' +
          '</button>' +
          '<button type="button" id="btn-print-bento-a4" class="touch-target inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white text-sm font-semibold">' +
            '<i data-lucide="printer" class="w-4 h-4"></i><span>พิมพ์ A4</span>' +
          '</button>' +
        '</div>' +
      '</section>' +

      // Tile 2: Large Crisp White Feature Photo Widget (col-span-2)
      '<button type="button" data-open-slider="' + esc(lead.id) + '" class="bento-card light bento-span-2 !p-3 text-left gap-2.5 hover:-translate-y-0.5">' +
        '<div class="w-full h-64 rounded-[20px] overflow-hidden bento-soft-box">' +
          '<img src="' + esc(global.AppApi.getThumbUrl(lead.drive_file_id, 900)) + '" alt="" class="w-full h-full object-cover" onerror="window.AppApi.handleImgFallback(this,\'' + esc(lead.drive_file_id) + '\')">' +
        '</div>' +
        '<div class="flex items-center justify-between gap-2 px-2">' +
          '<span class="font-bold text-sm truncate">' + esc(lead.caption || lead.place_name || 'ภาพเด่นประจำกลุ่ม') + '</span>' +
          '<span class="px-3 py-1 rounded-full bento-soft-box text-xs font-semibold shrink-0">' + esc(lead.family_group || 'ครอบครัว') + '</span>' +
        '</div>' +
      '</button>' +

      // Tile 3: Second Photo Widget (col-span-1)
      (second ? (
        '<button type="button" data-open-slider="' + esc(second.id) + '" class="bento-card light !p-3 text-left gap-2 hover:-translate-y-0.5">' +
          '<div class="w-full h-44 rounded-[20px] overflow-hidden bento-soft-box">' +
            '<img src="' + esc(global.AppApi.getThumbUrl(second.drive_file_id, 600)) + '" loading="lazy" alt="" class="w-full h-full object-cover" onerror="window.AppApi.handleImgFallback(this,\'' + esc(second.drive_file_id) + '\')">' +
          '</div>' +
          '<span class="font-bold text-xs truncate px-2">' + esc(second.caption || second.province_or_city || 'ภาพล่าสุด') + '</span>' +
        '</button>'
      ) : (
        '<div class="bento-card light items-center justify-center text-center text-xs bento-muted">อัปโหลดภาพเพิ่มเพื่อแสดงในช่องนี้</div>'
      )) +

      // Tile 4: High-Contrast Carbon Dark Collection Stat Widget (col-span-1)
      '<div class="bento-card dark gap-3">' +
        '<div class="flex items-center justify-between">' +
          '<span class="text-[11px] font-bold tracking-wider uppercase text-slate-400">COLLECTION</span>' +
          '<span class="w-2.5 h-2.5 rounded-full bg-bento-green"></span>' +
        '</div>' +
        '<div>' +
          '<p class="kpi-num text-3xl font-bold text-white">' + fmtNum(count) + '</p>' +
          '<p class="text-xs text-slate-300 mt-0.5">ภาพในมุมมองนี้</p>' +
        '</div>' +
        '<div class="flex items-center justify-between pt-2 border-t border-white/10 text-xs">' +
          '<span class="text-slate-400">ความจุรวม</span>' +
          '<span class="kpi-num font-bold text-bento-green">' + fmtNum(totalKb / 1024, 2) + ' MB</span>' +
        '</div>' +
      '</div>' +

      // Tile 5: Wide Slider Invite Widget (col-span-2)
      '<button type="button" data-open-slider="' + esc((third || lead).id) + '" class="bento-card light bento-span-2 !p-3 !flex-row items-center gap-4 text-left hover:-translate-y-0.5">' +
        '<div class="w-32 sm:w-44 h-36 rounded-[20px] overflow-hidden bento-soft-box shrink-0">' +
          '<img src="' + esc(global.AppApi.getThumbUrl((third || lead).drive_file_id, 600)) + '" loading="lazy" alt="" class="w-full h-full object-cover" onerror="window.AppApi.handleImgFallback(this,\'' + esc((third || lead).drive_file_id) + '\')">' +
        '</div>' +
        '<div class="flex flex-col gap-1.5 pr-2 min-w-0">' +
          '<span class="text-xs font-bold text-bento-coral uppercase">CARD SLIDER &amp; TV MODE</span>' +
          '<span class="font-bold text-base">ชมภาพถ่ายแบบเต็มตา</span>' +
          '<span class="text-xs bento-muted">เลื่อนดูภาพพร้อมแผนที่ GPS เปลี่ยนตามสถานที่ และเปิดโหมด TV Cinema ขึ้นจอใหญ่ได้ทันที</span>' +
        '</div>' +
      '</button>' +
    '</div>';
  }

  function buildPhotoCard(photo, session, lastSeenIso) {
    const esc = global.AppApi.escapeHtml;
    const isNew = Boolean(lastSeenIso && String(photo.created_at || '') > lastSeenIso);
    const editable = canEditPhoto(photo, session);
    const fav = photo.is_favorite === true || String(photo.is_favorite).toLowerCase() === 'true';

    return '<article data-card-id="' + esc(photo.id) + '" data-card-color="' + esc(photo.dominant_color || '#6360E8') + '" class="photo-card bento-card light !p-3 gap-2.5 hover:-translate-y-0.5 ' + (isNew ? 'new-photo-shimmer' : '') + '">' +
      '<div class="relative w-full h-48 rounded-[18px] overflow-hidden bento-soft-box cursor-pointer" data-open-slider="' + esc(photo.id) + '">' +
        '<img src="' + esc(global.AppApi.getThumbUrl(photo.drive_file_id, 600)) + '" loading="lazy" alt="' + esc(photo.caption || '') + '" class="w-full h-full object-cover" onerror="window.AppApi.handleImgFallback(this,\'' + esc(photo.drive_file_id) + '\')">' +
        (isNew ? '<span class="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-bento-coral text-white text-[11px] font-bold">NEW</span>' : '') +
        '<span class="absolute bottom-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-bento-dark/80 text-white text-[11px] font-medium">' + esc(photo.province_or_city || photo.place_name || 'ทั่วไป') + '</span>' +
      '</div>' +
      '<div class="flex flex-col gap-1 px-1 flex-1">' +
        '<div class="flex items-center justify-between gap-1" data-cap-wrap="' + esc(photo.id) + '">' +
          '<p class="font-bold text-sm line-clamp-1">' + esc(photo.caption || photo.place_name || photo.province_or_city || photo.trip_name || 'ความทรงจำครอบครัว') + '</p>' +
          (editable ? '<button type="button" data-qcap-id="' + esc(photo.id) + '" aria-label="แก้คำบรรยายด่วน" class="shrink-0 bento-muted hover:text-bento-coral p-1" title="แก้คำบรรยายด่วน"><i data-lucide="edit-3" class="w-3.5 h-3.5"></i></button>' : '') +
        '</div>' +
        '<p class="text-xs bento-muted">' + esc(global.AppApi.formatDateDisplay(photo.taken_at)) + ' · ' + esc(photo.family_group || 'ครอบครัว') + '</p>' +
        '<p class="text-[11px] bento-muted">โดย ' + esc(photo.uploaded_by || '-') + ' <span class="kpi-num">(' + global.AppApi.formatNumber(photo.file_size_kb || 0, 0) + ' KB)</span></p>' +
      '</div>' +
      '<div class="flex items-center justify-between pt-2">' +
        '<button type="button" data-fav-id="' + esc(photo.id) + '" aria-label="รายการโปรด" class="touch-target px-3 rounded-full bento-soft-box text-xs font-semibold inline-flex items-center gap-1 ' + (fav ? 'text-bento-coral' : 'bento-muted hover:text-bento-coral') + '">' +
          '<i data-lucide="heart" class="w-4 h-4' + (fav ? ' fill-current' : '') + '"></i><span>' + (fav ? 'โปรด' : '') + '</span>' +
        '</button>' +
        '<div class="flex items-center gap-1">' +
          '<button type="button" data-share-id="' + esc(photo.id) + '" aria-label="แชร์ภาพ" class="touch-target px-2.5 rounded-full bento-soft-box text-xs font-semibold inline-flex items-center justify-center hover:text-bento-indigo" title="แชร์ LINE / Email / ดาวน์โหลด"><i data-lucide="share-2" class="w-3.5 h-3.5"></i></button>' +
          (editable ? (
            '<button type="button" data-edit-id="' + esc(photo.id) + '" aria-label="แก้ไขข้อมูลภาพ" class="touch-target px-3 rounded-full bento-soft-box text-xs font-semibold hover:text-bento-indigo inline-flex items-center gap-1" title="แก้ไขข้อมูล"><i data-lucide="pencil" class="w-3.5 h-3.5"></i><span>แก้</span></button>' +
            '<button type="button" data-del-id="' + esc(photo.id) + '" aria-label="ย้ายลงถังขยะ" class="touch-target px-2.5 rounded-full bento-soft-box text-xs font-semibold text-red-600 inline-flex items-center justify-center" title="ย้ายลงถังขยะ"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>'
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

  function bindEvents(root, visible) {
    bindEmptyEvents(root);
    root.querySelectorAll('[data-fam]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.familyFilter = btn.getAttribute('data-fam');
        state.selectedBucket = 'ALL';
        state.page = 1;
        global.AppMain.renderCurrentView();
      });
    });
    root.querySelectorAll('[data-bucket]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.selectedBucket = btn.getAttribute('data-bucket');
        state.page = 1;
        global.AppMain.renderCurrentView();
      });
    });
    const axisSel = root.querySelector('#bento-axis-select');
    if (axisSel) {
      axisSel.addEventListener('change', function () {
        state.groupAxis = axisSel.value;
        state.selectedBucket = 'ALL';
        state.page = 1;
        global.AppMain.renderCurrentView();
      });
    }
    const sortBtn = root.querySelector('#bento-sort-btn');
    if (sortBtn) {
      sortBtn.addEventListener('click', function () {
        state.sortOrder = state.sortOrder === 'DESC' ? 'ASC' : 'DESC';
        global.AppMain.renderCurrentView();
      });
    }
    const clearNew = root.querySelector('#bento-clear-new');
    if (clearNew) {
      clearNew.addEventListener('click', function () {
        state.onlyNew = false;
        global.AppMain.renderCurrentView();
      });
    }
    const printBtn = root.querySelector('#btn-print-bento-a4');
    if (printBtn) {
      printBtn.addEventListener('click', function () { global.AppMain.printPhotosA4(visible.slice(0, 12)); });
    }
    root.querySelectorAll('[data-open-slider]').forEach(function (el) {
      el.addEventListener('click', function () {
        global.AppSlider.openWithPhoto(el.getAttribute('data-open-slider'), visible);
      });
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
        const doSave = async function () {
          saveBtn.disabled = true;
          await global.AppMain.quickUpdateCaption(id, inp.value);
        };
        saveBtn.addEventListener('click', doSave);
        cancelBtn.addEventListener('click', function () { global.AppMain.renderCurrentView(); });
        inp.addEventListener('keydown', function (e) {
          if (e.key === 'Enter') doSave();
          if (e.key === 'Escape') global.AppMain.renderCurrentView();
        });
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
        if (p >= 1) {
          state.page = p;
          global.AppMain.renderCurrentView();
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      });
    });
    root.querySelectorAll('.photo-card').forEach(function (card) {
      card.addEventListener('mouseenter', function () {
        const cardId = card.getAttribute('data-card-id');
        const hovered = visible.find(function (p) { return p.id === cardId; });
        if (hovered && global.AppBgEngine) {
          global.AppBgEngine.previewPhotoHover(hovered);
        }
      });
    });
  }

  function refreshIcons() {
    if (global.lucide && typeof global.lucide.createIcons === 'function') {
      global.lucide.createIcons();
    }
  }

  function showOnlyNewPhotos() {
    state.onlyNew = true;
    state.familyFilter = 'ALL';
    state.selectedBucket = 'ALL';
    state.page = 1;
    global.AppMain.switchView('bento');
  }

  global.AppBento = {
    render: render,
    showOnlyNewPhotos: showOnlyNewPhotos
  };
})(window);
