/**
 * Family Archive — High-Contrast Flat Bento Dashboard (ui-dashboard.js)
 * Skills: bento-grid-ui (4-col Flat Widgets, Pure SVG Progress Rings, Source Code Pro KPIs)
 * Preserves: Real Google Drive Quota, Per-Member Stats, Chart.js, UTF-8 BOM CSV, A4 Print
 */
(function (global) {
  'use strict';

  let memberChart = null;
  let monthChart = null;

  function buildSvgRing(pct, size, strokeWidth, strokeColor, labelText) {
    const safePct = Math.max(0, Math.min(100, Number(pct) || 0));
    const r = (size - strokeWidth) / 2;
    const circ = 2 * Math.PI * r;
    const offset = circ * (1 - safePct / 100);
    return '<div class="relative inline-flex items-center justify-center shrink-0" style="width:' + size + 'px;height:' + size + 'px;">' +
      '<svg width="' + size + '" height="' + size + '" viewBox="0 0 ' + size + ' ' + size + '" style="transform:rotate(-90deg);">' +
        '<circle class="svg-ring-bg" cx="' + (size / 2) + '" cy="' + (size / 2) + '" r="' + r + '" stroke-width="' + strokeWidth + '"></circle>' +
        '<circle class="svg-ring-fg" cx="' + (size / 2) + '" cy="' + (size / 2) + '" r="' + r + '" stroke-width="' + strokeWidth + '" stroke="' + strokeColor + '" stroke-dasharray="' + circ.toFixed(1) + '" stroke-dashoffset="' + offset.toFixed(1) + '"></circle>' +
      '</svg>' +
      '<span class="kpi-num absolute font-bold" style="font-size:' + (size >= 84 ? '15px' : '11px') + ';">' + labelText + '</span>' +
    '</div>';
  }

  async function render() {
    const root = document.getElementById('view-dashboard');
    if (!root) return;

    root.innerHTML =
      '<div class="bento-grid">' +
        '<div class="bento-card dark bento-span-2 min-h-40 justify-center"><p class="text-sm text-slate-300">กำลังโหลดสรุปความจุ Google Drive และสถิติรายบุคคล...</p></div>' +
        '<div class="bento-card light min-h-40 justify-center"><div class="h-6 w-24 rounded-full bento-soft-box"></div></div>' +
        '<div class="bento-card light min-h-40 justify-center"><div class="h-6 w-24 rounded-full bento-soft-box"></div></div>' +
      '</div>';

    const res = await global.AppApi.postAction('getDashboardStats', {});
    if (!res.ok || !res.data) {
      root.innerHTML =
        '<div class="bento-card light items-center text-center gap-3 py-8">' +
          '<p class="text-sm font-bold text-red-600">[' + global.AppApi.escapeHtml(res.code || 'ERR') + '] ' + global.AppApi.escapeHtml(res.message || 'ไม่สามารถโหลดข้อมูล Dashboard ได้') + '</p>' +
          '<button id="btn-dash-retry" type="button" class="touch-target px-6 py-2.5 rounded-full bg-bento-coral text-white text-sm font-bold">ลองใหม่อีกครั้ง</button>' +
        '</div>';
      const retryBtn = document.getElementById('btn-dash-retry');
      if (retryBtn) retryBtn.addEventListener('click', render);
      return;
    }

    drawDashboard(root, res.data);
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
    const ringColor = quotaWarning ? '#FF5A45' : '#22C55E';
    const uploaders = (stats.byUploader || []).slice().sort(function (a, b) { return b.count - a.count; });
    const groups = (stats.byFamilyGroup || []).slice().sort(function (a, b) { return b.count - a.count; });
    const session = global.AppApi.getSession();
    const memberColors = ['#FF5A45', '#22C55E', '#6360E8', '#F59E0B', '#06B6D4'];

    root.innerHTML =
      // Top Pill Action Header
      '<div class="flex flex-wrap items-center justify-between gap-3 px-1">' +
        '<div>' +
          '<span class="text-xs font-bold text-bento-coral uppercase tracking-wider">STORAGE &amp; FAMILY ANALYTICS</span>' +
          '<h1 class="text-fluid-h1 font-bold">แดชบอร์ดปริมาณภาพและความจุระบบ</h1>' +
        '</div>' +
        '<div class="flex flex-wrap items-center gap-2">' +
          '<button id="btn-dash-refresh" type="button" class="bento-chip bento-surface-pill inline-flex items-center gap-1.5 text-xs"><i data-lucide="refresh-cw" class="w-4 h-4 text-bento-green"></i><span>รีเฟรช</span></button>' +
          '<button id="btn-dash-csv" type="button" class="bento-chip bento-surface-pill inline-flex items-center gap-1.5 text-xs"><i data-lucide="download" class="w-4 h-4 text-bento-indigo"></i><span>ส่งออก CSV</span></button>' +
          '<button id="btn-dash-print" type="button" class="bento-chip bento-chip-accent inline-flex items-center gap-1.5 text-xs"><i data-lucide="printer" class="w-4 h-4"></i><span>พิมพ์สรุป A4</span></button>' +
        '</div>' +
      '</div>' +

      // ROW 1: 4-Column High-Contrast Bento KPI Grid
      '<section class="bento-grid">' +
        // Carbon Dark Drive Storage Hero Widget (span-2) with Pure SVG Progress Ring
        '<div class="bento-card dark bento-span-2 !flex-row flex-wrap sm:flex-nowrap items-center justify-between gap-5">' +
          '<div class="flex flex-col gap-2 min-w-0">' +
            '<span class="text-xs font-bold uppercase tracking-wider text-slate-400">GOOGLE DRIVE QUOTA</span>' +
            '<p class="kpi-num text-3xl font-bold text-white">' +
              (quota.limitMb > 0 ? (fmt(usedGb, 2) + ' <span class="text-base text-slate-400 font-medium">/ ' + fmt(limitGb, 1) + ' GB</span>') : (fmt(usedGb, 2) + ' GB')) +
            '</p>' +
            '<p class="text-xs ' + (quotaWarning ? 'text-bento-coral font-bold' : 'text-slate-300') + '">' +
              (quota.limitMb > 0 ? ('ใช้งานไปแล้ว ' + fmt(quotaPct, 1) + '%' + (quotaWarning ? ' · ใกล้เต็ม!' : ' · พื้นที่พร้อมใช้งาน')) : 'พื้นที่ Google Drive ทั้งบัญชี') +
            '</p>' +
            (totals.archivedCount > 0 && session && session.role === 'ADMIN'
              ? '<button id="btn-dash-open-trash" type="button" class="touch-target mt-1 w-fit px-4 py-1.5 rounded-full bg-bento-coral text-white text-xs font-bold">ถังขยะ ' + fmt(totals.archivedCount) + ' ภาพ (' + fmt(totals.archivedMb, 2) + ' MB) →</button>'
              : '') +
          '</div>' +
          buildSvgRing(quotaPct, 96, 10, ringColor, fmt(quotaPct, 0) + '%') +
        '</div>' +

        // Light KPI: Total Active Photos
        '<div class="bento-card light gap-3">' +
          '<div class="flex items-center justify-between">' +
            '<span class="text-xs font-bold bento-muted uppercase">ภาพทั้งหมด</span>' +
            '<span class="w-9 h-9 rounded-full bento-soft-box inline-flex items-center justify-center text-bento-coral"><i data-lucide="images" class="w-4 h-4"></i></span>' +
          '</div>' +
          '<div>' +
            '<p class="kpi-num text-3xl font-bold">' + fmt(totals.activeCount) + '</p>' +
            '<p class="text-xs bento-muted mt-1">ในถังขยะ <span class="kpi-num font-semibold">' + fmt(totals.archivedCount) + '</span> ภาพ (' + fmt(totals.archivedMb, 2) + ' MB)</p>' +
          '</div>' +
        '</div>' +

        // Light KPI: App Storage & Online Queue
        '<div class="bento-card light gap-3">' +
          '<div class="flex items-center justify-between">' +
            '<span class="text-xs font-bold bento-muted uppercase">ความจุแอป &amp; ออนไลน์</span>' +
            '<span class="w-9 h-9 rounded-full bento-soft-box inline-flex items-center justify-center text-bento-green"><i data-lucide="hard-drive" class="w-4 h-4"></i></span>' +
          '</div>' +
          '<div>' +
            '<p class="kpi-num text-3xl font-bold">' + fmt(totals.activeMb, 2) + ' <span class="text-sm font-semibold bento-muted">MB</span></p>' +
            '<p class="text-xs bento-muted mt-1">ออนไลน์ <span class="kpi-num font-bold text-bento-green">' + fmt(Math.max(1, presence.onlineCount)) + '</span> คน · ' +
              (queue.count > 0 ? ('คิว: ' + esc(queue.activeActor)) : 'คิวอัปโหลดว่าง') + '</p>' +
          '</div>' +
        '</div>' +
      '</section>' +

      // ROW 2: Per-Uploader (with SVG rings) & Per-Family Group
      '<section class="bento-grid">' +
        '<div class="bento-card light bento-span-2 gap-3">' +
          '<div class="flex items-center justify-between">' +
            '<h2 class="text-base font-bold">สรุปตามผู้อัปโหลด (รายคน)</h2>' +
            '<span class="kpi-num text-xs bento-muted">' + uploaders.length + ' USERS</span>' +
          '</div>' +
          (uploaders.length ? (
            '<div class="flex flex-col gap-2.5">' +
              uploaders.map(function (u, i) {
                const share = totals.activeCount ? Math.round((u.count / totals.activeCount) * 100) : 0;
                const col = memberColors[i % memberColors.length];
                return '<div class="bento-soft-box p-3 flex items-center justify-between gap-3">' +
                  '<div class="flex items-center gap-3 min-w-0">' +
                    buildSvgRing(share, 48, 5, col, share + '%') +
                    '<div class="min-w-0">' +
                      '<p class="font-bold text-sm truncate">' + esc(u.name) + '</p>' +
                      '<p class="text-[11px] bento-muted truncate">ล่าสุด: ' + esc(global.AppApi.formatDateDisplay(u.lastUpload)) + '</p>' +
                    '</div>' +
                  '</div>' +
                  '<div class="text-right shrink-0">' +
                    '<p class="kpi-num font-bold text-sm">' + fmt(u.count) + ' ภาพ</p>' +
                    '<p class="kpi-num text-xs bento-muted">' + fmt(u.kb / 1024, 2) + ' MB</p>' +
                  '</div>' +
                '</div>';
              }).join('') +
            '</div>'
          ) : '<p class="text-xs bento-muted py-6 text-center">ยังไม่มีข้อมูลการอัปโหลด</p>') +
        '</div>' +

        '<div class="bento-card light bento-span-2 gap-3">' +
          '<div class="flex items-center justify-between">' +
            '<h2 class="text-base font-bold">สรุปตามกลุ่มสมาชิกในภาพ (พ่อ · แม่ · ลูกชาย · ลูกสาว)</h2>' +
            '<span class="kpi-num text-xs bento-muted">' + groups.length + ' GROUPS</span>' +
          '</div>' +
          (groups.length ? (
            '<div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">' +
              groups.map(function (g, i) {
                const col = memberColors[(i + 1) % memberColors.length];
                return '<div class="bento-soft-box p-3.5 flex flex-col justify-between gap-2">' +
                  '<div class="flex items-center justify-between">' +
                    '<span class="font-bold text-sm">' + esc(g.name) + '</span>' +
                    '<span class="w-2.5 h-2.5 rounded-full" style="background:' + col + ';"></span>' +
                  '</div>' +
                  '<div class="flex items-baseline justify-between">' +
                    '<span class="kpi-num text-xl font-bold">' + fmt(g.count) + ' <span class="text-xs font-normal bento-muted">ภาพ</span></span>' +
                    '<span class="kpi-num text-xs bento-muted">' + fmt(g.kb / 1024, 2) + ' MB</span>' +
                  '</div>' +
                '</div>';
              }).join('') +
            '</div>'
          ) : '<p class="text-xs bento-muted py-6 text-center">ยังไม่มีข้อมูลกลุ่มสมาชิก</p>') +
        '</div>' +
      '</section>' +

      // ROW 3: Chart.js High-Contrast Bento Widgets
      '<section class="bento-grid">' +
        '<div class="bento-card light bento-span-2 gap-3">' +
          '<h2 class="text-base font-bold">กราฟจำนวนภาพแยกตามผู้อัปโหลด</h2>' +
          '<div class="h-64"><canvas id="chart-by-member"></canvas></div>' +
        '</div>' +
        '<div class="bento-card light bento-span-2 gap-3">' +
          '<h2 class="text-base font-bold">สถิติการถ่ายภาพรายเดือน</h2>' +
          '<div class="h-64"><canvas id="chart-by-month"></canvas></div>' +
        '</div>' +
      '</section>';

    bindDashboardEvents(stats);
    renderCharts(uploaders, stats.byMonth || {});
    if (global.lucide) global.lucide.createIcons();
  }

  function renderCharts(uploaders, byMonth) {
    if (!global.Chart) return;
    if (memberChart) { memberChart.destroy(); memberChart = null; }
    if (monthChart) { monthChart.destroy(); monthChart = null; }

    const isDark = document.documentElement.classList.contains('dark');
    const tickColor = isDark ? '#9CA3B5' : '#525866';
    const gridColor = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(20,22,31,0.06)';
    const palette = ['#111217', '#FF5A45', '#22C55E', '#6360E8', '#F59E0B', '#06B6D4'];

    const c1 = document.getElementById('chart-by-member');
    if (c1 && uploaders.length) {
      memberChart = new global.Chart(c1, {
        type: 'bar',
        data: {
          labels: uploaders.map(function (u) { return u.name; }),
          datasets: [{
            label: 'จำนวนภาพ',
            data: uploaders.map(function (u) { return u.count; }),
            backgroundColor: uploaders.map(function (_, i) { return isDark && i === 0 ? '#6360E8' : palette[i % palette.length]; }),
            borderRadius: 12
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            x: { ticks: { color: tickColor }, grid: { display: false } },
            y: { ticks: { color: tickColor }, grid: { color: gridColor } }
          }
        }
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
            backgroundColor: '#FF5A45',
            borderRadius: 12
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            x: { ticks: { color: tickColor }, grid: { display: false } },
            y: { ticks: { color: tickColor }, grid: { color: gridColor } }
          }
        }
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
        const s = String(cell === null || cell === undefined ? '' : cell).replace(/\r/g, '');
        const safe = /^[=+\-@\t]/.test(s) ? "'" + s : s;
        return '"' + safe.replace(/"/g, '""') + '"';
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
