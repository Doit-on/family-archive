/**
 * Family Archive — GAS API Client & Shared Utilities (api.js)
 * Standard: ANTIGRAVITY WEBAPP MASTER STANDARD v2.2.10
 * - text/plain;charset=utf-8 CORS-safe POST, 35s timeout, jittered backoff retry
 * - Smart Drive Image Fallback (lh3 CDN + timed HEIC retry, zero broken uc?export=view)
 * - Numeric Epoch Timestamp Parser & Bangkok Local Formatter (fixes sort & 7h drift)
 */
(function (global) {
  'use strict';

  const PLACEHOLDER_SVG = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">' +
    '<rect width="400" height="300" fill="#E6EAF2"/>' +
    '<text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="#525866" font-family="sans-serif" font-size="14">กำลังเตรียมภาพจาก Drive...</text>' +
    '</svg>'
  );

  function getSession() {
    try {
      const raw = global.localStorage.getItem(global.AppConfig.STORAGE_KEYS.SESSION);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function saveSession(session) {
    if (session) {
      global.localStorage.setItem(global.AppConfig.STORAGE_KEYS.SESSION, JSON.stringify(session));
    } else {
      global.localStorage.removeItem(global.AppConfig.STORAGE_KEYS.SESSION);
    }
  }

  async function postAction(action, payload, options) {
    const opts = options || {};
    const gasUrl = global.AppConfig.getGasUrl();
    if (!gasUrl) {
      return { ok: false, code: 'ERR_NO_GAS_URL', message: 'ยังไม่ได้ตั้งค่าลิงก์ Google Apps Script Web App URL' };
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { ok: false, code: 'ERR_OFFLINE', message: 'อุปกรณ์ไม่ได้เชื่อมต่ออินเทอร์เน็ต กรุณาตรวจสอบสัญญาณแล้วลองใหม่' };
    }

    const session = getSession();
    const body = Object.assign({}, payload || {}, { action: action });
    if (session && session.token && !body.token) body.token = session.token;

    const controller = new AbortController();
    const timeoutMs = opts.timeoutMs || global.AppConfig.REQUEST_TIMEOUT_MS;
    const timer = setTimeout(function () { controller.abort(); }, timeoutMs);

    try {
      const res = await fetch(gasUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(body),
        redirect: 'follow',
        signal: controller.signal
      });
      clearTimeout(timer);

      const text = await res.text();
      if (text && text.indexOf('accounts.google.com') > -1) {
        return { ok: false, code: 'ERR_GAS_ACCESS_DENIED', message: 'GAS ยังไม่ได้ตั้งสิทธิ์ Who has access: Anyone' };
      }

      let parsed;
      try {
        parsed = JSON.parse(text);
      } catch (parseErr) {
        return { ok: false, code: 'ERR_INVALID_JSON', message: 'เซิร์ฟเวอร์ตอบกลับรูปแบบไม่ถูกต้อง (ตรวจสอบการ Deploy Web App: Anyone)' };
      }

      if (parsed && parsed.meta && parsed.meta.appVersion && global.AppGuard) {
        global.AppGuard.checkVersion(parsed.meta.appVersion);
      }
      if (parsed && parsed.code === 'ERR_AUTH_REQUIRED' && !opts.skipAuthRedirect && global.AppMain) {
        global.AppMain.handleSessionExpired();
      }
      return parsed;
    } catch (err) {
      clearTimeout(timer);
      const isAbort = err && err.name === 'AbortError';
      return {
        ok: false,
        code: isAbort ? 'ERR_TIMEOUT' : 'ERR_NETWORK',
        message: isAbort
          ? 'การเชื่อมต่อใช้เวลานานเกินกำหนด (GAS Cold Start) กรุณากดลองอีกครั้ง'
          : 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาตรวจสอบอินเทอร์เน็ตหรือ URL'
      };
    }
  }

  async function uploadPhotoWithQueueRetry(payload, onQueueWait) {
    const maxAttempts = 5;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const res = await postAction('uploadPhoto', payload, { timeoutMs: 65000 });
      if (res.ok) return res;
      if ((res.code === 'ERR_QUEUE_BUSY' || res.code === 'ERR_TIMEOUT') && attempt < maxAttempts) {
        const waitSec = Math.min(8, 1.5 + attempt * 1.2 + Math.random());
        if (typeof onQueueWait === 'function') {
          onQueueWait(attempt, Math.ceil(waitSec), (res.data && res.data.queueInfo) || null);
        }
        await new Promise(function (resolve) { setTimeout(resolve, waitSec * 1000); });
        continue;
      }
      return res;
    }
    return { ok: false, code: 'ERR_QUEUE_BUSY', message: 'คิวอัปโหลดหนาแน่น กรุณากดลองใหม่อีกครั้ง' };
  }

  function sendBeaconLogout() {
    const gasUrl = global.AppConfig.getGasUrl();
    const session = getSession();
    if (!gasUrl || !session || !session.token || !navigator.sendBeacon) return;
    try {
      const blob = new Blob([JSON.stringify({ action: 'logout', token: session.token })], {
        type: 'text/plain;charset=utf-8'
      });
      navigator.sendBeacon(gasUrl, blob);
    } catch (e) {
      // Ignore unload beacon errors
    }
  }

  // Fast Drive Image URL + Resilient Multi-Stage Fallback (No broken uc?export=view)
  function getThumbUrl(fileId, width) {
    if (!fileId) return PLACEHOLDER_SVG;
    return 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(fileId) + '&sz=w' + (width || 600);
  }

  function getLh3Url(fileId, width) {
    if (!fileId) return PLACEHOLDER_SVG;
    return 'https://lh3.googleusercontent.com/d/' + encodeURIComponent(fileId) + '=w' + (width || 1000);
  }

  function handleImgFallback(imgEl, fileId, width) {
    if (!imgEl || !fileId) return;
    const step = Number(imgEl.dataset.fallbackStep || 0);
    const w = width || 1000;
    if (step === 0) {
      imgEl.dataset.fallbackStep = '1';
      imgEl.src = getLh3Url(fileId, w);
    } else if (step === 1) {
      imgEl.dataset.fallbackStep = '2';
      // Timed retry for freshly uploaded .heic / .tiff while Drive generates thumbnail
      setTimeout(function () {
        if (imgEl && imgEl.isConnected) {
          imgEl.src = getThumbUrl(fileId, w) + '&t=' + Date.now();
        }
      }, 1800);
    } else {
      imgEl.dataset.fallbackStep = '3';
      imgEl.onerror = null;
      imgEl.src = PLACEHOLDER_SVG;
    }
  }

  // Numeric Epoch Timestamp Parser (fixes UTC 'Z' vs '+07:00' vs 'YYYY-MM-DD HH:mm' sort drift)
  function parseTimestampMs(val) {
    if (!val) return 0;
    if (typeof val === 'number') return val;
    let s = String(val).trim();
    if (!s) return 0;
    // Handle DD/MM/YYYY or DD/MM/YYYY HH:mm
    const dmy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
    if (dmy) {
      s = dmy[3] + '-' + dmy[2].padStart(2, '0') + '-' + dmy[1].padStart(2, '0') + 'T' +
        (dmy[4] || '00').padStart(2, '0') + ':' + (dmy[5] || '00') + ':' + (dmy[6] || '00') + '+07:00';
    } else if (/^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}/.test(s)) {
      s = s.replace(' ', 'T');
      if (!/[Z+-]\d{2}:?\d{2}$/.test(s)) s += '+07:00';
    } else if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
      s += 'T00:00:00+07:00';
    } else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(s)) {
      s += '+07:00';
    }
    const ms = Date.parse(s);
    return isNaN(ms) ? 0 : ms;
  }

  function formatDateDisplay(isoStr) {
    const ms = parseTimestampMs(isoStr);
    if (!ms) return isoStr ? String(isoStr).slice(0, 16) : '-';
    // Format consistently in Asia/Bangkok (+07:00)
    const d = new Date(ms + 7 * 3600 * 1000);
    const pad = function (n) { return String(n).padStart(2, '0'); };
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()) +
      ' ' + pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes());
  }

  function toDatetimeLocalValue(isoStr) {
    const ms = parseTimestampMs(isoStr);
    if (!ms) return '';
    const d = new Date(ms + 7 * 3600 * 1000);
    const pad = function (n) { return String(n).padStart(2, '0'); };
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()) +
      'T' + pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes());
  }

  function escapeHtml(str) {
    return String(str === null || str === undefined ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatNumber(num, decimals) {
    const n = Number(num) || 0;
    return n.toLocaleString('en-US', {
      minimumFractionDigits: decimals || 0,
      maximumFractionDigits: decimals || 0
    });
  }

  function generateRequestId() {
    if (global.crypto && typeof global.crypto.randomUUID === 'function') {
      return 'REQ_' + global.crypto.randomUUID();
    }
    return 'REQ_' + Date.now() + '_' + Math.random().toString(36).slice(2, 10);
  }

  function showToast(message, type) {
    const root = document.getElementById('toast-root');
    if (!root) return;
    const isErr = type === 'error';
    const isWarn = type === 'warn';
    const el = document.createElement('div');
    el.className = 'pointer-events-auto rounded-2xl px-4 py-3 text-sm font-semibold shadow-md transition-all ' + (
      isErr ? 'bg-red-600 text-white' :
      isWarn ? 'bg-amber-500 text-white' :
      'bg-bento-dark text-white'
    );
    el.textContent = message;
    root.appendChild(el);
    setTimeout(function () {
      el.style.opacity = '0';
      setTimeout(function () { el.remove(); }, 250);
    }, 3600);
  }

  global.AppApi = {
    getSession: getSession,
    saveSession: saveSession,
    postAction: postAction,
    uploadPhotoWithQueueRetry: uploadPhotoWithQueueRetry,
    sendBeaconLogout: sendBeaconLogout,
    getThumbUrl: getThumbUrl,
    getLh3Url: getLh3Url,
    handleImgFallback: handleImgFallback,
    parseTimestampMs: parseTimestampMs,
    formatDateDisplay: formatDateDisplay,
    toDatetimeLocalValue: toDatetimeLocalValue,
    escapeHtml: escapeHtml,
    formatNumber: formatNumber,
    generateRequestId: generateRequestId,
    showToast: showToast
  };
})(window);
