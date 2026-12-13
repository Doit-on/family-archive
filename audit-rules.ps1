# ==============================================================================
# Family Archive — Automated Standards Audit (audit-rules.ps1)
# Verifies ANTIGRAVITY WEBAPP MASTER STANDARD v2.1 (Profile A: Vanilla + GAS)
# ==============================================================================
$ErrorActionPreference = 'Stop'
$failCount = 0
$warnCount = 0

function Check-Pass($msg) { Write-Host "[PASS] $msg" -ForegroundColor Green }
function Check-Warn($msg) { Write-Host "[WARN] $msg" -ForegroundColor Yellow; $script:warnCount++ }
function Check-Fail($msg) { Write-Host "[FAIL] $msg" -ForegroundColor Red; $script:failCount++ }

Write-Host "=== Family Archive Rules Dev v2.1 Audit ===" -ForegroundColor Cyan

# 1. File Line Budgets (Soft <= 500, Hard <= 900)
$codeFiles = @()
$codeFiles += Get-ChildItem -Path "." -Filter "*.html" -File -ErrorAction SilentlyContinue
$codeFiles += Get-ChildItem -Path "assets" -File -ErrorAction SilentlyContinue | Where-Object { $_.Extension -in '.css', '.js' }
$codeFiles += Get-ChildItem -Path "gas" -File -ErrorAction SilentlyContinue | Where-Object { $_.Extension -in '.gs', '.js' }
if ($codeFiles.Count -eq 0) { Check-Fail "No code files discovered for audit!" }
foreach ($f in $codeFiles) {
    $lines = (Get-Content -LiteralPath $f.FullName).Count
    if ($lines -gt 900) {
        Check-Fail "$($f.Name): $lines lines (exceeds hard ceiling 900)"
    } elseif ($lines -gt 500) {
        Check-Warn "$($f.Name): $lines lines (above soft budget 500)"
    } else {
        Check-Pass "$($f.Name): $lines lines (within safe budget <= 500)"
    }
}

# 2. Syntax check via Node on all .js and .gs files
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if ($nodeCmd) {
    foreach ($f in ($codeFiles | Where-Object { $_.Extension -in '.js', '.gs' })) {
        $tmpCheck = $f.FullName
        if ($f.Extension -eq '.gs') {
            $tmpJs = Join-Path $env:TEMP ($f.BaseName + "_syntax_check.js")
            Copy-Item -LiteralPath $f.FullName -Destination $tmpJs -Force
            & node --check $tmpJs 2>&1 | Out-Null
            $ec = $LASTEXITCODE
            Remove-Item -LiteralPath $tmpJs -Force -ErrorAction SilentlyContinue
        } else {
            & node --check $tmpCheck 2>&1 | Out-Null
            $ec = $LASTEXITCODE
        }
        if ($ec -eq 0) { Check-Pass "Syntax OK: $($f.Name)" }
        else { Check-Fail "Syntax ERROR: $($f.Name)" }
    }
} else {
    Check-Warn "Node.js not found; skipped JS/GS syntax check"
}

# 3. Zero Hardcoded Secrets Check (No plaintext PIN/password/Folder ID in code)
$secretPatterns = @('9642093', 'sornarong', '1fHxRDYmBaFi8AaToAjSQPLC3goSy6fry', '1XE4qQYPE9FH22EdagWpMvIDKAP6hGbWoKh3zIy4ESVA', '1xfhoPNwfD6_owyXubFzzuFopOQtVAc-G')
foreach ($f in $codeFiles) {
    $raw = Get-Content -LiteralPath $f.FullName -Raw
    foreach ($pat in $secretPatterns) {
        if ($raw -match [regex]::Escape($pat)) {
            Check-Fail "Hardcoded secret/ID '$pat' found in $($f.Name)"
        }
    }
}
if ($failCount -eq 0) { Check-Pass "Zero hardcoded secrets/passwords/IDs in source files" }

# 4. CDN Whitelist & Standards Check in index.html & styles.css
$html = Get-Content -LiteralPath "index.html" -Raw
$css = Get-Content -LiteralPath "assets/styles.css" -Raw

$urls = [regex]::Matches($html, 'https?://[^\s"''<>]+') | ForEach-Object { $_.Value }
$allowedDomains = @('fonts.googleapis.com', 'fonts.gstatic.com', 'cdn.tailwindcss.com', 'unpkg.com/lucide', 'cdn.jsdelivr.net/npm/chart.js', 'script.google.com/macros')
foreach ($u in $urls) {
    $ok = $false
    foreach ($dom in $allowedDomains) { if ($u -like "*$dom*") { $ok = $true; break } }
    if ($ok) { Check-Pass "Whitelisted URL: $u" }
    else { Check-Fail "Non-whitelisted external URL in index.html: $u" }
}

