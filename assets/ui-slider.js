/**
 * Family Archive — Fast Zero-Freeze Card Slider & TV Cinema Mode (ui-slider.js)
 * Fixes: exact photo targeting via activePhotoId, progressive loading + spinner,
 * debounced backdrop updates, safe Drive image fallback, and fullscreen Lightbox.
 */
(function (global) {
  'use strict';

  let slides = [];
  let activePhotoId = '';
  let pinnedIds = null;
  let currentIdx = 0;
  let filterGroup = 'ALL';
  let tvCinemaActive = false;
  let slideshowTimer = null;
  let bgDebounceTimer = null;
  let touchStartX = 0;

  function sortByTakenDesc(list) {
    const parseMs = global.AppApi.parseTimestampMs;
    return list.slice().sort(function (a, b) {
      const ta = parseMs(a.taken_at) || parseMs(a.created_at);
      const tb = parseMs(b.taken_at) || parseMs(b.created_at);
      if (tb !== ta) return tb - ta;
      const ca = parseMs(a.created_at);
      const cb = parseMs(b.created_at);
      if (cb !== ca) return cb - ca;
      return String(b.id || '').localeCompare(String(a.id || ''));
    });
  }

  function openWithPhoto(photoId, customList) {
    activePhotoId = String(photoId || '');
    pinnedIds = (customList && customList.length)
      ? customList.map(function (p) { return p.id; })
      : null;
    filterGroup = 'ALL';
    global.AppMain.switchView('slider');
  }

  function resolveSlides(allPhotos) {
    const byId = {};
    (allPhotos || []).forEach(function (p) { byId[p.id] = p; });

    let pool;
    if (pinnedIds && pinnedIds.length && filterGroup === 'ALL') {
      pool = pinnedIds.map(function (id) { return byId[id]; }).filter(Boolean);
      if (!pool.length) {
        pinnedIds = null;
        pool = sortByTakenDesc(allPhotos || []);
      }
    } else {
      const sorted = sortByTakenDesc(allPhotos || []);
      pool = filterGroup === 'ALL' ? sorted : sorted.filter(function (p) {
        const g = String(p.family_group || '').split(',').map(function (s) { return s.trim(); });
        return g.indexOf(filterGroup) > -1 || String(p.uploaded_by || '') === filterGroup;
      });
    }
    return pool;
  }

  function preloadNeighbor(photo) {
    if (!photo || !photo.drive_file_id) return;
    const pre = new Image();
    pre.referrerPolicy = 'no-referrer';
    pre.src = global.AppApi.getThumbUrl(photo.drive_file_id, 1200);
  }

  function scheduleBackdrop(slide) {
    if (bgDebounceTimer) clearTimeout(bgDebounceTimer);
    bgDebounceTimer = setTimeout(function () {
      if (slide && slide.drive_file_id) {
        global.AppMain.setAmbientBackdrop(global.AppApi.getThumbUrl(slide.drive_file_id, 1000), slide.dominant_color, slide);
      }
    }, 220);
  }

  function render(allPhotos, session) {
    const root = document.getElementById('view-slider');
    if (!root) return;
    const esc = global.AppApi.escapeHtml;

    slides = resolveSlides(allPhotos);
    if (!slides.length) {
      root.innerHTML =
        '<div class="bento-card light py-12 text-center items-center gap-3">' +
          '<p class="font-bold">ยังไม่มีภาพสำหรับโหมดสไลด์การ์ด</p>' +
          '<button id="slider-go-upload" type="button" class="touch-target px-6 py-2.5 rounded-full bg-bento-coral text-white text-sm font-bold">ไปหน้าอัปโหลด</button>' +
        '</div>';
      const btn = document.getElementById('slider-go-upload');
      if (btn) btn.addEventListener('click', function () { global.AppMain.switchView('upload'); });
      return;
    }

    if (activePhotoId) {
      const foundIdx = slides.findIndex(function (p) { return p.id === activePhotoId; });
      if (foundIdx > -1) currentIdx = foundIdx;
    }
    if (currentIdx >= slides.length) currentIdx = 0;
    if (currentIdx < 0) currentIdx = slides.length - 1;

    const slide = slides[currentIdx];
    activePhotoId = slide.id;
    const prevSlide = slides[(currentIdx - 1 + slides.length) % slides.length];
    const nextSlide = slides[(currentIdx + 1) % slides.length];
    const editable = session && (session.role === 'ADMIN' || String(slide.uploaded_by || '') === String(session.actor || ''));
    const fav = slide.is_favorite === true || String(slide.is_favorite).toLowerCase() === 'true';

    scheduleBackdrop(slide);
    if (slides.length > 1) preloadNeighbor(nextSlide);

    const familyGroups = global.AppMain.getFamilyGroups();
    const filterHtml =
      '<button type="button" data-sl-fam="ALL" class="bento-chip text-xs ' +
        (filterGroup === 'ALL' ? 'bento-chip-active' : 'bento-surface-pill') +
      '">' + (pinnedIds ? 'ชุดที่เลือก (' + slides.length + ')' : 'ทุกกลุ่ม') + '</button>' +
      (pinnedIds ? '<button type="button" id="sl-btn-unpin" class="bento-chip bento-surface-pill text-xs">ดูทั้งหมด</button>' : '') +
      familyGroups.map(function (g) {
        return '<button type="button" data-sl-fam="' + esc(g) + '" class="bento-chip text-xs ' +
          (filterGroup === g ? 'bento-chip-active' : 'bento-surface-pill') +
        '">' + esc(g) + '</button>';
      }).join('');

    const counter = String(currentIdx + 1).padStart(2, '0') + ' / ' + String(slides.length).padStart(2, '0');
    root.className = tvCinemaActive
      ? 'tv-cinema-mode flex flex-col justify-between gap-4'
      : 'flex flex-col gap-4';

    // Keep strip lightweight (9 thumbs around current) to prevent browser stall
    const startT = Math.max(0, Math.min(currentIdx - 4, slides.length - 9));
    const stripSlice = slides.slice(startT, startT + 9);

    root.innerHTML =
      '<div class="flex flex-wrap items-center justify-between gap-3">' +
        '<div class="flex flex-wrap items-center gap-2">' + (tvCinemaActive ? '<span class="text-sm font-bold text-white">TV Cinema Slideshow</span>' : filterHtml) + '</div>' +
        '<div class="flex items-center gap-2">' +
          '<span class="kpi-num px-4 py-2 rounded-full bg-bento-dark text-white text-xs font-bold">' + counter + '</span>' +
          '<button id="btn-tv-cinema" type="button" class="touch-target inline-flex items-center gap-1.5 px-4 py-2 rounded-full bento-surface-pill text-xs font-bold">' +
            '<i data-lucide="' + (tvCinemaActive ? 'minimize-2' : 'tv') + '" class="w-4 h-4 text-bento-coral"></i><span>' + (tvCinemaActive ? 'ออกจาก TV Mode' : 'TV Cinema') + '</span>' +
          '</button>' +
          (tvCinemaActive ? '<button id="btn-autoplay-toggle" type="button" class="touch-target px-4 py-2 rounded-full bg-bento-coral text-white text-xs font-bold">' + (slideshowTimer ? 'หยุดเล่นอัตโนมัติ' : 'เล่นสไลด์อัตโนมัติ') + '</button>' : '') +
        '</div>' +
      '</div>' +

      '<section id="slider-swipe-zone" class="flex items-center justify-center gap-3 md:gap-5">' +
        '<button id="btn-slide-prev" type="button" aria-label="ภาพก่อนหน้า" class="touch-target w-12 h-12 rounded-full bg-bento-dark text-white hover:bg-bento-coral transition-colors flex items-center justify-center shrink-0">' +
          '<i data-lucide="arrow-left" class="w-5 h-5"></i>' +
        '</button>' +

        (slides.length > 1 && !tvCinemaActive ? (
          '<button type="button" data-sl-step="-1" class="hidden xl:flex w-44 bento-card light !p-2.5 gap-1.5 scale-95 opacity-75 hover:opacity-100 shrink-0 text-left">' +
            '<div class="w-full h-52 rounded-[18px] overflow-hidden bento-soft-box"><img src="' + esc(global.AppApi.getThumbUrl(prevSlide.drive_file_id, 400)) + '" referrerpolicy="no-referrer" loading="lazy" decoding="async" alt="" class="w-full h-full object-cover" onerror="window.AppApi.handleImgFallback(this,\'' + esc(prevSlide.drive_file_id) + '\',400)"></div>' +
            '<span class="text-xs font-semibold truncate px-1">' + esc(prevSlide.caption || prevSlide.province_or_city || '-') + '</span>' +
          '</button>'
        ) : '') +

        '<article class="w-full ' + (tvCinemaActive ? 'max-w-5xl bento-card dark' : 'max-w-2xl bento-card light') + ' gap-3">' +
          '<header class="flex flex-wrap items-center justify-between gap-2">' +
            '<div id="sl-caption-wrap" class="flex items-center gap-2 min-w-0 flex-1">' +
              '<h2 class="text-xl font-bold truncate">' + esc(slide.caption || slide.place_name || slide.province_or_city || slide.trip_name || 'ความทรงจำครอบครัว') + '</h2>' +
              (editable ? '<button id="sl-btn-qcap" type="button" aria-label="แก้คำบรรยายด่วน" class="touch-target px-2 rounded-full bento-soft-box inline-flex items-center justify-center hover:text-bento-coral" title="แก้คำบรรยายด่วน"><i data-lucide="edit-3" class="w-4 h-4"></i></button>' : '') +
            '</div>' +
            '<span class="px-3 py-1 rounded-full bg-bento-dark text-white text-xs font-bold uppercase shrink-0">' + esc((slide.province_or_city || slide.place_name || 'ทั่วไป') + (slide.country ? ' · ' + slide.country : '')) + '</span>' +
          '</header>' +

          '<div class="relative w-full ' + (tvCinemaActive ? 'h-[62vh]' : 'h-72 md:h-96') + ' rounded-[20px] overflow-hidden bg-black/10 flex items-center justify-center">' +
            '<div id="sl-img-loader" class="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/5 text-xs font-semibold bento-muted pointer-events-none">' +
              '<span class="w-7 h-7 rounded-full border-2 border-slate-400 border-t-bento-coral animate-spin"></span>' +
              '<span>กำลังโหลดภาพ...</span>' +
            '</div>' +
            '<img id="sl-active-img" src="' + esc(global.AppApi.getThumbUrl(slide.drive_file_id, 1200)) + '" referrerpolicy="no-referrer" decoding="async" alt="' + esc(slide.caption || '') + '" class="w-full h-full object-contain cursor-zoom-in opacity-0 transition-opacity duration-200">' +
            '<button id="sl-btn-zoom" type="button" aria-label="ขยายภาพเต็มจอ" title="ขยายภาพเต็มจอ" class="touch-target absolute bottom-3 right-3 px-3 py-1.5 rounded-full bg-bento-dark/80 text-white text-xs font-bold inline-flex items-center gap-1 hover:bg-bento-coral">' +
              '<i data-lucide="maximize-2" class="w-3.5 h-3.5"></i><span>ขยาย</span>' +
            '</button>' +
          '</div>' +

          '<footer class="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">' +
            '<div class="flex flex-col gap-0.5">' +
              '<span>กลุ่ม: <strong>' + esc(slide.family_group || 'ครอบครัว') + '</strong> · โดย ' + esc(slide.uploaded_by || '-') + '</span>' +
              '<span class="opacity-75">ถ่ายเมื่อ: <span class="kpi-num">' + esc(global.AppApi.formatDateDisplay(slide.taken_at)) + '</span>' + (slide.trip_name ? ' · ทริป: ' + esc(slide.trip_name) : '') + '</span>' +
            '</div>' +
            '<div class="flex flex-wrap items-center gap-1.5">' +
              '<button id="sl-btn-fav" type="button" class="touch-target px-3.5 py-1.5 rounded-full bento-soft-box inline-flex items-center gap-1 font-bold ' + (fav ? 'text-bento-coral' : '') + '">' +
                '<i data-lucide="heart" class="w-4 h-4 ' + (fav ? 'fill-current' : '') + '"></i><span>โปรด</span>' +
              '</button>' +
              '<button id="sl-btn-share" type="button" class="touch-target px-3.5 py-1.5 rounded-full bento-soft-box inline-flex items-center gap-1 font-bold">' +
                '<i data-lucide="share-2" class="w-4 h-4 text-bento-indigo"></i><span>แชร์</span>' +
              '</button>' +
              '<button id="sl-btn-print" type="button" class="touch-target px-3.5 py-1.5 rounded-full bento-soft-box inline-flex items-center gap-1 font-bold">' +
                '<i data-lucide="printer" class="w-4 h-4 text-bento-green"></i><span>พิมพ์ A4</span>' +
              '</button>' +
              (editable ? (
                '<button id="sl-btn-edit" type="button" class="touch-target px-3.5 py-1.5 rounded-full bg-bento-dark text-white inline-flex items-center gap-1 font-bold"><i data-lucide="pencil" class="w-4 h-4"></i><span>แก้ไข</span></button>' +
                '<button id="sl-btn-del" type="button" class="touch-target px-3.5 py-1.5 rounded-full bg-red-600 text-white inline-flex items-center gap-1 font-bold"><i data-lucide="trash-2" class="w-4 h-4"></i><span>ลบ</span></button>'
              ) : '') +
            '</div>' +
          '</footer>' +
        '</article>' +

        (slides.length > 1 && !tvCinemaActive ? (
          '<button type="button" data-sl-step="1" class="hidden xl:flex w-44 bento-card light !p-2.5 gap-1.5 scale-95 opacity-75 hover:opacity-100 shrink-0 text-left">' +
            '<div class="w-full h-52 rounded-[18px] overflow-hidden bento-soft-box"><img src="' + esc(global.AppApi.getThumbUrl(nextSlide.drive_file_id, 400)) + '" referrerpolicy="no-referrer" loading="lazy" decoding="async" alt="" class="w-full h-full object-cover" onerror="window.AppApi.handleImgFallback(this,\'' + esc(nextSlide.drive_file_id) + '\',400)"></div>' +
            '<span class="text-xs font-semibold truncate px-1">' + esc(nextSlide.caption || nextSlide.province_or_city || '-') + '</span>' +
          '</button>'
        ) : '') +

        '<button id="btn-slide-next" type="button" aria-label="ภาพถัดไป" class="touch-target w-12 h-12 rounded-full bg-bento-dark text-white hover:bg-bento-coral transition-colors flex items-center justify-center shrink-0">' +
          '<i data-lucide="arrow-right" class="w-5 h-5"></i>' +
        '</button>' +
      '</section>' +

      '<div class="flex items-center justify-center gap-2 flex-wrap">' +
        stripSlice.map(function (item) {
          const realIdx = slides.indexOf(item);
          const active = realIdx === currentIdx;
          return '<button type="button" data-sl-idx="' + realIdx + '" class="w-12 h-9 rounded-xl overflow-hidden transition-all bento-soft-box ' +
            (active ? 'ring-2 ring-bento-coral scale-110' : 'opacity-60 hover:opacity-100') + '">' +
            '<img src="' + esc(global.AppApi.getThumbUrl(item.drive_file_id, 200)) + '" referrerpolicy="no-referrer" loading="lazy" decoding="async" alt="" class="w-full h-full object-cover" onerror="window.AppApi.handleImgFallback(this,\'' + esc(item.drive_file_id) + '\',200)">' +
          '</button>';
        }).join('') +
      '</div>';

    bindSliderEvents(root, slide);
    if (global.lucide) global.lucide.createIcons();
  }

  function openLightbox(slide) {
    const esc = global.AppApi.escapeHtml;
    global.AppMain.openModal(
      '<div class="flex flex-col gap-3">' +
        '<div class="flex items-center justify-between gap-2">' +
          '<h3 class="font-bold text-base truncate">' + esc(slide.caption || slide.place_name || slide.province_or_city || 'ขยายภาพเต็มจอ') + '</h3>' +
          '<div class="flex items-center gap-2">' +
            '<a href="https://drive.google.com/file/d/' + encodeURIComponent(slide.drive_file_id || '') + '/view" target="_blank" rel="noopener noreferrer" class="touch-target px-3.5 py-1.5 rounded-full bento-soft-box text-xs font-bold inline-flex items-center gap-1">เปิดต้นฉบับบน Drive</a>' +
            '<button id="btn-lb-close" type="button" class="touch-target px-4 py-1.5 rounded-full bg-bento-dark text-white text-xs font-bold">ปิด</button>' +
          '</div>' +
        '</div>' +
        '<div class="w-full max-h-[75vh] overflow-auto rounded-2xl bg-black/90 flex items-center justify-center p-2">' +
          '<img src="' + esc(global.AppApi.getLh3Url(slide.drive_file_id, 1800)) + '" referrerpolicy="no-referrer" alt="" class="max-w-full max-h-[72vh] object-contain" onerror="window.AppApi.handleImgFallback(this,\'' + esc(slide.drive_file_id) + '\',1600)">' +
        '</div>' +
      '</div>'
    );
    const c = document.getElementById('btn-lb-close');
    if (c) c.addEventListener('click', global.AppMain.closeModal);
  }

  function bindSliderEvents(root, slide) {
    const activeImg = root.querySelector('#sl-active-img');
    const loader = root.querySelector('#sl-img-loader');
    if (activeImg) {
      const reveal = function () {
        activeImg.classList.remove('opacity-0');
        if (loader) loader.classList.add('hidden');
      };
      activeImg.addEventListener('load', reveal);
      activeImg.addEventListener('error', function () {
        global.AppApi.handleImgFallback(activeImg, slide.drive_file_id, 1200);
        if (Number(activeImg.dataset.fallbackStep || 0) >= 3) reveal();
      });
      if (activeImg.complete && activeImg.naturalWidth > 0) reveal();
      activeImg.addEventListener('click', function () { openLightbox(slide); });
    }

    const zoomBtn = root.querySelector('#sl-btn-zoom');
    if (zoomBtn) zoomBtn.addEventListener('click', function () { openLightbox(slide); });

    const prev = root.querySelector('#btn-slide-prev');
    const next = root.querySelector('#btn-slide-next');
    if (prev) prev.addEventListener('click', function () { stepSlide(-1); });
    if (next) next.addEventListener('click', function () { stepSlide(1); });

    root.querySelectorAll('[data-sl-step]').forEach(function (btn) {
      btn.addEventListener('click', function () { stepSlide(Number(btn.getAttribute('data-sl-step')) || 1); });
    });

    const unpinBtn = root.querySelector('#sl-btn-unpin');
    if (unpinBtn) {
      unpinBtn.addEventListener('click', function () {
        pinnedIds = null;
        global.AppMain.renderCurrentView();
      });
    }

    root.querySelectorAll('[data-sl-fam]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const g = btn.getAttribute('data-sl-fam');
        if (g !== 'ALL') pinnedIds = null;
        filterGroup = g;
        activePhotoId = '';
        currentIdx = 0;
        global.AppMain.renderCurrentView();
      });
    });

    root.querySelectorAll('[data-sl-idx]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        currentIdx = Number(btn.getAttribute('data-sl-idx')) || 0;
        activePhotoId = slides[currentIdx] ? slides[currentIdx].id : '';
        global.AppMain.renderCurrentView();
      });
    });

    const favBtn = root.querySelector('#sl-btn-fav');
    if (favBtn) favBtn.addEventListener('click', function () { global.AppMain.toggleFavorite(slide.id); });

    const shareBtn = root.querySelector('#sl-btn-share');
    if (shareBtn) shareBtn.addEventListener('click', function () { global.AppShare.openShareModal(slide.id); });

    const qcapBtn = root.querySelector('#sl-btn-qcap');
    if (qcapBtn) {
      qcapBtn.addEventListener('click', function () {
        const wrap = root.querySelector('#sl-caption-wrap');
        if (!wrap) return;
        const esc = global.AppApi.escapeHtml;
        wrap.innerHTML =
          '<input id="sl-qcap-inp" type="text" value="' + esc(slide.caption || '') + '" placeholder="พิมพ์คำบรรยายเฉพาะภาพนี้..." class="bento-input flex-1 min-w-0 !min-h-0 text-sm !px-3 !py-1.5">' +
          '<button id="sl-qcap-save" type="button" class="touch-target px-4 py-1.5 rounded-full bg-bento-coral text-white text-xs font-bold">บันทึก</button>' +
          '<button id="sl-qcap-cancel" type="button" class="touch-target px-3 py-1.5 rounded-full bento-soft-box text-xs">ยกเลิก</button>';
        const inp = root.querySelector('#sl-qcap-inp');
        const saveBtn = root.querySelector('#sl-qcap-save');
        const cancelBtn = root.querySelector('#sl-qcap-cancel');
        if (inp) { inp.focus(); inp.select(); }
        const doSave = async function () {
          saveBtn.disabled = true;
          await global.AppMain.quickUpdateCaption(slide.id, inp.value);
        };
        saveBtn.addEventListener('click', doSave);
        cancelBtn.addEventListener('click', function () { global.AppMain.renderCurrentView(); });
        inp.addEventListener('keydown', function (e) {
          if (e.key === 'Enter') doSave();
          if (e.key === 'Escape') global.AppMain.renderCurrentView();
        });
      });
    }

    const editBtn = root.querySelector('#sl-btn-edit');
    if (editBtn) editBtn.addEventListener('click', function () { global.AppAdmin.openEditModal(slide.id); });

    const delBtn = root.querySelector('#sl-btn-del');
    if (delBtn) delBtn.addEventListener('click', function () { global.AppAdmin.confirmArchivePhoto(slide.id); });

    const printBtn = root.querySelector('#sl-btn-print');
    if (printBtn) printBtn.addEventListener('click', function () { global.AppMain.printPhotosA4([slide]); });

    const tvBtn = root.querySelector('#btn-tv-cinema');
    if (tvBtn) {
      tvBtn.addEventListener('click', function () {
        tvCinemaActive = !tvCinemaActive;
        if (!tvCinemaActive && slideshowTimer) { clearInterval(slideshowTimer); slideshowTimer = null; }
        global.AppMain.renderCurrentView();
      });
    }

    const playBtn = root.querySelector('#btn-autoplay-toggle');
    if (playBtn) {
      playBtn.addEventListener('click', function () {
        if (slideshowTimer) { clearInterval(slideshowTimer); slideshowTimer = null; }
        else { slideshowTimer = setInterval(function () { stepSlide(1); }, 5000); }
        global.AppMain.renderCurrentView();
      });
    }

    const swipeZone = root.querySelector('#slider-swipe-zone');
    if (swipeZone) {
      swipeZone.addEventListener('touchstart', function (e) { touchStartX = e.changedTouches[0].clientX; }, { passive: true });
      swipeZone.addEventListener('touchend', function (e) {
        const dx = e.changedTouches[0].clientX - touchStartX;
        if (Math.abs(dx) > 45) stepSlide(dx < 0 ? 1 : -1);
      }, { passive: true });
    }
  }

  function stepSlide(delta) {
    if (!slides.length) return;
    currentIdx = (currentIdx + delta + slides.length) % slides.length;
    activePhotoId = slides[currentIdx] ? slides[currentIdx].id : '';
    global.AppMain.renderCurrentView();
  }

  document.addEventListener('keydown', function (e) {
    const view = document.getElementById('view-slider');
    if (!view || view.classList.contains('hidden')) return;
    const modal = document.getElementById('modal-root');
    if (modal && !modal.classList.contains('hidden')) return;
    if (e.key === 'ArrowLeft') stepSlide(-1);
    if (e.key === 'ArrowRight') stepSlide(1);
    if (e.key === 'Escape' && tvCinemaActive) {
      tvCinemaActive = false;
      if (slideshowTimer) { clearInterval(slideshowTimer); slideshowTimer = null; }
      global.AppMain.renderCurrentView();
    }
  });

  global.AppSlider = {
    render: render,
    openWithPhoto: openWithPhoto
  };
})(window);
