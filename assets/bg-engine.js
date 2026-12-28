/**
 * Family Archive — GPS Map Backdrop & Vibrant Biome Color Engine (bg-engine.js)
 * Phase 2 Module — ANTIGRAVITY WEBAPP MASTER STANDARD v2.1
 * - Pure Vanilla JS Web Mercator Slippy Map Tile grid (CartoDB Voyager Pastel Tiles, zero JS library)
 * - Vibrant Biome Gradient Mesh blended with photo dominant_color
 * - Built-in Thai provinces + global travel cities coordinate fallback when EXIF GPS is absent
 */
(function (global) {
  'use strict';

  const MODE_KEY = 'fa_bg_mode_v1';
  const MODES = ['MAP_VIVID', 'COLOR_ONLY', 'MINIMAL'];
  const MODE_LABELS = {
    MAP_VIVID: 'พื้นหลัง: แผนที่+สีสัน',
    COLOR_ONLY: 'พื้นหลัง: สีสันล้วน',
    MINIMAL: 'พื้นหลัง: เรียบง่าย'
  };

  const BIOME_PALETTES = {
    COASTAL: ['#0EA5E9', '#14B8A6', '#F59E0B'],
    MOUNTAIN: ['#10B981', '#059669', '#D97706'],
    URBAN: ['#C16B27', '#6366F1', '#EC4899'],
    HERITAGE: ['#B45309', '#D97706', '#DC2626']
  };

  // Fallback city coordinates (Thailand major provinces + popular global destinations)
  const CITY_COORDS = [
    { keys: ['เชียงใหม่', 'chiang mai', 'ดอยสุเทพ', 'นิมมาน'], lat: 18.7883, lng: 98.9853, label: 'เชียงใหม่' },
    { keys: ['เชียงราย', 'chiang rai', 'ดอยตุง'], lat: 19.9105, lng: 99.8406, label: 'เชียงราย' },
    { keys: ['กรุงเทพ', 'bangkok', 'เจ้าพระยา', 'เยาวราช'], lat: 13.7563, lng: 100.5018, label: 'กรุงเทพฯ' },
    { keys: ['ภูเก็ต', 'phuket', 'ป่าตอง'], lat: 7.8804, lng: 98.3923, label: 'ภูเก็ต' },
    { keys: ['กระบี่', 'krabi', 'อ่าวนาง', 'พีพี'], lat: 8.0863, lng: 98.9063, label: 'กระบี่' },
    { keys: ['พังงา', 'phang nga', 'เขาหลัก', 'สิมิลัน'], lat: 8.4501, lng: 98.5255, label: 'พังงา' },
    { keys: ['สมุย', 'สุราษฎร์', 'samui', 'surat thani'], lat: 9.5120, lng: 100.0136, label: 'เกาะสมุย / สุราษฎร์ฯ' },
    { keys: ['ชลบุรี', 'พัทยา', 'บางแสน', 'chonburi', 'pattaya'], lat: 12.9236, lng: 100.8825, label: 'พัทยา / ชลบุรี' },
    { keys: ['หัวหิน', 'ประจวบ', 'hua hin', 'prachuap'], lat: 12.5684, lng: 99.9577, label: 'หัวหิน' },
    { keys: ['เพชรบุรี', 'ชะอำ', 'phetchaburi'], lat: 13.1119, lng: 99.9398, label: 'เพชรบุรี / ชะอำ' },
    { keys: ['กาญจนบุรี', 'kanchanaburi'], lat: 14.0227, lng: 99.5328, label: 'กาญจนบุรี' },
    { keys: ['อยุธยา', 'ayutthaya'], lat: 14.3532, lng: 100.5684, label: 'พระนครศรีอยุธยา' },
    { keys: ['สุโขทัย', 'sukhothai'], lat: 17.0078, lng: 99.8265, label: 'สุโขทัย' },
    { keys: ['น่าน', 'nan', 'ปัว'], lat: 18.7756, lng: 100.7730, label: 'น่าน' },
    { keys: ['แม่ฮ่องสอน', 'ปาย', 'mae hong son', 'pai'], lat: 19.3020, lng: 97.9654, label: 'แม่ฮ่องสอน / ปาย' },
    { keys: ['ลำปาง', 'lampang'], lat: 18.2888, lng: 99.4909, label: 'ลำปาง' },
    { keys: ['ขอนแก่น', 'khon kaen'], lat: 16.4322, lng: 102.8236, label: 'ขอนแก่น' },
    { keys: ['โคราช', 'นครราชสีมา', 'เขาใหญ่', 'khao yai', 'korat'], lat: 14.4390, lng: 101.3724, label: 'เขาใหญ่ / โคราช' },
    { keys: ['อุดรธานี', 'udon thani'], lat: 17.4138, lng: 102.7872, label: 'อุดรธานี' },
    { keys: ['อุบลราชธานี', 'ubon'], lat: 15.2287, lng: 104.8564, label: 'อุบลราชธานี' },
    { keys: ['เลย', 'เชียงคาน', 'loei'], lat: 17.8950, lng: 101.6540, label: 'เชียงคาน / เลย' },
    { keys: ['ระยอง', 'เสม็ด', 'rayong'], lat: 12.6814, lng: 101.2816, label: 'ระยอง' },
    { keys: ['ตราด', 'เกาะช้าง', 'เกาะกูด', 'trat'], lat: 12.0470, lng: 102.3330, label: 'เกาะช้าง / ตราด' },
    { keys: ['สงขลา', 'หาดใหญ่', 'hat yai', 'songkhla'], lat: 7.0086, lng: 100.4747, label: 'หาดใหญ่ / สงขลา' },
    { keys: ['ตรัง', 'trang'], lat: 7.5563, lng: 99.6114, label: 'ตรัง' },
    { keys: ['นครศรีธรรมราช', 'nakhon si'], lat: 8.4304, lng: 99.9631, label: 'นครศรีธรรมราช' },
    { keys: ['โตเกียว', 'tokyo', 'shibuya', 'shinjuku', 'asakusa'], lat: 35.6762, lng: 139.6503, label: 'Tokyo, Japan' },
    { keys: ['โอซาก้า', 'osaka', 'dotonbori'], lat: 34.6937, lng: 135.5023, label: 'Osaka, Japan' },
    { keys: ['เกียวโต', 'kyoto'], lat: 35.0116, lng: 135.7681, label: 'Kyoto, Japan' },
    { keys: ['ฮอกไกโด', 'ซัปโปโร', 'hokkaido', 'sapporo'], lat: 43.0618, lng: 141.3545, label: 'Sapporo, Japan' },
    { keys: ['ฟุกุโอกะ', 'fukuoka'], lat: 33.5902, lng: 130.4017, label: 'Fukuoka, Japan' },
    { keys: ['ฟูจิ', 'คาวากุจิโกะ', 'fuji', 'kawaguchiko'], lat: 35.5171, lng: 138.7518, label: 'Mt. Fuji, Japan' },
    { keys: ['โซล', 'เกาหลี', 'seoul', 'korea'], lat: 37.5665, lng: 126.9780, label: 'Seoul, South Korea' },
    { keys: ['ปูซาน', 'busan'], lat: 35.1796, lng: 129.0756, label: 'Busan, South Korea' },
    { keys: ['ไทเป', 'ไต้หวัน', 'taipei', 'taiwan'], lat: 25.0330, lng: 121.5654, label: 'Taipei, Taiwan' },
    { keys: ['สิงคโปร์', 'singapore'], lat: 1.3521, lng: 103.8198, label: 'Singapore' },
    { keys: ['ฮ่องกง', 'hong kong'], lat: 22.3193, lng: 114.1694, label: 'Hong Kong' },
    { keys: ['ปารีส', 'paris', 'france'], lat: 48.8566, lng: 2.3522, label: 'Paris, France' },
    { keys: ['ลอนดอน', 'london'], lat: 51.5074, lng: -0.1278, label: 'London, UK' },
    { keys: ['สวิต', 'ซูริก', 'zurich', 'interlaken', 'switzerland'], lat: 46.6863, lng: 7.8632, label: 'Switzerland' },
    { keys: ['โรม', 'อิตาลี', 'rome', 'italy'], lat: 41.9028, lng: 12.4964, label: 'Rome, Italy' },
    { keys: ['ไอซ์แลนด์', 'reykjavik', 'iceland'], lat: 64.1466, lng: -21.9426, label: 'Reykjavik, Iceland' },
    { keys: ['ซิดนีย์', 'sydney', 'australia'], lat: -33.8688, lng: 151.2093, label: 'Sydney, Australia' },
    { keys: ['เวียดนาม', 'ฮานอย', 'ดานัง', 'hanoi', 'da nang'], lat: 16.0544, lng: 108.2022, label: 'Vietnam' },
    { keys: ['บาหลี', 'bali'], lat: -8.4095, lng: 115.1889, label: 'Bali, Indonesia' },
    { keys: ['นนทบุรี', 'nonthaburi'], lat: 13.8621, lng: 100.5144, label: 'นนทบุรี' },
    { keys: ['ปทุมธานี', 'pathum thani'], lat: 14.0208, lng: 100.5250, label: 'ปทุมธานี' },
    { keys: ['สมุทรปราการ', 'samut prakan'], lat: 13.5991, lng: 100.5998, label: 'สมุทรปราการ' },
    { keys: ['นครปฐม', 'nakhon pathom'], lat: 13.8199, lng: 100.0622, label: 'นครปฐม' },
    { keys: ['ราชบุรี', 'สวนผึ้ง', 'ratchaburi'], lat: 13.5283, lng: 99.8134, label: 'ราชบุรี' },
    { keys: ['สุพรรณบุรี', 'suphan buri'], lat: 14.4745, lng: 100.1177, label: 'สุพรรณบุรี' },
    { keys: ['สระบุรี', 'saraburi'], lat: 14.5289, lng: 100.9101, label: 'สระบุรี' },
    { keys: ['นครนายก', 'nakhon nayok'], lat: 14.2069, lng: 101.2131, label: 'นครนายก' },
    { keys: ['ลพบุรี', 'lopburi'], lat: 14.7995, lng: 100.6534, label: 'ลพบุรี' },
    { keys: ['พิษณุโลก', 'phitsanulok'], lat: 16.8211, lng: 100.2659, label: 'พิษณุโลก' },
    { keys: ['เพชรบูรณ์', 'เขาค้อ', 'ภูทับเบิก', 'phetchabun'], lat: 16.4190, lng: 101.1591, label: 'เพชรบูรณ์ / เขาค้อ' },
    { keys: ['ตาก', 'แม่สอด', 'tak'], lat: 16.8840, lng: 99.1259, label: 'ตาก' },
    { keys: ['แพร่', 'phrae'], lat: 18.1446, lng: 100.1403, label: 'แพร่' },
    { keys: ['พะเยา', 'phayao'], lat: 19.1665, lng: 99.9019, label: 'พะเยา' },
    { keys: ['ลำพูน', 'lamphun'], lat: 18.5745, lng: 99.0087, label: 'ลำพูน' },
    { keys: ['นครสวรรค์', 'nakhon sawan'], lat: 15.7030, lng: 100.1372, label: 'นครสวรรค์' },
    { keys: ['บุรีรัมย์', 'buriram'], lat: 14.9930, lng: 103.1029, label: 'บุรีรัมย์' },
    { keys: ['สุรินทร์', 'surin'], lat: 14.8829, lng: 103.4937, label: 'สุรินทร์' },
    { keys: ['สกลนคร', 'sakon nakhon'], lat: 17.1546, lng: 104.1348, label: 'สกลนคร' },
    { keys: ['นครพนม', 'nakhon phanom'], lat: 17.3920, lng: 104.7695, label: 'นครพนม' },
    { keys: ['หนองคาย', 'nong khai'], lat: 17.8783, lng: 102.7420, label: 'หนองคาย' },
    { keys: ['จันทบุรี', 'chanthaburi'], lat: 12.6114, lng: 102.1039, label: 'จันทบุรี' },
    { keys: ['ฉะเชิงเทรา', 'chachoengsao'], lat: 13.6904, lng: 101.0780, label: 'ฉะเชิงเทรา' },
    { keys: ['ชุมพร', 'chumphon'], lat: 10.4930, lng: 99.1800, label: 'ชุมพร' },
    { keys: ['ระนอง', 'ranong'], lat: 9.9529, lng: 98.6085, label: 'ระนอง' },
    { keys: ['สตูล', 'หลีเป๊ะ', 'satun', 'lipe'], lat: 6.6238, lng: 100.0674, label: 'สตูล / หลีเป๊ะ' },
    { keys: ['พัทลุง', 'phatthalung'], lat: 7.6167, lng: 100.0740, label: 'พัทลุง' }
  ];

  const DEFAULT_OVERVIEW_COORDS = {
    lat: 13.7563,
    lng: 100.5018,
    label: 'แผนที่ประเทศไทย',
    exact: false,
    zoomOverride: 6
  };

  let currentMode = (global.localStorage && global.localStorage.getItem(MODE_KEY)) || 'MAP_VIVID';
  if (MODES.indexOf(currentMode) === -1) currentMode = 'MAP_VIVID';
  let lastPhoto = null;
  let lastTileKey = '';
  let hoverDebounce = null;

  function getMode() {
    return currentMode;
  }

  function getModeLabel() {
    return MODE_LABELS[currentMode] || MODE_LABELS.MAP_VIVID;
  }

  function cycleMode() {
    const idx = (MODES.indexOf(currentMode) + 1) % MODES.length;
    currentMode = MODES[idx];
    if (global.localStorage) global.localStorage.setItem(MODE_KEY, currentMode);
    syncModeButtonUI();
    if (lastPhoto) applyPhotoBackdrop(lastPhoto, true);
    else applyVibrantMesh('#C16B27', 'URBAN');
    return currentMode;
  }

  function syncModeButtonUI() {
    const lbl = document.getElementById('bg-mode-label');
    if (lbl) lbl.textContent = getModeLabel();
  }

  function resolveCoords(photo) {
    if (!photo) return null;
    const lat = Number(photo.latitude);
    const lng = Number(photo.longitude);
    if (photo.latitude !== '' && photo.longitude !== '' && !isNaN(lat) && !isNaN(lng) && (lat !== 0 || lng !== 0)) {
      return {
        lat: lat,
        lng: lng,
        label: photo.province_or_city || photo.place_name || photo.country || 'พิกัด GPS',
        exact: true
      };
    }

    const haystack = [photo.province_or_city, photo.place_name, photo.trip_name, photo.country, photo.caption]
      .filter(Boolean).join(' ').toLowerCase();
    if (!haystack) return null;

    for (let i = 0; i < CITY_COORDS.length; i++) {
      const c = CITY_COORDS[i];
      for (let j = 0; j < c.keys.length; j++) {
        if (haystack.indexOf(c.keys[j]) > -1) {
          return { lat: c.lat, lng: c.lng, label: photo.province_or_city || c.label, exact: false };
        }
      }
    }
    return null;
  }

  function latLngToTile(lat, lng, zoom) {
    const n = Math.pow(2, zoom);
    const xFloat = ((lng + 180) / 360) * n;
    const latRad = (lat * Math.PI) / 180;
    const yFloat = (1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2 * n;
    return {
      x: Math.floor(xFloat),
      y: Math.floor(yFloat),
      fracX: xFloat - Math.floor(xFloat),
      fracY: yFloat - Math.floor(yFloat)
    };
  }

  function renderMapTiles(coords) {
    const wrap = document.getElementById('ambient-map-wrap');
    const grid = document.getElementById('ambient-map-grid');
    const badge = document.getElementById('ambient-map-badge');
    if (!wrap || !grid) return;

    if (currentMode !== 'MAP_VIVID' || !coords) {
      wrap.classList.add('hidden');
      if (badge) badge.classList.add('hidden');
      lastTileKey = '';
      return;
    }

    const zoom = coords.zoomOverride || (coords.exact ? 12 : 11);
    const t = latLngToTile(coords.lat, coords.lng, zoom);
    const key = zoom + ':' + t.x + ':' + t.y;
    wrap.classList.remove('hidden');

    if (badge) {
      const esc = global.AppApi.escapeHtml;
      badge.innerHTML =
        '<span class="inline-block w-2 h-2 rounded-full bg-light-primary animate-pulse"></span>' +
        '<span>' + esc(coords.label) + ' · ' + coords.lat.toFixed(3) + '°, ' + coords.lng.toFixed(3) + '°</span>' +
        '<span class="opacity-65 ml-1">© Esri</span>';
      badge.classList.remove('hidden');
    }

    if (key === lastTileKey) return;
    lastTileKey = key;

    const maxTile = Math.pow(2, zoom);
    const html = [];

    // 5 columns x 3 rows — Esri World Topo Map (Thai+EN labels, zero API key; order is /{z}/{y}/{x})
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const tx = ((t.x + dx) % maxTile + maxTile) % maxTile;
        const ty = Math.max(0, Math.min(maxTile - 1, t.y + dy));
        const url = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/' + zoom + '/' + ty + '/' + tx;
        html.push('<img src="' + url + '" referrerpolicy="no-referrer" alt="" class="w-full h-full object-cover select-none" decoding="async">');
      }
    }

    grid.innerHTML = html.join('');
    // Shift grid gently by fractional offset so target GPS aligns near center
    const offsetX = (0.5 - t.fracX) * 10;
    const offsetY = (0.5 - t.fracY) * 14;
    grid.style.transform = 'translate(' + offsetX.toFixed(1) + '%, ' + offsetY.toFixed(1) + '%) scale(1.08)';
  }

  function applyVibrantMesh(hexColor, biomeTheme) {
    const tint = document.getElementById('ambient-tint');
    const img = document.getElementById('ambient-bg-img');
    if (!tint) return;
    const isDark = document.documentElement.classList.contains('dark');

    if (currentMode === 'MINIMAL') {
      if (img) img.classList.add('hidden');
      tint.style.background = isDark ? '#0D0F14' : '#DFE3EB';
      return;
    }

    const validHex = /^#[0-9a-fA-F]{6}$/.test(String(hexColor || '')) ? hexColor : '#6360E8';
    const pal = BIOME_PALETTES[String(biomeTheme || 'URBAN').toUpperCase()] || BIOME_PALETTES.URBAN;

    if (currentMode === 'MAP_VIVID') {
      tint.style.background = isDark
        ? ('radial-gradient(circle at 12% 14%, ' + pal[0] + '30 0%, transparent 45%),' +
           'radial-gradient(circle at 88% 18%, ' + validHex + '28 0%, transparent 48%),' +
           'linear-gradient(180deg, rgba(13,15,20,0.72) 0%, rgba(13,15,20,0.82) 100%)')
        : ('radial-gradient(circle at 12% 14%, ' + pal[0] + '38 0%, transparent 45%),' +
           'radial-gradient(circle at 88% 18%, ' + validHex + '32 0%, transparent 48%),' +
           'linear-gradient(180deg, rgba(223,227,235,0.58) 0%, rgba(223,227,235,0.52) 50%, rgba(223,227,235,0.68) 100%)');
    } else {
      tint.style.background = isDark
        ? ('radial-gradient(circle at 10% 12%, ' + pal[0] + '3A 0%, transparent 48%),' +
           'radial-gradient(circle at 90% 18%, ' + validHex + '36 0%, transparent 50%),' +
           'linear-gradient(180deg, rgba(13,15,20,0.84) 0%, rgba(13,15,20,0.90) 100%)')
        : ('radial-gradient(circle at 10% 12%, ' + pal[0] + '40 0%, transparent 48%),' +
           'radial-gradient(circle at 90% 18%, ' + validHex + '3A 0%, transparent 50%),' +
           'linear-gradient(180deg, rgba(223,227,235,0.74) 0%, rgba(223,227,235,0.78) 100%)');
    }
  }

  function applyPhotoBackdrop(photo, immediate) {
    lastPhoto = photo || null;
    syncModeButtonUI();
    const img = document.getElementById('ambient-bg-img');
    const coords = resolveCoords(photo) || DEFAULT_OVERVIEW_COORDS;

    if (currentMode === 'MAP_VIVID') {
      if (img) img.classList.add('hidden');
      renderMapTiles(coords);
    } else {
      renderMapTiles(null);
      if (img && photo && photo.drive_file_id && currentMode !== 'MINIMAL') {
        img.src = global.AppApi.getThumbUrl(photo.drive_file_id, 1200);
        img.classList.remove('hidden');
      } else if (img) {
        img.classList.add('hidden');
      }
    }

    applyVibrantMesh(photo && photo.dominant_color, photo && photo.biome_theme);
    if (immediate) return;
  }

  function previewPhotoHover(photo) {
    if (!photo || currentMode === 'MINIMAL') return;
    if (hoverDebounce) clearTimeout(hoverDebounce);
    hoverDebounce = setTimeout(function () {
      applyPhotoBackdrop(photo, false);
    }, 180);
  }

  global.AppBgEngine = {
    getMode: getMode,
    getModeLabel: getModeLabel,
    cycleMode: cycleMode,
    syncModeButtonUI: syncModeButtonUI,
    applyPhotoBackdrop: applyPhotoBackdrop,
    previewPhotoHover: previewPhotoHover
  };
})(window);