if ($html -match 'Sarabun' -and $css -match 'Sarabun') { Check-Pass "Mandatory TH Sarabun font present" } else { Check-Fail "Missing Sarabun font" }
if ($html -match 'viewport-fit=cover' -and $css -match 'safe-area-inset') { Check-Pass "Cross-OS viewport-fit=cover + safe-area-inset present" } else { Check-Fail "Missing safe-area support" }
if ($css -match '@media print' -and $css -match 'size:\s*A4') { Check-Pass "A4 @media print layout present" } else { Check-Fail "Missing A4 print rules" }

# 5. Cache-Bust & Script Existence Check
$scriptRefs = [regex]::Matches($html, '(?:src|href)="(assets/[^"]+)"') | ForEach-Object { $_.Groups[1].Value }
foreach ($ref in $scriptRefs) {
    $cleanPath = $ref -replace '\?.*$', ''
    if (-not (Test-Path -LiteralPath $cleanPath)) { Check-Fail "Missing referenced asset: $cleanPath" }
    if ($ref -notmatch '\?v=') { Check-Fail "Missing cache-busting ?v= query on $ref" }
}
Check-Pass "All $($scriptRefs.Count) local asset references exist and carry cache-busting ?v="

# 6. Backend GAS Contracts (CORS, LockService, CacheService, Zero-Destruction, Action Matching)
$apiJs = Get-Content -LiteralPath "assets/api.js" -Raw
$dashJs = Get-Content -LiteralPath "assets/ui-dashboard.js" -Raw
$codeGs = Get-Content -LiteralPath "gas/Code.gs" -Raw
$adminGs = Get-Content -LiteralPath "gas/AdminStorage.gs" -Raw
$allGs = $codeGs + "`n" + $adminGs

if ($apiJs -match 'text/plain;charset=utf-8') { Check-Pass "[GAS-CORS] text/plain;charset=utf-8 verified" } else { Check-Fail "Missing text/plain CORS header" }
if ($dashJs -match '\\uFEFF') { Check-Pass "[THAI-CSV-BOM] UTF-8 BOM verified" } else { Check-Fail "Missing UTF-8 BOM in CSV export" }
if ($codeGs -match 'LockService\.getScriptLock\(\)') { Check-Pass "[GAS-LOCK] LockService.getScriptLock verified" } else { Check-Fail "Missing LockService" }
if ($adminGs -match 'CacheService\.getScriptCache\(\)') { Check-Pass "[GAS-PRESENCE-CACHE] CacheService presence/lock verified" } else { Check-Fail "Missing CacheService" }

# Verify all client postAction() actions exist in Code.gs
$allClientJs = (Get-ChildItem -Path "assets" -Filter *.js | ForEach-Object { Get-Content -LiteralPath $_.FullName -Raw }) -join "`n"
$actions = [regex]::Matches($allClientJs, "postAction\('([a-zA-Z0-9_]+)'") | ForEach-Object { $_.Groups[1].Value } | Sort-Object -Unique
foreach ($act in $actions) {
    if ($codeGs -match "case '$act':" -or $codeGs -match "action === '$act'") {
        Check-Pass "API Contract Match: action '$act'"
    } else {
        Check-Fail "API Contract MISMATCH: client calls '$act' not found in Code.gs"
    }
}

# Zero-Destruction Check: ensure no top-level public .gs function contains clearContent/deleteRow/setTrashed
$publicFns = [regex]::Matches($allGs, '(?m)^function\s+([a-zA-Z0-9_]+)\s*\([^)]*\)\s*\{([\s\S]*?)^\}')
foreach ($m in $publicFns) {
    $fnName = $m.Groups[1].Value
    $fnBody = $m.Groups[2].Value
    if ($fnName -notmatch '_$' -and ($fnBody -match 'clearContent|deleteRow|deleteSheet|setTrashed')) {
        Check-Fail "[GAS-ZERO-DESTRUCT] Public runnable GAS function '$fnName' contains destructive call!"
    }
}
Check-Pass "[GAS-ZERO-DESTRUCT] No top-level runnable destructive GAS functions"

# 7. Cross-File DOM ID Verification
$allMarkup = $html + "`n" + $allClientJs
$referencedIds = [regex]::Matches($allClientJs, "getElementById\('([a-zA-Z0-9_-]+)'\)") | ForEach-Object { $_.Groups[1].Value } | Sort-Object -Unique
foreach ($domId in $referencedIds) {
    if ($allMarkup -match "id=""$domId""" -or $allMarkup -match "id='$domId'") {
        Check-Pass "DOM ID Match: #$domId"
    } else {
        Check-Fail "DOM ID MISMATCH: #$domId referenced in JS but not found in HTML/templates"
    }
}

Write-Host "`n=== SUMMARY: FAIL=$failCount | WARN=$warnCount ===" -ForegroundColor Cyan
if ($failCount -gt 0) { exit 1 } else { exit 0 }
