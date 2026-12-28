# PROJECT_STATUS — Family Archive (Photo Family App)

**Standard:** ANTIGRAVITY WEBAPP MASTER STANDARD v2.2.7 (Profile A: Zero-Build Vanilla HTML5/JS + Google Apps Script + Google Drive/Sheets)  
**App Version:** `1.3.0 (2026-12-28)` (GAS Backend `v1.1.0` — compatible via numeric semver)  
**Production URL:** `https://doit-on.github.io/family-archive/`  
**Last Updated:** 2026-12-28  

---

## [DONE] v1.3.0 (2026-12-28) — Bento Grid UI Redesign (High-Contrast Flat Widgets, Tone B)
- Applied **`bento-grid-ui`** + **`nipon-devhub-ui`** across `index.html`, `assets/styles.css`, `assets/ui-bento.js`, `assets/ui-dashboard.js`, `assets/ui-upload.js`, `assets/ui-slider.js`, `assets/bg-engine.js`, `assets/ui-share.js`, `assets/guard.js`, `assets/app.js`
- High-Contrast Flat Bento Cards (`28px` radius, `border: none`, `box-shadow: none`, Crisp White `#FFFFFF` vs Carbon Dark `#111217` + Coral `#FF5A45` / Green `#22C55E` / Indigo `#6360E8` on `#DFE3EB` canvas)
- Upgraded Dashboard with 4-col `.bento-grid` + **Pure SVG Circular Progress Rings** (Drive Quota + Per-Member share) + `Source Code Pro` (`tabular-nums`) KPI typography
- Added Light/Dark Mode toggle (`.dark`), PDPA Privacy Notice Modal (`[PDPA-UI-MINIMIZE]`), `Esc` modal close, and numeric semver check (`[SEMVER-COMPARE]`)
- Zero GAS changes required (`Code.gs` v1.1.0 stays live without redeploy)

## [DONE] Phase 1 — Core Foundation, Terre Archive UI, Multi-User Queue & Dashboard

### 1. Google Drive & Sheet Infrastructure (Verified Live)
- **Parent Folder:** `Photo Family App` (Restricted — owner only)
- **Uploads Folder:** `Uploads` (`Anyone with link: Viewer`, auto-creates `YYYY / MM /` subfolders via GAS)
- **Database Sheet:** `Photo Family sheet` (**Restricted — owner only**, never exposed publicly)

### 2. Modular Codebase (All files <= 450 lines)
- `index.html` — Zero-Build SPA Shell, Login Gatekeeper, 4 Terre Archive Views, Modal & A4 Print containers
- `assets/styles.css` — Terre Archive Warm Ivory/Terracotta palette, `Sarabun` fluid typography (`clamp()`), Safe-Area mobile dock, Touch >= 44px, `@media print` A4
- `assets/config.js` — SSOT config (`APP_NAME`, `APP_VERSION`, `GAS_URL`, `FAMILY_GROUPS` — zero secrets)
- `assets/api.js` — GAS client (`text/plain;charset=utf-8`, 35s timeout, jittered backoff retry on `ERR_QUEUE_BUSY`, `sendBeacon` logout)
- `assets/exif-gps.js` — Pure Vanilla Binary EXIF GPS/Date parser + <=1,600px JPEG compressor + local Dominant Color extractor (zero CORS taint)
- `assets/bg-engine.js` — GPS Map Backdrop (CartoDB Voyager Pastel Slippy Map Tiles) + Vibrant Biome Gradient Mesh + Thai Provinces & Global Cities Coordinate Fallback + 3-Mode Background Switcher
- `assets/guard.js` — Full Rule 6.1 Multi-User Control & Health Guard (Presence Heartbeat, Soft Record Lock + Collision Popup, Pull Guard, Unsaved/Logout Guard, Version Check, Startup `pingHealth`)
- `assets/ui-bento.js` — Landing & Bento Display + Family Group Filter (`พ่อ/แม่/ลูกชาย/ลูกสาว/ครอบครัว`) + 6-Axis Grouping + Polaroid Just Added + Pagination
- `assets/ui-upload.js` — Multi-User Upload Workspace (Sequential Client Queue + Server FIFO Queue status + EXIF/GPS/Color + Camera capture)
- `assets/ui-slider.js` — Card Slider Display + Peek Cards + Touch Swipe/Keyboard + TV Cinema Mode + A4 Print
- `assets/ui-dashboard.js` — Per-Member & System Storage Dashboard (Chart.js, Real Google Drive Quota, UTF-8 BOM CSV export, A4 Print)
- `assets/ui-share.js` — Share & Export Modal (LINE Share, Email `mailto:`, Web Share API, Download Original, Copy Link + `Activity_Logs` tracking)
- `assets/ui-admin.js` — Edit Modal (Soft Lock + Option A RBAC) + Soft Delete + Admin Console (Trash/Restore/Permanent Delete with Backup Log + Activity Logs)
- `assets/app.js` — Application State & View Orchestrator
- `gas/Code.gs`, `gas/AdminStorage.gs` & `gas/Utils.gs` — Container-bound GAS Backend (`LockService`, `CacheService`, `PropertiesService` SHA-256 + Salt Auth, `Maps.newGeocoder()`, Zero-Destruction Lock)
- `audit-rules.ps1` — Automated compliance, syntax, secret, CDN whitelist, and API contract verifier

