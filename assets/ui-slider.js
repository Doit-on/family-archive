/**
 * Family Archive — Card Slider Display & TV Cinema Mode (ui-slider.js)
 * Terre Archive Peek Cards + Keyboard/Swipe + Edit/Delete/Favorite + A4 Print
 */
(function (global) {
  'use strict';

  let slides = [];
  let currentIdx = 0;
  let filterGroup = 'ALL';
  let tvCinemaActive = false;
  let slideshowTimer = null;
  let touchStartX = 0;

  function openWithPhoto(photoId, customList) {
    const base = (customList && customList.length) ? customList : global.AppMain.getPhotos();
    slides = base.slice();
    filterGroup = 'ALL';
    const idx = slides.findIndex(function (p) { return p.id === photoId; });
    currentIdx = idx > -1 ? idx : 0;
    global.AppMain.switchView('slider');
  }

  function render(allPhotos, session) {
    const root = document.getElementById('view-slider');
    if (!root) return;
    const esc = global.AppApi.escapeHtml;

    const pool = (allPhotos || []).slice().sort(function (a, b) {
      return String(b.taken_at || b.created_at || '').localeCompare(String(a.taken_at || a.created_at || ''));
    });

    if (!pool.length) {
      root.innerHTML =
        '<div class="rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant p-10 text-center flex flex-col items-center gap-3">' +
          '<p class="font-bold">ยังไม่มีภาพสำหรับโหมดสไลด์การ์ด</p>' +
          '<button id="slider-go-upload" type="button" class="touch-target px-6 py-2.5 rounded-full bg-light-primary text-white text-sm font-semibold">ไปหน้าอัปโหลด</button>' +
        '</div>';
      const btn = document.getElementById('slider-go-upload');
      if (btn) btn.addEventListener('click', function () { global.AppMain.switchView('upload'); });
      return;
    }

    slides = filterGroup === 'ALL' ? pool : pool.filter(function (p) {
      const g = String(p.family_group || '').split(',').map(function (s) { return s.trim(); });
      return g.indexOf(filterGroup) > -1 || String(p.uploaded_by || '') === filterGroup;
    });
    if (!slides.length) slides = pool;
    if (currentIdx >= slides.length) currentIdx = 0;
    if (currentIdx < 0) currentIdx = slides.length - 1;

    const slide = slides[currentIdx];
    const prevSlide = slides[(currentIdx - 1 + slides.length) % slides.length];
    const nextSlide = slides[(currentIdx + 1) % slides.length];
    const editable = session && (session.role === 'ADMIN' || String(slide.uploaded_by || '') === String(session.actor || ''));
    const fav = slide.is_favorite === true || String(slide.is_favorite).toLowerCase() === 'true';

    global.AppMain.setAmbientBackdrop(global.AppApi.getThumbUrl(slide.drive_file_id, 1200), slide.dominant_color, slide);

    const familyGroups = global.AppMain.getFamilyGroups();
    const filterHtml =
      '<button type="button" data-sl-fam="ALL" class="touch-target px-4 py-1.5 rounded-full text-xs font-semibold border ' +
        (filterGroup === 'ALL' ? 'bg-light-primary text-white border-light-primary' : 'bg-white border-light-outline-variant') +
      '">ทุกกลุ่ม</button>' +
      familyGroups.map(function (g) {
        return '<button type="button" data-sl-fam="' + esc(g) + '" class="touch-target px-4 py-1.5 rounded-full text-xs font-semibold border ' +
          (filterGroup === g ? 'bg-light-primary text-white border-light-primary' : 'bg-white border-light-outline-variant') +
        '">' + esc(g) + '</button>';
      }).join('');

    const counter = String(currentIdx + 1).padStart(2, '0') + ' / ' + String(slides.length).padStart(2, '0');

    root.className = tvCinemaActive
      ? 'tv-cinema-mode flex flex-col justify-between gap-4'
      : 'flex flex-col gap-5';

    root.innerHTML =
      '<div class="flex flex-wrap items-center justify-between gap-3">' +
        '<div class="flex flex-wrap items-center gap-2">' + (tvCinemaActive ? '<span class="text-sm font-bold">TV Cinema Slideshow</span>' : filterHtml) + '</div>' +
        '<div class="flex items-center gap-2">' +
          '<span class="px-3 py-1 rounded-full bg-light-surface-container-lowest/90 text-light-on-surface border border-light-outline-variant text-xs font-bold tabular-nums">' + counter + '</span>' +
          '<button id="btn-tv-cinema" type="button" class="touch-target inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant text-xs font-semibold">' +
            '<i data-lucide="' + (tvCinemaActive ? 'minimize-2' : 'tv') + '" class="w-4 h-4 text-light-primary"></i><span>' + (tvCinemaActive ? 'ออกจาก TV Mode' : 'TV Cinema') + '</span>' +
          '</button>' +
          (tvCinemaActive ? '<button id="btn-autoplay-toggle" type="button" class="touch-target px-3.5 py-1.5 rounded-full bg-light-primary text-white text-xs font-semibold">' + (slideshowTimer ? 'หยุดเล่นอัตโนมัติ' : 'เล่นสไลด์อัตโนมัติ') + '</button>' : '') +
        '</div>' +
      '</div>' +

      // Slider Deck with Peek Cards
      '<section id="slider-swipe-zone" class="flex items-center justify-center gap-3 md:gap-5">' +
        '<button id="btn-slide-prev" type="button" aria-label="ภาพก่อนหน้า" class="touch-target w-12 h-12 rounded-full bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant flex items-center justify-center shrink-0 hover:bg-light-surface-container-low">' +
          '<i data-lucide="arrow-left" class="w-5 h-5"></i>' +
        '</button>' +

        // Left Peek
        (slides.length > 1 && !tvCinemaActive ? (
          '<div class="hidden xl:flex w-48 bg-light-surface-container-low border border-light-outline-variant rounded-xl p-2 flex-col gap-1.5 scale-95 opacity-70 shrink-0 pointer-events-none">' +
            '<div class="w-full h-56 rounded-lg overflow-hidden"><img src="' + esc(global.AppApi.getThumbUrl(prevSlide.drive_file_id, 400)) + '" alt="" class="w-full h-full object-cover"></div>' +
            '<span class="text-xs truncate px-1">' + esc(prevSlide.caption || prevSlide.province_or_city || '-') + '</span>' +
          '</div>'
        ) : '') +

        // Active Center Gallery Card
        '<article class="w-full ' + (tvCinemaActive ? 'max-w-5xl bg-black/40 border-white/15 text-amber-50' : 'max-w-2xl bg-light-surface-container-lowest border-light-outline-variant text-light-on-surface') + ' border rounded-2xl p-4 md:p-5 shadow-md flex flex-col gap-3">' +
          '<header class="flex flex-wrap items-center justify-between gap-2">' +
            '<div id="sl-caption-wrap" class="flex items-center gap-2 min-w-0 flex-1">' +
              '<h2 class="text-xl font-bold truncate">' + esc(slide.caption || slide.place_name || slide.province_or_city || slide.trip_name || 'ความทรงจำครอบครัว') + '</h2>' +
              (editable ? '<button id="sl-btn-qcap" type="button" class="touch-target px-2 rounded-full text-light-primary hover:bg-light-surface-container-low inline-flex items-center justify-center" title="แก้คำบรรยายด่วน"><i data-lucide="edit-3" class="w-4 h-4"></i></button>' : '') +
            '</div>' +
            '<span class="text-xs font-semibold text-light-primary uppercase shrink-0">' + esc((slide.province_or_city || slide.place_name || 'ทั่วไป') + (slide.country ? ' · ' + slide.country : '')) + '</span>' +
          '</header>' +

          '<div class="w-full ' + (tvCinemaActive ? 'h-[62vh]' : 'h-72 md:h-96') + ' rounded-xl overflow-hidden bg-black/10 flex items-center justify-center">' +
            '<img src="' + esc(global.AppApi.getThumbUrl(slide.drive_file_id, 1600)) + '" alt="' + esc(slide.caption || '') + '" class="w-full h-full object-contain" onerror="window.AppApi.handleImgFallback(this,\'' + esc(slide.drive_file_id) + '\')">' +
          '</div>' +

          '<footer class="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">' +
            '<div class="flex flex-col gap-0.5">' +
              '<span>กลุ่ม: <strong>' + esc(slide.family_group || 'ครอบครัว') + '</strong> · โดย ' + esc(slide.uploaded_by || '-') + '</span>' +
              '<span class="opacity-80">ถ่ายเมื่อ: ' + esc(global.AppApi.formatDateDisplay(slide.taken_at)) + (slide.trip_name ? ' · ทริป: ' + esc(slide.trip_name) : '') + '</span>' +
            '</div>' +
            '<div class="flex flex-wrap items-center gap-1.5">' +
              '<button id="sl-btn-fav" type="button" class="touch-target px-3 py-1.5 rounded-full border border-light-outline-variant bg-white text-light-on-surface inline-flex items-center gap-1 font-semibold">' +
                '<i data-lucide="heart" class="w-4 h-4 ' + (fav ? 'fill-red-500 text-red-500' : '') + '"></i><span>โปรด</span>' +
              '</button>' +
              '<button id="sl-btn-share" type="button" class="touch-target px-3 py-1.5 rounded-full border border-light-outline-variant bg-white text-light-on-surface inline-flex items-center gap-1 font-semibold">' +
                '<i data-lucide="share-2" class="w-4 h-4 text-light-primary"></i><span>แชร์</span>' +
              '</button>' +
              '<button id="sl-btn-print" type="button" class="touch-target px-3 py-1.5 rounded-full border border-light-outline-variant bg-white text-light-on-surface inline-flex items-center gap-1 font-semibold">' +
                '<i data-lucide="printer" class="w-4 h-4 text-light-primary"></i><span>พิมพ์ A4</span>' +
              '</button>' +
              (editable ? (
                '<button id="sl-btn-edit" type="button" class="touch-target px-3 py-1.5 rounded-full border border-light-outline-variant bg-white text-light-primary inline-flex items-center gap-1 font-semibold"><i data-lucide="pencil" class="w-4 h-4"></i><span>แก้ไข</span></button>' +
                '<button id="sl-btn-del" type="button" class="touch-target px-3 py-1.5 rounded-full border border-red-200 bg-red-50 text-red-800 inline-flex items-center gap-1 font-semibold"><i data-lucide="trash-2" class="w-4 h-4"></i><span>ลบ</span></button>'
              ) : '') +
            '</div>' +
          '</footer>' +
        '</article>' +

        // Right Peek
        (slides.length > 1 && !tvCinemaActive ? (
          '<div class="hidden xl:flex w-48 bg-light-surface-container-low border border-light-outline-variant rounded-xl p-2 flex-col gap-1.5 scale-95 opacity-70 shrink-0 pointer-events-none">' +
            '<div class="w-full h-56 rounded-lg overflow-hidden"><img src="' + esc(global.AppApi.getThumbUrl(nextSlide.drive_file_id, 400)) + '" alt="" class="w-full h-full object-cover"></div>' +
            '<span class="text-xs truncate px-1">' + esc(nextSlide.caption || nextSlide.province_or_city || '-') + '</span>' +
          '</div>'
        ) : '') +

        '<button id="btn-slide-next" type="button" aria-label="ภาพถัดไป" class="touch-target w-12 h-12 rounded-full bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant flex items-center justify-center shrink-0 hover:bg-light-surface-container-low">' +
          '<i data-lucide="arrow-right" class="w-5 h-5"></i>' +
        '</button>' +
      '</section>' +

      // Thumbnail Strip (up to 16 around current)
      '<div class="flex items-center justify-center gap-2 flex-wrap">' +
        slides.slice(Math.max(0, currentIdx - 7), Math.max(0, currentIdx - 7) + 15).map(function (item) {
          const realIdx = slides.indexOf(item);
          const active = realIdx === currentIdx;
          return '<button type="button" data-sl-idx="' + realIdx + '" class="w-12 h-9 rounded overflow-hidden border transition-all ' +
            (active ? 'border-2 border-light-primary scale-110' : 'border-light-outline-variant opacity-65 hover:opacity-100') + '">' +
            '<img src="' + esc(global.AppApi.getThumbUrl(item.drive_file_id, 200)) + '" loading="lazy" alt="" class="w-full h-full object-cover">' +
          '</button>';
        }).join('') +
      '</div>';

    bindSliderEvents(root, slide);
    if (global.lucide) global.lucide.createIcons();
  }

  function bindSliderEvents(root, slide) {
    const prev = root.querySelector('#btn-slide-prev');
    const next = root.querySelector('#btn-slide-next');
    if (prev) prev.addEventListener('click', function () { stepSlide(-1); });
    if (next) next.addEventListener('click', function () { stepSlide(1); });

    root.querySelectorAll('[data-sl-fam]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        filterGroup = btn.getAttribute('data-sl-fam');
        currentIdx = 0;
        global.AppMain.renderCurrentView();
      });
    });

    root.querySelectorAll('[data-sl-idx]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        currentIdx = Number(btn.getAttribute('data-sl-idx')) || 0;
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
          '<input id="sl-qcap-inp" type="text" value="' + esc(slide.caption || '') + '" placeholder="พิมพ์คำบรรยายเฉพาะภาพนี้..." class="flex-1 min-w-0 rounded-xl border-light-primary bg-light-surface text-light-on-surface text-sm px-3 py-1.5">' +
          '<button id="sl-qcap-save" type="button" class="touch-target px-4 py-1.5 rounded-full bg-light-primary text-white text-xs font-semibold">บันทึก</button>' +
          '<button id="sl-qcap-cancel" type="button" class="touch-target px-3 py-1.5 rounded-full border border-light-outline-variant bg-white text-light-on-surface text-xs">ยกเลิก</button>';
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
        if (!tvCinemaActive && slideshowTimer) {
          clearInterval(slideshowTimer);
          slideshowTimer = null;
        }
        global.AppMain.renderCurrentView();
      });
    }

    const playBtn = root.querySelector('#btn-autoplay-toggle');
    if (playBtn) {
      playBtn.addEventListener('click', function () {
        if (slideshowTimer) {
          clearInterval(slideshowTimer);
          slideshowTimer = null;
        } else {
          slideshowTimer = setInterval(function () { stepSlide(1); }, 5000);
        }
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
