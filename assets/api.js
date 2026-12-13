/**
 * Family Archive — GAS API Client & Shared Utilities (api.js)
 * Standard: ANTIGRAVITY WEBAPP MASTER STANDARD v2.1
 * - Uses text/plain;charset=utf-8 to avoid GAS CORS preflight failure.
 * - Enforces >= 35s timeout, offline detection, and jittered backoff for upload queue.
 */
(function (global) {
  'use strict';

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
      return {
        ok: false,
        code: 'ERR_NO_GAS_URL',
        message: 'ยังไม่ได้ตั้งค่าลิงก์ Google Apps Script Web App URL'
      };
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return {
        ok: false,
        code: 'ERR_OFFLINE',
        message: 'อุปกรณ์ไม่ได้เชื่อมต่ออินเทอร์เน็ต กรุณาตรวจสอบสัญญาณแล้วลองใหม่'
      };
    }

    const session = getSession();
    const body = Object.assign({}, payload || {}, { action: action });
    if (session && session.token && !body.token) {
      body.token = session.token;
    }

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
      let parsed;
      try {
        parsed = JSON.parse(text);
      } catch (parseErr) {
        return {
          ok: false,
          code: 'ERR_INVALID_JSON',
          message: 'เซิร์ฟเวอร์ตอบกลับรูปแบบไม่ถูกต้อง (ตรวจสอบการ Deploy Web App: Anyone)'
        };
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

  /**
   * Uploads a single photo with automatic FIFO queue backoff retry on ERR_QUEUE_BUSY.
   */
  async function uploadPhotoWithQueueRetry(payload, onQueueWait) {
    const maxAttempts = 5;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const res = await postAction('uploadPhoto', payload, { timeoutMs: 60000 });
      if (res.ok) return res;
      if (res.code === 'ERR_QUEUE_BUSY' && attempt < maxAttempts) {
        const waitSec = Math.min(10, 2 + attempt * 1.5 + Math.random());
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
      // Ignore beacon errors on unload
    }
  }

  // Image URL Helpers with Graceful Fallback
  function getThumbUrl(fileId, width) {
    if (!fileId) return '';
    return 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(fileId) + '&sz=w' + (width || 600);
  }

  function handleImgFallback(imgEl, fileId) {
    if (!imgEl || !fileId) return;
    const step = Number(imgEl.dataset.fallbackStep || 0);
    if (step === 0) {
      imgEl.dataset.fallbackStep = '1';
      imgEl.src = 'https://lh3.googleusercontent.com/d/' + encodeURIComponent(fileId) + '=w800';
    } else if (step === 1) {
      imgEl.dataset.fallbackStep = '2';
      imgEl.src = 'https://drive.google.com/uc?export=view&id=' + encodeURIComponent(fileId);
    }
  }

  // Formatting & Security Utilities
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

  function formatDateDisplay(isoStr) {
    if (!isoStr) return '-';
    const s = String(isoStr).replace('T', ' ').slice(0, 16);
    return s;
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
    el.className = 'pointer-events-auto rounded-2xl border px-4 py-3 text-sm font-medium shadow-md transition-all ' + (
      isErr ? 'bg-red-50 border-red-300 text-red-900' :
      isWarn ? 'bg-amber-50 border-amber-300 text-amber-900' :
      'bg-light-surface-container-lowest border-light-outline-variant text-light-on-surface'
    );
    el.textContent = message;
    root.appendChild(el);
    setTimeout(function () {
      el.style.opacity = '0';
      setTimeout(function () { el.remove(); }, 250);
    }, 3800);
  }

  global.AppApi = {
    getSession: getSession,
    saveSession: saveSession,
    postAction: postAction,
    uploadPhotoWithQueueRetry: uploadPhotoWithQueueRetry,
    sendBeaconLogout: sendBeaconLogout,
    getThumbUrl: getThumbUrl,
    handleImgFallback: handleImgFallback,
    escapeHtml: escapeHtml,
    formatNumber: formatNumber,
    formatDateDisplay: formatDateDisplay,
    generateRequestId: generateRequestId,
    showToast: showToast
  };
})(window);
