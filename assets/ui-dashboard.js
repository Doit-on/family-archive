/**
 * Family Archive — Per-Member & System Storage Dashboard (ui-dashboard.js)
 * Standard: ANTIGRAVITY WEBAPP MASTER STANDARD v2.1
 * - Uses Chart.js (Whitelisted CDN) + Real Google Drive Quota + UTF-8 BOM CSV + A4 Print
 */
(function (global) {
  'use strict';

  let memberChart = null;
  let monthChart = null;
  let cachedStats = null;

  async function render() {
    const root = document.getElementById('view-dashboard');
    if (!root) return;

    root.innerHTML =
      '<div class="rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant p-8 text-center text-sm text-light-on-surface-variant">' +
        'กำลังโหลดสรุปจำนวนรูปภาพและความจุระบบจาก Google Drive &amp; Sheet...' +
      '</div>';

    const res = await global.AppApi.postAction('getDashboardStats', {});
    if (!res.ok || !res.data) {
      root.innerHTML =
        '<div class="rounded-2xl bg-red-50 border border-red-200 p-6 flex flex-col items-center gap-3 text-center">' +
          '<p class="text-sm font-semibold text-red-900">[' + global.AppApi.escapeHtml(res.code || 'ERR') + '] ' + global.AppApi.escapeHtml(res.message || 'ไม่สามารถโหลดข้อมูล Dashboard ได้') + '</p>' +
          '<button id="btn-dash-retry" type="button" class="touch-target px-5 py-2 rounded-full bg-light-primary text-white text-sm font-semibold">ลองใหม่อีกครั้ง</button>' +
        '</div>';
      const retryBtn = document.getElementById('btn-dash-retry');
      if (retryBtn) retryBtn.addEventListener('click', render);
      return;
    }

    cachedStats = res.data;
    drawDashboard(root, cachedStats);
  }

  function drawDashboard(root, stats) {
    const esc = global.AppApi.escapeHtml;
    const fmt = global.AppApi.formatNumber;
    const totals = stats.totals || { activeCount: 0, archivedCount: 0, activeMb: 0, archivedMb: 0 };
    const quota = stats.driveQuota || { usedMb: 0, limitMb: 0 };
    const presence = stats.presence || { onlineCount: 1, onlineUsers: [] };
    const queue = stats.uploadQueue || { count: 0, activeActor: '' };

    const usedGb = quota.usedMb / 1024;
    const limitGb = quota.limitMb / 1024;
    const quotaPct = quota.limitMb > 0 ? Math.min(100, Math.round((quota.usedMb / quota.limitMb) * 1000) / 10) : 0;
    const quotaWarning = quotaPct >= 80;
    const uploaders = (stats.byUploader || []).slice().sort(function (a, b) { return b.count - a.count; });
    const groups = (stats.byFamilyGroup || []).slice().sort(function (a, b) { return b.count - a.count; });
    const session = global.AppApi.getSession();

    root.innerHTML =
      '<div class="flex flex-wrap items-center justify-between gap-3">' +
        '<div>' +
          '<span class="text-xs font-semibold text-light-primary uppercase tracking-wide">STORAGE &amp; FAMILY ANALYTICS</span>' +
          '<h1 class="text-fluid-h1 font-bold">สรุปปริมาณภาพและความจุระบบ</h1>' +
        '</div>' +
        '<div class="flex flex-wrap items-center gap-2">' +
          '<button id="btn-dash-refresh" type="button" class="touch-target inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white border border-light-outline-variant text-xs font-semibold hover:bg-light-surface-container-low"><i data-lucide="refresh-cw" class="w-4 h-4 text-light-primary"></i><span>รีเฟรช</span></button>' +
          '<button id="btn-dash-csv" type="button" class="touch-target inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white border border-light-outline-variant text-xs font-semibold hover:bg-light-surface-container-low"><i data-lucide="download" class="w-4 h-4 text-light-primary"></i><span>ส่งออก CSV</span></button>' +
          '<button id="btn-dash-print" type="button" class="touch-target inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-light-primary text-white text-xs font-semibold"><i data-lucide="printer" class="w-4 h-4"></i><span>พิมพ์สรุป A4</span></button>' +
        '</div>' +
      '</div>' +

      // KPI Strip (4 Cards)
      '<section class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">' +
        kpiCard('ภาพทั้งหมดในระบบ', fmt(totals.activeCount) + ' ภาพ', 'ในถังขยะ ' + fmt(totals.archivedCount) + ' ภาพ (' + fmt(totals.archivedMb, 2) + ' MB)', 'images') +
        kpiCard('ความจุที่แอปใช้ไป', fmt(totals.activeMb, 2) + ' MB', 'เฉลี่ย ' + (totals.activeCount ? fmt((totals.activeMb * 1024) / totals.activeCount, 0) : '0') + ' KB / ภาพ', 'hard-drive') +
        kpiCard('พื้นที่ Google Drive',
          quota.limitMb > 0 ? (fmt(usedGb, 2) + ' / ' + fmt(limitGb, 1) + ' GB') : (fmt(usedGb, 2) + ' GB'),
          quota.limitMb > 0 ? ('ใช้งานไปแล้ว ' + fmt(quotaPct, 1) + '%' + (quotaWarning ? ' (ใกล้เต็ม!)' : '')) : 'ไม่จำกัด / ไม่ทราบเพดาน',
          'database', quotaWarning) +
        kpiCard('ผู้ใช้ออนไลน์ &amp; คิว', fmt(Math.max(1, presence.onlineCount)) + ' คน',
          queue.count > 0 ? ('กำลังอัปโหลด: ' + esc(queue.activeActor) + ' (' + queue.count + ' คิว)') : 'คิวอัปโหลดว่าง · พร้อมรับภาพ',
          'activity') +
      '</section>' +

      // Drive Storage Meter Bar
      (quota.limitMb > 0 ? (
        '<section class="bg-light-surface-container-lowest border ' + (quotaWarning ? 'border-red-400' : 'border-light-outline-variant') + ' rounded-2xl p-4 flex flex-col gap-2">' +
          '<div class="flex flex-wrap items-center justify-between text-sm font-semibold">' +
            '<span>แถบสถานะความจุ Google Drive ทั้งบัญชี (รวมไฟล์อื่นใน Drive)</span>' +
            '<span class="' + (quotaWarning ? 'text-light-error' : 'text-light-primary') + '">' + fmt(usedGb, 2) + ' GB / ' + fmt(limitGb, 1) + ' GB (' + fmt(quotaPct, 1) + '%)</span>' +
          '</div>' +
          '<progress value="' + quotaPct + '" max="100" class="warm-progress w-full"></progress>' +
          (totals.archivedCount > 0 && session && session.role === 'ADMIN'
            ? '<div class="flex items-center justify-between pt-1 text-xs text-amber-900"><span>มีภาพในถังขยะ ' + fmt(totals.archivedCount) + ' ภาพ (' + fmt(totals.archivedMb, 2) + ' MB)</span><button id="btn-dash-open-trash" type="button" class="font-bold underline text-light-primary">จัดการถังขยะ (Admin)</button></div>'
            : '') +
        '</section>'
      ) : '') +

      // Per-Uploader & Per-Family-Group Breakdown
      '<section class="grid grid-cols-1 lg:grid-cols-2 gap-6">' +
        '<div class="bg-light-surface-container-lowest border border-light-outline-variant rounded-2xl p-5 flex flex-col gap-3">' +
          '<h2 class="text-base font-bold">สรุปตามผู้อัปโหลด (รายคน)</h2>' +
          (uploaders.length ? (
            '<div class="flex flex-col gap-2">' +
              uploaders.map(function (u) {
                const share = totals.activeCount ? Math.round((u.count / totals.activeCount) * 100) : 0;
                return '<div class="p-3 rounded-xl bg-light-surface-container-low flex items-center justify-between gap-2">' +
                  '<div>' +
                    '<p class="font-bold text-sm">' + esc(u.name) + '</p>' +
                    '<p class="text-xs text-light-on-surface-variant">อัปโหลดล่าสุด: ' + esc(global.AppApi.formatDateDisplay(u.lastUpload)) + '</p>' +
                  '</div>' +
                  '<div class="text-right">' +
                    '<p class="font-bold text-sm text-light-primary">' + fmt(u.count) + ' ภาพ (' + share + '%)</p>' +
                    '<p class="text-xs text-light-on-surface-variant">' + fmt(u.kb / 1024, 2) + ' MB</p>' +
                  '</div>' +
                '</div>';
              }).join('') +
            '</div>'
          ) : '<p class="text-xs text-light-on-surface-variant py-6 text-center">ยังไม่มีข้อมูลการอัปโหลด</p>') +
        '</div>' +

        '<div class="bg-light-surface-container-lowest border border-light-outline-variant rounded-2xl p-5 flex flex-col gap-3">' +
          '<h2 class="text-base font-bold">สรุปตามกลุ่มสมาชิกในภาพ (พ่อ / แม่ / ลูกชาย / ลูกสาว)</h2>' +
          (groups.length ? (
            '<div class="flex flex-col gap-2">' +
              groups.map(function (g) {
                return '<div class="p-3 rounded-xl bg-light-surface-container-low flex items-center justify-between gap-2">' +
                  '<span class="font-bold text-sm">' + esc(g.name) + '</span>' +
                  '<span class="text-sm font-semibold text-light-primary">' + fmt(g.count) + ' ภาพ · ' + fmt(g.kb / 1024, 2) + ' MB</span>' +
                '</div>';
              }).join('') +
            '</div>'
          ) : '<p class="text-xs text-light-on-surface-variant py-6 text-center">ยังไม่มีข้อมูลกลุ่มสมาชิก</p>') +
        '</div>' +
      '</section>' +

      // Charts (Chart.js)
      '<section class="grid grid-cols-1 lg:grid-cols-2 gap-6">' +
        '<div class="bg-light-surface-container-lowest border border-light-outline-variant rounded-2xl p-5">' +
          '<h2 class="text-base font-bold mb-3">กราฟจำนวนภาพแยกตามผู้อัปโหลด</h2>' +
          '<div class="h-64"><canvas id="chart-by-member"></canvas></div>' +
        '</div>' +
        '<div class="bg-light-surface-container-lowest border border-light-outline-variant rounded-2xl p-5">' +
          '<h2 class="text-base font-bold mb-3">สถิติการถ่ายภาพรายเดือน</h2>' +
          '<div class="h-64"><canvas id="chart-by-month"></canvas></div>' +
        '</div>' +
      '</section>';

    bindDashboardEvents(stats);
    renderCharts(uploaders, stats.byMonth || {});
    if (global.lucide) global.lucide.createIcons();
  }

  function kpiCard(title, value, sub, icon, isDanger) {
    return '<div class="bg-light-surface-container-lowest border ' + (isDanger ? 'border-red-400' : 'border-light-outline-variant') + ' rounded-2xl p-4 flex flex-col gap-2">' +
      '<div class="flex items-center justify-between text-xs font-semibold text-light-on-surface-variant">' +
        '<span>' + title + '</span>' +
        '<i data-lucide="' + icon + '" class="w-4 h-4 text-light-primary"></i>' +
      '</div>' +
      '<p class="text-2xl font-bold ' + (isDanger ? 'text-light-error' : 'text-light-on-surface') + '">' + value + '</p>' +
      '<p class="text-xs text-light-on-surface-variant">' + sub + '</p>' +
    '</div>';
  }

  function renderCharts(uploaders, byMonth) {
    if (!global.Chart) return;
    if (memberChart) { memberChart.destroy(); memberChart = null; }
    if (monthChart) { monthChart.destroy(); monthChart = null; }

    const palette = ['#924700', '#C16B27', '#6E5C35', '#006482', '#B15F1B', '#877367'];
    const c1 = document.getElementById('chart-by-member');
    if (c1 && uploaders.length) {
      memberChart = new global.Chart(c1, {
        type: 'bar',
        data: {
          labels: uploaders.map(function (u) { return u.name; }),
          datasets: [{
            label: 'จำนวนภาพ',
            data: uploaders.map(function (u) { return u.count; }),
            backgroundColor: uploaders.map(function (_, i) { return palette[i % palette.length]; }),
            borderRadius: 8
          }]
        },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } }
      });
    }

    const months = Object.keys(byMonth).sort().slice(-12);
    const c2 = document.getElementById('chart-by-month');
    if (c2 && months.length) {
      monthChart = new global.Chart(c2, {
        type: 'bar',
        data: {
          labels: months,
          datasets: [{
            label: 'ภาพถ่ายต่อเดือน',
            data: months.map(function (m) { return byMonth[m]; }),
            backgroundColor: '#C16B27',
            borderRadius: 8
          }]
        },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } }
      });
    }
  }

  function bindDashboardEvents(stats) {
    const refBtn = document.getElementById('btn-dash-refresh');
    if (refBtn) refBtn.addEventListener('click', render);

    const csvBtn = document.getElementById('btn-dash-csv');
    if (csvBtn) csvBtn.addEventListener('click', function () { exportSummaryCsv(stats); });

    const printBtn = document.getElementById('btn-dash-print');
    if (printBtn) printBtn.addEventListener('click', function () { global.AppMain.printDashboardA4(stats); });

    const trashBtn = document.getElementById('btn-dash-open-trash');
    if (trashBtn) trashBtn.addEventListener('click', function () { global.AppAdmin.openAdminPanel('trash'); });
  }

  // UTF-8 BOM CSV Export ([THAI-CSV-BOM])
  function exportSummaryCsv(stats) {
    const rows = [['ประเภท', 'ชื่อสมาชิก/กลุ่ม', 'จำนวนภาพ', 'ขนาดรวม (MB)', 'อัปโหลดล่าสุด']];
    (stats.byUploader || []).forEach(function (u) {
      rows.push(['ผู้อัปโหลด', u.name, u.count, (u.kb / 1024).toFixed(2), u.lastUpload || '-']);
    });
    (stats.byFamilyGroup || []).forEach(function (g) {
      rows.push(['กลุ่มในภาพ', g.name, g.count, (g.kb / 1024).toFixed(2), '-']);
    });
    const csvContent = '\uFEFF' + rows.map(function (r) {
      return r.map(function (cell) {
        return '"' + String(cell === null || cell === undefined ? '' : cell).replace(/"/g, '""') + '"';
      }).join(',');
    }).join('\r\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'family-archive-summary-' + new Date().toISOString().slice(0, 10) + '.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    global.AppApi.showToast('ดาวน์โหลดรายงาน CSV (UTF-8) เรียบร้อย', 'info');
  }

  global.AppDashboard = {
    render: render
  };
})(window);
