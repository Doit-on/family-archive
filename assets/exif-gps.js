/**
 * Family Archive — Zero-Dependency EXIF GPS Parser (JPEG + HEIC), Compressor & Color (exif-gps.js)
 * Standard: ANTIGRAVITY WEBAPP MASTER STANDARD v2.1
 * - Pure Vanilla JS DataView parser supporting JPEG APP1 AND HEIC/HEIF Exif\0\0 byte scan
 * - Client-side resize <= 1,600px, JPEG 0.78 (~200-500 KB) for decodable images
 * - Option A HEIC Fallback: uploads original .heic (<= 10 MB) to Drive when browser lacks HEVC codec
 */
(function (global) {
  'use strict';

  const MAX_HEIC_BYTES = 10 * 1024 * 1024; // 10 MB safety ceiling for GAS payload

  function readString(view, start, length) {
    let out = '';
    for (let i = 0; i < length && (start + i) < view.byteLength; i++) {
      const code = view.getUint8(start + i);
      if (code === 0) break;
      out += String.fromCharCode(code);
    }
    return out;
  }

  function readRational(view, offset, littleEndian) {
    if (offset + 8 > view.byteLength) return 0;
    const num = view.getUint32(offset, littleEndian);
    const den = view.getUint32(offset + 4, littleEndian);
    return den ? num / den : 0;
  }

  function readGpsCoord(view, tiffStart, entryOffset, littleEndian) {
    const valueOffset = tiffStart + view.getUint32(entryOffset + 8, littleEndian);
    const deg = readRational(view, valueOffset, littleEndian);
    const min = readRational(view, valueOffset + 8, littleEndian);
    const sec = readRational(view, valueOffset + 16, littleEndian);
    return deg + (min / 60) + (sec / 3600);
  }

  function parseTiffBlock(view, tiffStart) {
    const result = { latitude: null, longitude: null, takenAt: null, hasExifGps: false };
    if (tiffStart + 8 >= view.byteLength) return result;
    const byteOrder = view.getUint16(tiffStart, false);
    if (byteOrder !== 0x4949 && byteOrder !== 0x4D4D) return result;

    const littleEndian = byteOrder === 0x4949;
    const firstIfdOffset = view.getUint32(tiffStart + 4, littleEndian);
    const ifd0 = tiffStart + firstIfdOffset;
    if (ifd0 + 2 >= view.byteLength) return result;

    const entries = view.getUint16(ifd0, littleEndian);
    let exifIfdOffset = 0;
    let gpsIfdOffset = 0;

    for (let i = 0; i < entries; i++) {
      const entry = ifd0 + 2 + i * 12;
      if (entry + 12 > view.byteLength) break;
      const tag = view.getUint16(entry, littleEndian);
      if (tag === 0x8769) exifIfdOffset = tiffStart + view.getUint32(entry + 8, littleEndian);
      if (tag === 0x8825) gpsIfdOffset = tiffStart + view.getUint32(entry + 8, littleEndian);
    }

    if (exifIfdOffset > 0 && exifIfdOffset + 2 < view.byteLength) {
      const exifCount = view.getUint16(exifIfdOffset, littleEndian);
      for (let i = 0; i < exifCount; i++) {
        const entry = exifIfdOffset + 2 + i * 12;
        if (entry + 12 > view.byteLength) break;
        const tag = view.getUint16(entry, littleEndian);
        if (tag === 0x9003 || tag === 0x9004) {
          const count = view.getUint32(entry + 4, littleEndian);
          const strOffset = tiffStart + view.getUint32(entry + 8, littleEndian);
          const formatted = formatExifDate(readString(view, strOffset, Math.min(count, 24)));
          if (formatted) {
            result.takenAt = formatted;
            break;
          }
        }
      }
    }

    if (gpsIfdOffset > 0 && gpsIfdOffset + 2 < view.byteLength) {
      const gpsCount = view.getUint16(gpsIfdOffset, littleEndian);
      let latRef = 'N';
      let lngRef = 'E';
      let lat = null;
      let lng = null;

      for (let i = 0; i < gpsCount; i++) {
        const entry = gpsIfdOffset + 2 + i * 12;
        if (entry + 12 > view.byteLength) break;
        const tag = view.getUint16(entry, littleEndian);
        if (tag === 0x0001) latRef = String.fromCharCode(view.getUint8(entry + 8));
        if (tag === 0x0002) lat = readGpsCoord(view, tiffStart, entry, littleEndian);
        if (tag === 0x0003) lngRef = String.fromCharCode(view.getUint8(entry + 8));
        if (tag === 0x0004) lng = readGpsCoord(view, tiffStart, entry, littleEndian);
      }

      if (lat !== null && lng !== null && !isNaN(lat) && !isNaN(lng)) {
        result.latitude = Number((latRef === 'S' ? -lat : lat).toFixed(6));
        result.longitude = Number((lngRef === 'W' ? -lng : lng).toFixed(6));
        result.hasExifGps = true;
      }
    }
    return result;
  }

  /**
   * Scans ArrayBuffer for EXIF in JPEG (APP1) or HEIC/HEIF ("Exif\0\0" TIFF payload).
   */
  function parseExifFromArrayBuffer(buffer) {
    const empty = { latitude: null, longitude: null, takenAt: null, hasExifGps: false };
    try {
      const view = new DataView(buffer);
      if (view.byteLength < 16) return empty;

      // 1. Standard JPEG APP1 path
      if (view.getUint16(0, false) === 0xFFD8) {
        let offset = 2;
        while (offset + 4 < view.byteLength) {
          const marker = view.getUint16(offset, false);
          offset += 2;
          if (marker === 0xFFE1) {
            if (readString(view, offset + 2, 4) === 'Exif') {
              return parseTiffBlock(view, offset + 8);
            }
            return empty;
          } else if ((marker & 0xFF00) !== 0xFF00) {
            break;
          } else {
            offset += view.getUint16(offset, false);
          }
        }
      }

      // 2. HEIC / HEIF / ISO-BMFF fallback: scan for "Exif\0\0" followed by II/MM TIFF header
      const bytes = new Uint8Array(buffer);
      const scanLimit = Math.min(bytes.length - 14, 1500000);
      for (let i = 0; i < scanLimit; i++) {
        if (
          bytes[i] === 0x45 && bytes[i + 1] === 0x78 && bytes[i + 2] === 0x69 &&
          bytes[i + 3] === 0x66 && bytes[i + 4] === 0x00 && bytes[i + 5] === 0x00
        ) {
          const parsed = parseTiffBlock(view, i + 6);
          if (parsed.takenAt || parsed.hasExifGps) return parsed;
        }
      }
    } catch (e) {
      // Malformed EXIF — fall back safely to file.lastModified
    }
    return empty;
  }

  function formatExifDate(raw) {
    const m = String(raw || '').match(/^(\d{4}):(\d{2}):(\d{2})\s+(\d{2}):(\d{2}):(\d{2})/);
    if (!m) return null;
    return m[1] + '-' + m[2] + '-' + m[3] + 'T' + m[4] + ':' + m[5] + ':' + m[6] + '+07:00';
  }

  function formatLocalDate(ms) {
    const d = new Date(ms || Date.now());
    const pad = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
      'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()) + '+07:00';
  }

  function isHeicFile(file) {
    return /\.(heic|heif)$/i.test(file.name || '') || /heic|heif/i.test(file.type || '');
  }

  function readFileAsDataUrl(file) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result || '')); };
      reader.onerror = function () { reject(new Error('ไม่สามารถอ่านไฟล์ภาพได้')); };
      reader.readAsDataURL(file);
    });
  }

  function extractDominantColor(ctx, width, height) {
    try {
      const sampleW = Math.min(48, Math.max(8, width));
      const sampleH = Math.min(48, Math.max(8, height));
      const temp = document.createElement('canvas');
      temp.width = sampleW;
      temp.height = sampleH;
      const tctx = temp.getContext('2d');
      tctx.drawImage(ctx.canvas, 0, 0, sampleW, sampleH);
      const data = tctx.getImageData(0, 0, sampleW, sampleH).data;
      let r = 0, g = 0, b = 0, count = 0;

      for (let i = 0; i < data.length; i += 16) {
        if (data[i + 3] < 128) continue;
        r += data[i]; g += data[i + 1]; b += data[i + 2]; count++;
      }
      if (!count) return '#924700';
      const hex = function (v) { return Math.round(v / count).toString(16).padStart(2, '0'); };
      return '#' + hex(r) + hex(g) + hex(b);
    } catch (e) {
      return '#924700';
    }
  }

  function loadImageFromBlob(file) {
    return new Promise(function (resolve, reject) {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('DECODE_FAILED')); };
      img.src = url;
    });
  }

  async function processPhotoFile(file) {
    const buffer = await file.arrayBuffer();
    const exif = parseExifFromArrayBuffer(buffer);
    const cleanName = (file.name || 'family_photo').replace(/\.[^.]+$/, '');
    const takenAt = exif.takenAt || formatLocalDate(file.lastModified);

    try {
      const img = await loadImageFromBlob(file);
      const maxEdge = global.AppConfig.MAX_IMAGE_EDGE_PX || 1600;
      let w = img.naturalWidth || img.width;
      let h = img.naturalHeight || img.height;
      if (w > maxEdge || h > maxEdge) {
        const scale = maxEdge / Math.max(w, h);
        w = Math.max(1, Math.round(w * scale));
        h = Math.max(1, Math.round(h * scale));
      }

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);

      const dominantColor = extractDominantColor(ctx, w, h);
      const dataUrl = canvas.toDataURL('image/jpeg', global.AppConfig.IMAGE_QUALITY || 0.78);
      const estKb = Math.max(1, Math.round((dataUrl.length * 0.75) / 1024));

      return {
        fileName: cleanName,
        mimeType: 'image/jpeg',
        base64Data: dataUrl,
        previewUrl: dataUrl,
        width: w,
        height: h,
        estKb: estKb,
        takenAt: takenAt,
        latitude: exif.latitude,
        longitude: exif.longitude,
        hasExifGps: exif.hasExifGps,
        dominantColor: dominantColor,
        isHeicPassthrough: false
      };
    } catch (decodeErr) {
      // Option A: Direct HEIC Passthrough to Google Drive (Drive renders JPEG thumbnails natively)
      if (isHeicFile(file)) {
        if (file.size > MAX_HEIC_BYTES) {
          throw new Error('ไฟล์ .HEIC ใหญ่เกิน 10 MB (' + (file.size / (1024 * 1024)).toFixed(1) + ' MB) กรุณาแปลงเป็น JPG ก่อน');
        }
        const dataUrl = await readFileAsDataUrl(file);
        return {
          fileName: cleanName,
          mimeType: 'image/heic',
          base64Data: dataUrl,
          previewUrl: '',
          width: 0,
          height: 0,
          estKb: Math.max(1, Math.round(file.size / 1024)),
          takenAt: takenAt,
          latitude: exif.latitude,
          longitude: exif.longitude,
          hasExifGps: exif.hasExifGps,
          dominantColor: '#924700',
          isHeicPassthrough: true
        };
      }
      throw new Error('เบราว์เซอร์ไม่สามารถเปิดไฟล์ภาพนี้ได้ (รองรับ JPG, PNG, WebP และ HEIC)');
    }
  }

  global.AppExif = {
    parseExifFromArrayBuffer: parseExifFromArrayBuffer,
    processPhotoFile: processPhotoFile
  };
})(window);
