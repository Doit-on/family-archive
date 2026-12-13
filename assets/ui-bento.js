/**
 * Family Archive — Landing & Bento Display View (ui-bento.js)
 * Terre Archive Editorial Split Hero + Asymmetric Bento Grid + 7-Axis Grouping
 */
(function (global) {
  'use strict';

  const state = {
    familyFilter: 'ALL',
    groupAxis: 'province_or_city', // province_or_city | trip_name | place_name | country | biome_theme | tags
    selectedBucket: 'ALL',
    sortOrder: 'DESC', // taken_at DESC | ASC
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
      parts.forEach(function (k) {
        counts[k] = (counts[k] || 0) + 1;
      });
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
        '<div class="rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant p-8 md:p-12 text-center flex flex-col items-center gap-4">' +
          '<div class="w-16 h-16 rounded-full bg-light-surface-container-low border border-light-outline-variant flex items-center justify-center text-light-primary">' +
            '<i data-lucide="camera" class="w-8 h-8"></i>' +
          '</div>' +
          '<h2 class="text-fluid-h1 font-bold">ยังไม่มีภาพใน Family Archive</h2>' +
          '<p class="text-sm text-light-on-surface-variant max-w-md">เริ่มต้นเก็บความทรงจำแรกของครอบครัวได้เลย ระบบจะย่อภาพ อ่านพิกัดสถานที่จาก EXIF และจัดเก็บใน Google Drive อย่างเป็นระเบียบอัตโนมัติ</p>' +
          '<button type="button" data-go-upload="1" class="touch-target inline-flex items-center gap-2 px-6 py-3 rounded-full bg-light-primary hover:bg-light-primary-container text-white font-semibold">' +
            '<i data-lucide="cloud-upload" class="w-4 h-4"></i><span>อัปโหลดภาพแรกของครอบครัว</span>' +
          '</button>' +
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

    // New uploads spotlight (Polaroid stack)
    const newPhotos = lastSeenIso
      ? photos.filter(function (p) { return String(p.created_at || '') > lastSeenIso; }).slice(0, 4)
      : [];

    const familyChipsHtml =
      '<button type="button" data-fam="ALL" class="touch-target px-4 py-1.5 rounded-full text-sm font-semibold border transition-colors ' +
        (state.familyFilter === 'ALL' ? 'bg-light-primary text-white border-light-primary' : 'bg-light-surface-container-lowest border-light-outline-variant hover:bg-light-surface-container-low') +
      '">ทุกคน (' + fmtNum(photos.length) + ')</button>' +
      familyGroups.map(function (g) {
        const active = state.familyFilter === g;
        return '<button type="button" data-fam="' + esc(g) + '" class="touch-target px-4 py-1.5 rounded-full text-sm font-semibold border transition-colors ' +
          (active ? 'bg-light-primary text-white border-light-primary' : 'bg-light-surface-container-lowest border-light-outline-variant hover:bg-light-surface-container-low') +
        '">' + esc(g) + '</button>';
      }).join('');

    const bucketChipsHtml =
      '<button type="button" data-bucket="ALL" class="touch-target px-3.5 py-1.5 rounded-full text-xs font-semibold border ' +
        (state.selectedBucket === 'ALL' ? 'bg-light-secondary text-white border-light-secondary' : 'bg-light-surface-container-lowest border-light-outline-variant hover:bg-light-surface-container-low') +
      '">ทั้งหมด (' + fmtNum(familyFiltered.length) + ')</button>' +
      buckets.slice(0, 12).map(function (b) {
        const active = state.selectedBucket === b.key;
        const label = state.groupAxis === 'biome_theme' ? (global.AppConfig.BIOME_LABELS[b.key] || b.key) : b.key;
        return '<button type="button" data-bucket="' + esc(b.key) + '" class="touch-target px-3.5 py-1.5 rounded-full text-xs font-semibold border ' +
          (active ? 'bg-light-secondary text-white border-light-secondary' : 'bg-light-surface-container-lowest border-light-outline-variant hover:bg-light-surface-container-low') +
        '">' + esc(label) + ' · ' + fmtNum(b.count) + '</button>';
      }).join('');

    const heroTitle = state.selectedBucket !== 'ALL'
      ? (state.groupAxis === 'biome_theme' ? (global.AppConfig.BIOME_LABELS[state.selectedBucket] || state.selectedBucket) : state.selectedBucket)
      : (state.familyFilter !== 'ALL' ? 'อัลบั้ม: ' + state.familyFilter : (lead.province_or_city || lead.trip_name || 'ความทรงจำครอบครัว'));

    const heroMeta = (lead.latitude && lead.longitude ? lead.latitude + '°, ' + lead.longitude + '° · ' : '') +
      fmtNum(visible.length) + ' ภาพ · ' + fmtNum(totalKb / 1024, 2) + ' MB';

    // Pagination for gallery grid (>36 items)
    const pageSize = global.AppConfig.PAGE_SIZE || 36;
    const totalPages = Math.max(1, Math.ceil(visible.length / pageSize));
    if (state.page > totalPages) state.page = totalPages;
    const pageSlice = visible.slice((state.page - 1) * pageSize, state.page * pageSize);

    root.innerHTML =
      // Filter Bar (Family Group + 6-Axis Switcher)
      '<section class="rounded-2xl bg-light-surface-container-lowest/90 border border-light-outline-variant p-4 flex flex-col gap-3">' +
        '<div class="flex flex-wrap items-center justify-between gap-2">' +
          '<div class="flex flex-wrap items-center gap-2"><span class="text-xs font-semibold text-light-on-surface-variant">สมาชิก:</span>' + familyChipsHtml + '</div>' +
          '<div class="flex items-center gap-2">' +
            '<select id="bento-axis-select" aria-label="จัดกลุ่มตาม" class="rounded-full border-light-outline-variant bg-light-surface text-xs font-semibold py-2 px-3">' +
              ['province_or_city', 'trip_name', 'place_name', 'country', 'biome_theme', 'tags'].map(function (ax) {
                return '<option value="' + ax + '"' + (state.groupAxis === ax ? ' selected' : '') + '>จัดกลุ่ม: ' + getAxisLabel(ax) + '</option>';
              }).join('') +
            '</select>' +
            '<button id="bento-sort-btn" type="button" class="touch-target px-3 py-1.5 rounded-full border border-light-outline-variant bg-light-surface text-xs font-semibold">' +
              (state.sortOrder === 'DESC' ? 'ถ่ายล่าสุดก่อน ↓' : 'เรียงตามเวลา ↑') +
            '</button>' +
          '</div>' +
        '</div>' +
        '<div class="flex flex-wrap items-center gap-2 pt-1 border-t border-light-outline-variant/50">' + bucketChipsHtml + '</div>' +
      '</section>' +

      // Spotlight Polaroid Strip if new uploads exist
      (newPhotos.length ? buildPolaroidStrip(newPhotos) : '') +

      // Terre Archive Split Editorial Hero + Asymmetric Bento Grid
      (visible.length ? buildHeroBento(heroTitle, heroMeta, lead, second, third, visible.length, totalKb) :
        '<div class="rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant p-8 text-center text-sm text-light-on-surface-variant">ไม่พบภาพในตัวกรองที่เลือก ลองเปลี่ยนกลุ่มสมาชิกหรือตัวกรองด้านบน</div>') +

      // Full Gallery Grid with RBAC Edit/Delete Buttons
      (pageSlice.length ? (
        '<section class="flex flex-col gap-3">' +
          '<div class="flex items-center justify-between">' +
            '<h2 class="text-lg font-bold">ภาพทั้งหมดในมุมมองนี้ (' + fmtNum(visible.length) + ' ภาพ)</h2>' +
            (state.onlyNew ? '<button id="bento-clear-new" type="button" class="text-xs font-semibold text-light-primary underline">แสดงภาพทั้งหมด</button>' : '') +
          '</div>' +
          '<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">' +
            pageSlice.map(function (p) { return buildPhotoCard(p, session, lastSeenIso); }).join('') +
          '</div>' +
          (totalPages > 1 ? buildPagination(state.page, totalPages) : '') +
        '</section>'
      ) : '');

    bindEvents(root, visible);
    refreshIcons();
  }

  function buildPolaroidStrip(newPhotos) {
    const esc = global.AppApi.escapeHtml;
    return '<section class="rounded-2xl bg-light-surface-container-low/90 border border-light-primary/30 p-4 flex flex-col gap-3">' +
      '<div class="flex items-center justify-between">' +
        '<span class="text-sm font-bold text-light-primary flex items-center gap-1.5"><i data-lucide="sparkles" class="w-4 h-4"></i> เพิ่งอัปโหลดล่าสุด (Just Added)</span>' +
        '<span class="text-xs text-light-on-surface-variant">+' + newPhotos.length + ' ภาพใหม่</span>' +
      '</div>' +
      '<div class="grid grid-cols-2 sm:grid-cols-4 gap-3">' +
        newPhotos.map(function (p, i) {
          const rot = i % 2 === 0 ? '-rotate-1' : 'rotate-1';
          return '<button type="button" data-open-slider="' + esc(p.id) + '" class="polaroid-card ' + rot + ' text-left bg-white p-2 rounded-lg border border-light-outline-variant shadow-sm">' +
            '<div class="h-28 rounded overflow-hidden bg-light-surface-container-low"><img src="' + esc(global.AppApi.getThumbUrl(p.drive_file_id, 400)) + '" loading="lazy" alt="" class="w-full h-full object-cover" onerror="window.AppApi.handleImgFallback(this,\'' + esc(p.drive_file_id) + '\')"></div>' +
            '<p class="text-xs font-semibold truncate mt-1.5">' + esc(p.caption || p.province_or_city || 'ภาพใหม่') + '</p>' +
            '<p class="text-[11px] text-light-on-surface-variant truncate">' + esc(p.uploaded_by || '') + ' · ' + esc(global.AppApi.formatDateDisplay(p.taken_at)) + '</p>' +
          '</button>';
        }).join('') +
      '</div>' +
    '</section>';
  }

  function buildHeroBento(heroTitle, heroMeta, lead, second, third, count, totalKb) {
    const esc = global.AppApi.escapeHtml;
    const fmtNum = global.AppApi.formatNumber;
    return '<div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">' +
      '<section class="lg:col-span-5 flex flex-col gap-5">' +
        '<div class="flex flex-col gap-2">' +
          '<span class="text-xs font-semibold text-light-primary tracking-wide uppercase">' + esc(heroMeta) + '</span>' +
          '<h1 class="text-fluid-display font-bold text-light-on-surface">' + esc(heroTitle) + '</h1>' +
          '<p class="text-sm md:text-base text-light-on-surface-variant">' + esc(lead.caption || 'บันทึกความทรงจำการเดินทางและช่วงเวลาสำคัญของครอบครัวในโทนสีอบอุ่น') + '</p>' +
        '</div>' +
        '<div class="flex flex-wrap items-center gap-3">' +
          '<button type="button" data-open-slider="' + esc(lead.id) + '" class="touch-target inline-flex items-center gap-2 px-6 py-3 rounded-full bg-light-primary hover:bg-light-primary-container text-white text-sm font-semibold">' +
            '<i data-lucide="gallery-horizontal-end" class="w-4 h-4"></i><span>เปิดดูแบบสไลด์การ์ด</span>' +
          '</button>' +
          '<button type="button" data-go-upload="1" class="touch-target inline-flex items-center gap-2 px-5 py-3 rounded-full bg-light-surface-container-lowest border border-light-outline-variant hover:bg-light-surface-container-low text-sm font-semibold">' +
            '<i data-lucide="image-plus" class="w-4 h-4 text-light-primary"></i><span>อัปโหลดภาพเพิ่ม</span>' +
          '</button>' +
          '<button type="button" id="btn-print-bento-a4" class="touch-target inline-flex items-center gap-2 px-4 py-3 rounded-full bg-light-surface-container-lowest border border-light-outline-variant hover:bg-light-surface-container-low text-sm font-semibold">' +
            '<i data-lucide="printer" class="w-4 h-4 text-light-primary"></i><span>พิมพ์ A4</span>' +
          '</button>' +
        '</div>' +
      '</section>' +

      '<section aria-label="Bento Photo Display" class="lg:col-span-7 grid grid-cols-1 md:grid-cols-6 gap-4 items-stretch">' +
        // Large Feature Bento Tile
        '<button type="button" data-open-slider="' + esc(lead.id) + '" class="md:col-span-4 text-left bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-2.5 flex flex-col gap-2 hover:-translate-y-0.5 transition-transform">' +
          '<div class="w-full h-60 rounded-lg overflow-hidden bg-light-surface-container-low">' +
            '<img src="' + esc(global.AppApi.getThumbUrl(lead.drive_file_id, 900)) + '" alt="" class="w-full h-full object-cover" onerror="window.AppApi.handleImgFallback(this,\'' + esc(lead.drive_file_id) + '\')">' +
          '</div>' +
          '<div class="flex items-baseline justify-between gap-2 px-1">' +
            '<span class="font-semibold text-sm truncate">' + esc(lead.caption || lead.place_name || 'ภาพเด่น') + '</span>' +
            '<span class="text-xs text-light-on-surface-variant shrink-0">' + esc(lead.family_group || '') + '</span>' +
          '</div>' +
        '</button>' +

        // Tall Portrait Tile
        (second ? (
          '<button type="button" data-open-slider="' + esc(second.id) + '" class="md:col-span-2 text-left bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-2.5 flex flex-col gap-2 hover:-translate-y-0.5 transition-transform">' +
            '<div class="w-full h-60 rounded-lg overflow-hidden bg-light-surface-container-low">' +
              '<img src="' + esc(global.AppApi.getThumbUrl(second.drive_file_id, 600)) + '" loading="lazy" alt="" class="w-full h-full object-cover" onerror="window.AppApi.handleImgFallback(this,\'' + esc(second.drive_file_id) + '\')">' +
            '</div>' +
            '<span class="font-semibold text-sm truncate px-1">' + esc(second.caption || second.province_or_city || 'ภาพที่ 2') + '</span>' +
          '</button>'
        ) : (
          '<div class="md:col-span-2 bg-light-surface-container-low border border-dashed border-light-outline-variant rounded-xl p-4 flex flex-col items-center justify-center text-center text-xs text-light-on-surface-variant">อัปโหลดภาพเพิ่มเพื่อเติมเต็ม Bento Grid</div>'
        )) +

        // Warm Editorial Stat Tile
        '<div class="md:col-span-2 bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-4 flex flex-col justify-between gap-3">' +
          '<span class="text-xs font-semibold text-light-on-surface-variant uppercase tracking-wide">BENTO COLLECTION</span>' +
          '<div>' +
            '<p class="text-3xl font-bold text-light-primary">' + fmtNum(count) + ' ภาพ</p>' +
            '<p class="text-xs text-light-on-surface-variant mt-1">ขนาดรวม ' + fmtNum(totalKb / 1024, 2) + ' MB</p>' +
          '</div>' +
        '</div>' +

        // Secondary Wide Tile
        '<button type="button" data-open-slider="' + esc((third || lead).id) + '" class="md:col-span-4 text-left bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-2.5 flex flex-col sm:flex-row items-center gap-3 hover:-translate-y-0.5 transition-transform">' +
          '<div class="w-full sm:w-40 h-28 rounded-lg overflow-hidden bg-light-surface-container-low shrink-0">' +
            '<img src="' + esc(global.AppApi.getThumbUrl((third || lead).drive_file_id, 600)) + '" loading="lazy" alt="" class="w-full h-full object-cover" onerror="window.AppApi.handleImgFallback(this,\'' + esc((third || lead).drive_file_id) + '\')">' +
          '</div>' +
          '<div class="flex flex-col gap-1 px-1">' +
            '<span class="text-xs font-semibold text-light-primary">โหมดการ์ดสไลด์</span>' +
            '<span class="font-semibold text-sm">เลื่อนชมภาพถ่ายแบบเต็มตา</span>' +
            '<span class="text-xs text-light-on-surface-variant">พร้อมพื้นหลังไดนามิกและโหมด TV Cinema</span>' +
          '</div>' +
        '</button>' +
      '</section>' +
    '</div>';
  }

  function buildPhotoCard(photo, session, lastSeenIso) {
    const esc = global.AppApi.escapeHtml;
    const isNew = Boolean(lastSeenIso && String(photo.created_at || '') > lastSeenIso);
    const editable = canEditPhoto(photo, session);
    const fav = photo.is_favorite === true || String(photo.is_favorite).toLowerCase() === 'true';

    return '<article data-card-id="' + esc(photo.id) + '" data-card-color="' + esc(photo.dominant_color || '#924700') + '" class="photo-card bg-light-surface-container-lowest/95 border border-light-outline-variant rounded-xl p-2.5 flex flex-col gap-2 transition-transform hover:-translate-y-0.5 ' + (isNew ? 'new-photo-shimmer' : '') + '">' +
      '<div class="relative w-full h-48 rounded-lg overflow-hidden bg-light-surface-container-low cursor-pointer" data-open-slider="' + esc(photo.id) + '">' +
        '<img src="' + esc(global.AppApi.getThumbUrl(photo.drive_file_id, 600)) + '" loading="lazy" alt="' + esc(photo.caption || '') + '" class="w-full h-full object-cover" onerror="window.AppApi.handleImgFallback(this,\'' + esc(photo.drive_file_id) + '\')">' +
        (isNew ? '<span class="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-light-primary text-white text-[11px] font-bold">NEW</span>' : '') +
        '<span class="absolute bottom-2 left-2 px-2 py-0.5 rounded-full bg-black/55 text-white text-[11px]">' + esc(photo.province_or_city || photo.place_name || 'ทั่วไป') + '</span>' +
      '</div>' +
      '<div class="flex flex-col gap-1 px-1 flex-1">' +
        '<div class="flex items-center justify-between gap-1" data-cap-wrap="' + esc(photo.id) + '">' +
          '<p class="font-semibold text-sm line-clamp-1">' + esc(photo.caption || photo.place_name || photo.province_or_city || photo.trip_name || 'ความทรงจำครอบครัว') + '</p>' +
          (editable ? '<button type="button" data-qcap-id="' + esc(photo.id) + '" class="shrink-0 text-light-on-surface-variant hover:text-light-primary p-1" title="แก้คำบรรยายด่วน"><i data-lucide="edit-3" class="w-3.5 h-3.5"></i></button>' : '') +
        '</div>' +
        '<p class="text-xs text-light-on-surface-variant">' + esc(global.AppApi.formatDateDisplay(photo.taken_at)) + ' · ' + esc(photo.family_group || 'ครอบครัว') + '</p>' +
        '<p class="text-[11px] text-light-on-surface-variant">โดย ' + esc(photo.uploaded_by || '-') + ' (' + global.AppApi.formatNumber(photo.file_size_kb || 0, 0) + ' KB)</p>' +
      '</div>' +
      '<div class="flex items-center justify-between pt-1.5 border-t border-light-outline-variant/50">' +
        '<button type="button" data-fav-id="' + esc(photo.id) + '" class="touch-target px-2.5 rounded-full text-xs font-semibold inline-flex items-center gap-1 ' + (fav ? 'text-red-600' : 'text-light-on-surface-variant hover:text-light-primary') + '">' +
          '<i data-lucide="heart" class="w-4 h-4' + (fav ? ' fill-red-500' : '') + '"></i><span>' + (fav ? 'โปรด' : '') + '</span>' +
        '</button>' +
        '<div class="flex items-center gap-1">' +
          '<button type="button" data-share-id="' + esc(photo.id) + '" class="touch-target px-2.5 rounded-full text-xs font-semibold text-light-on-surface-variant hover:text-light-primary hover:bg-light-surface-container-low inline-flex items-center gap-1" title="แชร์ LINE / Email / ดาวน์โหลด"><i data-lucide="share-2" class="w-3.5 h-3.5"></i></button>' +
          (editable ? (
            '<button type="button" data-edit-id="' + esc(photo.id) + '" class="touch-target px-2.5 rounded-full text-xs font-semibold text-light-primary hover:bg-light-surface-container-low inline-flex items-center gap-1" title="แก้ไขข้อมูล"><i data-lucide="pencil" class="w-3.5 h-3.5"></i><span>แก้</span></button>' +
            '<button type="button" data-del-id="' + esc(photo.id) + '" class="touch-target px-2.5 rounded-full text-xs font-semibold text-light-error hover:bg-red-50 inline-flex items-center gap-1" title="ย้ายลงถังขยะ"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>'
          ) : '') +
        '</div>' +
      '</div>' +
    '</article>';
  }

  function buildPagination(page, totalPages) {
    return '<div class="flex items-center justify-center gap-3 pt-2">' +
      '<button type="button" data-page="' + (page - 1) + '"' + (page <= 1 ? ' disabled' : '') + ' class="touch-target px-4 py-2 rounded-full border border-light-outline-variant bg-white text-sm font-semibold disabled:opacity-40">ก่อนหน้า</button>' +
      '<span class="text-sm font-semibold">หน้า ' + page + ' / ' + totalPages + '</span>' +
      '<button type="button" data-page="' + (page + 1) + '"' + (page >= totalPages ? ' disabled' : '') + ' class="touch-target px-4 py-2 rounded-full border border-light-outline-variant bg-white text-sm font-semibold disabled:opacity-40">ถัดไป</button>' +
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
          '<input type="text" data-qcap-inp="' + esc(id) + '" value="' + esc(target.caption || '') + '" placeholder="พิมพ์คำบรรยายภาพ..." class="flex-1 min-w-0 rounded-lg border-light-primary bg-light-surface text-xs px-2 py-1">' +
          '<button type="button" data-qcap-save="' + esc(id) + '" class="px-2 py-1 rounded-lg bg-light-primary text-white text-xs font-semibold shrink-0">บันทึก</button>' +
          '<button type="button" data-qcap-cancel="1" class="px-1.5 py-1 rounded-lg border border-light-outline-variant text-xs shrink-0">✕</button>';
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
        } else {
          const color = card.getAttribute('data-card-color');
          if (color) global.AppMain.setAmbientTintOnly(color);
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