---

## [SCHEMA / DATA CONTRACT] (`Photo Family sheet` — 4 Tabs)

1. **`Photos` (25 columns, append-only right):**
   `id | created_at | updated_at | source_type | drive_file_id | image_url | caption | taken_at | latitude | longitude | place_name | province_or_city | country | biome_theme | trip_name | is_favorite | family_group | uploaded_by | tags | dominant_color | request_id | status | file_size_kb | width | height`
2. **`Trips` (9 columns):**
   `id | created_at | updated_at | trip_name | start_date | end_date | cover_photo_id | default_theme | description`
3. **`Config` (3 columns):**
   `key | value | description` *(non-secret settings only)*
4. **`Activity_Logs` (8 columns):**
   `id | timestamp | actor | role | action | target_id | status | detail`

---

## [GAS DEPLOYMENT & SECRET SETUP] (One-Time Setup Checklist)

1. Open **Photo Family sheet** -> **Extensions > Apps Script**.
2. Create 3 script files: `Code.gs` (paste `gas/Code.gs`), `AdminStorage.gs` (paste `gas/AdminStorage.gs`), and `Utils.gs` (paste `gas/Utils.gs`), then Save.
3. Run function `initFamilyArchiveSheets` once to create the 4 tabs + headers safely.
4. Set secrets in **Script Properties** (never in GitHub/Sheet) by calling `configureScriptSecrets('<familyPassword>', '<adminPin>', '<uploadsFolderId>')` from a temporary test function (then delete the temporary call) so only SHA-256 hashes + salt are stored.
5. Click **Deploy > New deployment > Web app**:
   - Execute as: **Me**
   - Who has access: **Anyone**
   - Copy the Web App URL (`https://script.google.com/macros/s/.../exec`) and paste it into `assets/config.js` (`DEFAULT_GAS_URL`) or enter it directly on the Login setup box.
6. Record deployed GAS version here: `GAS Deployment Version: v2 (2026-12-13 — Live verified appVersion 1.1.0, ready: true)`

---

## [KNOWN ISSUES / NEXT STEP]
- **Phase 2 (Optional Enhancement):** Canvas Caustics / Mountain Parallax Dynamic Biome Engine (`assets/bg-engine.js`)
- **Phase 3:** Google Photos Picker API integration (requires GCP Project + OAuth 2.0 Client ID) & Auto Trip Grouping
- **Phase 4:** Web Audio API Ambient Soundscape (iOS-safe) & Custom Postcard Templates
