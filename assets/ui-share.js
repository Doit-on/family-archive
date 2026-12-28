/**
 * Family Archive — Share & Export Modal (LINE, Email, Web Share, Download, Copy)
 * Standard: ANTIGRAVITY WEBAPP MASTER STANDARD v2.1 (Zero external CDN)
 */
(function (global) {
  'use strict';

  function buildShareData(photo) {
    const fileId = encodeURIComponent(photo.drive_file_id || '');
    const viewUrl = 'https://drive.google.com/file/d/' + fileId + '/view';
    const downloadUrl = 'https://drive.google.com/uc?export=download&id=' + fileId;
    const title = photo.caption || photo.trip_name || photo.province_or_city || global.AppConfig.APP_NAME;
    const place = [photo.place_name, photo.province_or_city, photo.country].filter(Boolean).join(', ');
    const lines = [
      '📸 ' + title,
      place ? ('📍 สถานที่: ' + place) : '',
      photo.taken_at ? ('🗓️ ถ่ายเมื่อ: ' + global.AppApi.formatDateDisplay(photo.taken_at)) : '',
      photo.family_group ? ('👨‍👩‍👧‍👦 กลุ่ม: ' + photo.family_group) : '',
      '🔗 ดูภาพ: ' + viewUrl
    ].filter(Boolean);

    return {
      title: title,
      viewUrl: viewUrl,
      downloadUrl: downloadUrl,
      textOnly: lines.slice(0, -1).join('\n'),
      fullText: lines.join('\n')
    };
  }

  function recordShareLog(photoId, channel) {
    global.AppApi.postAction('logShare', { photoId: photoId, channel: channel });
  }

  function openShareModal(photoId) {
    const photo = global.AppMain.getPhotos(true).find(function (p) { return p.id === photoId; });
    if (!photo) return;
    const esc = global.AppApi.escapeHtml;
    const data = buildShareData(photo);
    const hasNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

    const lineUrl = 'https://social-plugins.line.me/lineit/share?url=' +
      encodeURIComponent(data.viewUrl) + '&text=' + encodeURIComponent(data.textOnly);
    const mailUrl = 'mailto:?subject=' +
      encodeURIComponent(global.AppConfig.APP_NAME + ' — ' + data.title) +
      '&body=' + encodeURIComponent(data.fullText);

    global.AppMain.openModal(
      '<div class="flex flex-col gap-4">' +
        '<div class="flex items-center justify-between pb-2 border-b border-light-outline-variant">' +
          '<div class="flex items-center gap-2"><i data-lucide="share-2" class="w-5 h-5 text-light-primary"></i><h2 class="text-lg font-bold">แชร์ / ส่งออกภาพถ่าย</h2></div>' +
          '<button id="btn-share-close" type="button" class="touch-target px-3 py-1 rounded-full border border-light-outline-variant text-xs font-semibold">ปิด</button>' +
        '</div>' +

        '<div class="flex items-center gap-3 p-3 rounded-xl bg-light-surface-container-low">' +
          '<img src="' + esc(global.AppApi.getThumbUrl(photo.drive_file_id, 300)) + '" alt="" class="w-16 h-16 rounded-lg object-cover shrink-0" onerror="window.AppApi.handleImgFallback(this,\'' + esc(photo.drive_file_id) + '\')">' +
          '<div class="min-w-0 text-xs">' +
            '<p class="font-bold text-sm truncate">' + esc(data.title) + '</p>' +
            '<p class="text-light-on-surface-variant truncate">' + esc(photo.province_or_city || photo.place_name || 'ทั่วไป') + ' · ' + esc(global.AppApi.formatDateDisplay(photo.taken_at)) + '</p>' +
            '<p class="text-[11px] text-emerald-800 mt-0.5">🔒 ปลายทางเปิดดูได้เฉพาะภาพใบนี้ใบเดียว ไม่เห็นอัลบั้มหรือชีต</p>' +
          '</div>' +
        '</div>' +

        '<div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">' +
          '<a id="btn-share-line" href="' + esc(lineUrl) + '" target="_blank" rel="noopener noreferrer" class="touch-target inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-[#06C755] hover:opacity-90 text-white font-semibold text-sm">' +
            '<i data-lucide="message-circle" class="w-4 h-4"></i><span>แชร์เข้า LINE</span>' +
          '</a>' +
          '<a id="btn-share-mail" href="' + esc(mailUrl) + '" class="touch-target inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-light-primary hover:bg-light-primary-container text-white font-semibold text-sm">' +
            '<i data-lucide="mail" class="w-4 h-4"></i><span>ส่งทาง Email</span>' +
          '</a>' +
          (hasNativeShare
            ? '<button id="btn-share-native" type="button" class="touch-target sm:col-span-2 inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-light-secondary text-white font-semibold text-sm"><i data-lucide="smartphone" class="w-4 h-4"></i><span>แชร์ผ่านแอปบนเครื่อง (LINE / AirDrop / Mail)</span></button>'
            : '') +
          '<a id="btn-share-download" href="' + esc(data.downloadUrl) + '" target="_blank" rel="noopener noreferrer" class="touch-target inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-light-outline-variant hover:bg-light-surface-container-low text-sm font-semibold">' +
            '<i data-lucide="download" class="w-4 h-4 text-light-primary"></i><span>ดาวน์โหลดไฟล์รูป</span>' +
          '</a>' +
          '<button id="btn-share-copy" type="button" class="touch-target inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-light-outline-variant hover:bg-light-surface-container-low text-sm font-semibold">' +
            '<i data-lucide="copy" class="w-4 h-4 text-light-primary"></i><span>คัดลอกข้อความ + ลิงก์</span>' +
          '</button>' +
        '</div>' +

        '<div class="rounded-xl bg-light-surface border border-light-outline-variant p-3">' +
          '<p class="text-[11px] font-semibold text-light-on-surface-variant mb-1">ตัวอย่างข้อความที่จะส่ง:</p>' +
          '<pre class="text-xs whitespace-pre-wrap break-all font-sans text-light-on-surface">' + esc(data.fullText) + '</pre>' +
        '</div>' +
      '</div>'
    );

    document.getElementById('btn-share-close').addEventListener('click', global.AppMain.closeModal);
    document.getElementById('btn-share-line').addEventListener('click', function () { recordShareLog(photo.id, 'LINE'); });
    document.getElementById('btn-share-mail').addEventListener('click', function () { recordShareLog(photo.id, 'EMAIL'); });
    document.getElementById('btn-share-download').addEventListener('click', function () { recordShareLog(photo.id, 'DOWNLOAD'); });

    const nativeBtn = document.getElementById('btn-share-native');
    if (nativeBtn) {
      nativeBtn.addEventListener('click', async function () {
        try {
          await navigator.share({ title: data.title, text: data.textOnly, url: data.viewUrl });
          recordShareLog(photo.id, 'WEB_SHARE');
        } catch (e) {
          // User dismissed native share sheet
        }
      });
    }

    document.getElementById('btn-share-copy').addEventListener('click', async function () {
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(data.fullText);
        } else {
          const ta = document.createElement('textarea');
          ta.value = data.fullText;
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          ta.remove();
        }
        recordShareLog(photo.id, 'COPY_LINK');
        global.AppApi.showToast('คัดลอกข้อความและลิงก์ภาพเรียบร้อย', 'info');
      } catch (e) {
        global.AppApi.showToast('ไม่สามารถคัดลอกอัตโนมัติได้ กรุณาคัดลอกจากกล่องข้อความ', 'warn');
      }
    });
  }

  function openPdpaModal() {
    global.AppMain.openModal(
      '<div class="flex flex-col gap-4">' +
        '<div class="flex items-center justify-between gap-2 pb-2">' +
          '<div class="flex items-center gap-2"><i data-lucide="shield-check" class="w-5 h-5 text-bento-green"></i><h2 class="text-lg font-bold">มาตรฐานคุ้มครองข้อมูลส่วนบุคคล (PDPA)</h2></div>' +
          '<button id="btn-pdpa-close" type="button" class="touch-target px-4 py-1.5 rounded-full bento-soft-box text-xs font-bold">ปิด</button>' +
        '</div>' +
        '<div class="flex flex-col gap-3 text-sm leading-relaxed">' +
          '<div class="bento-soft-box p-3.5"><p class="font-bold text-xs uppercase text-bento-indigo mb-1">1. ข้อมูลที่จัดเก็บ</p><p class="text-xs">จัดเก็บเฉพาะข้อมูลเท่าที่จำเป็นต่ออัลบั้มครอบครัว ได้แก่ ชื่อแสดงผล กลุ่มสมาชิก รูปภาพ คำบรรยาย และพิกัดสถานที่ของภาพเท่านั้น</p></div>' +
          '<div class="bento-soft-box p-3.5"><p class="font-bold text-xs uppercase text-bento-indigo mb-1">2. วัตถุประสงค์การใช้งาน</p><p class="text-xs">ใช้เพื่อจัดเก็บและแบ่งปันความทรงจำภายในครอบครัวเท่านั้น ไม่จำหน่ายหรือเผยแพร่ต่อบุคคลภายนอก</p></div>' +
          '<div class="bento-soft-box p-3.5"><p class="font-bold text-xs uppercase text-bento-indigo mb-1">3. ความปลอดภัยในการจัดเก็บ</p><p class="text-xs">ฐานข้อมูล Google Sheet ตั้งสิทธิ์จำกัดเฉพาะเจ้าของ (Restricted) รหัสผ่านเก็บเป็น SHA-256 Hash ใน GAS Script Properties และไม่เก็บข้อมูลอ่อนไหวลง Log</p></div>' +
          '<div class="bento-soft-box p-3.5"><p class="font-bold text-xs uppercase text-bento-indigo mb-1">4. สิทธิของเจ้าของข้อมูล</p><p class="text-xs">สมาชิกสามารถแก้ไขหรือย้ายภาพของตนเองลงถังขยะได้ตลอดเวลา และติดต่อผู้ดูแลระบบ (Admin) เพื่อลบข้อมูลถาวรได้ตาม พ.ร.บ. คุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562</p></div>' +
          '<p class="text-xs font-semibold text-bento-coral px-1">🛡️ ระบบนี้ไม่มีนโยบายขอเลขประจำตัวประชาชน รหัสผ่านธนาคาร หรือเลขบัญชีธนาคาร โปรดหลีกเลี่ยงการกรอกข้อมูลดังกล่าว</p>' +
        '</div>' +
      '</div>'
    );
    const closeBtn = document.getElementById('btn-pdpa-close');
    if (closeBtn) closeBtn.addEventListener('click', global.AppMain.closeModal);
  }

  global.AppShare = {
    openShareModal: openShareModal,
    openPdpaModal: openPdpaModal
  };
})(window);
