/**
 * Family Archive — Central Configuration (SSOT)
 * Standard: ANTIGRAVITY WEBAPP MASTER STANDARD v2.1
 *
 * SECURITY: Never hardcode passwords, Admin PINs, Sheet IDs, or Drive Folder IDs here.
 * Paste your deployed Google Apps Script Web App URL into GAS_URL after deploying.
 */
(function (global) {
  'use strict';

  const STORAGE_KEYS = {
    GAS_URL: 'fa_gas_url_override',
    SESSION: 'fa_session_v1',
    LAST_SEEN_UPLOAD: 'fa_last_seen_upload_at',
    LOCAL_CACHE: 'fa_photos_cache_v1',
    THEME_MODE: 'fa_theme_mode_v1'
  };

  const DEFAULT_GAS_URL = 'https://script.google.com/macros/s/AKfycbywmnLfovApTlTPnhci9I2QteiHCAdhKzfYYcZC6V-xQQQ1O8VAMSkIVWM7Co7RSQljkA/exec';

  const APP_CONFIG = {
    APP_NAME: 'Family Archive',
    APP_SUBTITLE: 'คลังภาพความทรงจำครอบครัว',
    APP_VERSION: '1.4.0',
    APP_UPDATED: '2026-12-31',
    ENV: 'PROD', // 'DEV' shows [DEV MODE] banner; 'PROD' hides banner
    REQUEST_TIMEOUT_MS: 35000,
    HEARTBEAT_INTERVAL_MS: 45000,
    MAX_IMAGE_EDGE_PX: 1600,
    IMAGE_QUALITY: 0.78,
    PAGE_SIZE: 36,
    FAMILY_GROUPS: ['ครอบครัว', 'พ่อ', 'แม่', 'ลูกชาย', 'ลูกสาว'],
    BIOME_LABELS: {
      COASTAL: 'ทะเล / ชายหาด',
      MOUNTAIN: 'ภูเขา / ธรรมชาติ',
      URBAN: 'เมือง / คาเฟ่',
      HERITAGE: 'วัด / ประวัติศาสตร์'
    },
    STORAGE_KEYS: STORAGE_KEYS,
    getGasUrl: function () {
      const override = global.localStorage ? global.localStorage.getItem(STORAGE_KEYS.GAS_URL) : '';
      return (override || DEFAULT_GAS_URL || '').trim();
    },
    setGasUrl: function (url) {
      if (global.localStorage) {
        global.localStorage.setItem(STORAGE_KEYS.GAS_URL, String(url || '').trim());
      }
    }
  };

  global.AppConfig = APP_CONFIG;
})(window);
