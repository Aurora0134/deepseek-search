# setup.ps1 - one-shot setup for the deepseek-search CLI.
# Checks Node.js, prompts for the DeepSeek API key with hidden input,
# stores it encrypted with Windows DPAPI (CurrentUser scope), then
# verifies connectivity with `doctor`. The key is never printed or
# written in plaintext.
#
# Usage (PowerShell):
#   powershell -NoProfile -ExecutionPolicy Bypass -File .\setup.ps1
# or from cmd, use the companion setup.bat.

$ErrorActionPreference = 'Stop'

$skillDir = $PSScriptRoot
$mjs = Join-Path $skillDir 'deepseek-search.mjs'

# --- Node.js check -----------------------------------------------------------
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Host 'error: Node.js was not found on PATH.'
    Write-Host 'Install Node 18 or newer from https://nodejs.org/, reopen the terminal, then re-run this script.'
    exit 1
}
$nodeMajor = (node --version) -replace '^v', '' -split '\.' | Select-Object -First 1
if ([int]$nodeMajor -lt 18) {
    Write-Host "error: Node 18 or newer is required (found $(node --version))."
    Write-Host 'Upgrade via https://nodejs.org/, reopen the terminal, then re-run this script.'
    exit 1
}

# --- Existing key check --------------------------------------------------------
$dir = Join-Path $env:LOCALAPPDATA 'deepseek-search'
$file = Join-Path $dir 'key.dpapi'
if (Test-Path $file) {
    $answer = Read-Host 'An API key is already stored (DPAPI-encrypted). Overwrite it? [y/N]'
    if ($answer -notmatch '^[Yy]') {
        Write-Host 'kept the existing key; nothing was written.'
        exit 0
    }
}

# --- Read the key (hidden input) ------------------------------------------------
$secure = Read-Host 'DeepSeek API key (input hidden)' -AsSecureString
if ($secure.Length -eq 0) {
    Write-Host 'empty key, nothing stored'
    exit 2
}

$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
    $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
} finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
}

if ($plain -notmatch '^sk-') {
    Write-Host "warning: key does not start with 'sk-'; storing anyway"
}

# --- Store encrypted with DPAPI (CurrentUser scope) -----------------------------
Add-Type -AssemblyName System.Security
$bytes = [Text.Encoding]::UTF8.GetBytes($plain)
$enc = [Security.Cryptography.ProtectedData]::Protect($bytes, $null, 'CurrentUser')

New-Item -ItemType Directory -Force $dir | Out-Null
[IO.File]::WriteAllText($file, [Convert]::ToBase64String($enc))
Write-Host "stored (DPAPI, CurrentUser scope): $file"
if ($env:DEEPSEEK_API_KEY) {
    Write-Host 'note: DEEPSEEK_API_KEY is also set and takes precedence over the store.'
}

# --- Verify ----------------------------------------------------------------------
Write-Host ''
Write-Host 'verifying: node deepseek-search.mjs doctor'
node $mjs doctor
if ($LASTEXITCODE -ne 0) {
    Write-Host 'the key was stored, but doctor reported a problem (see above).'
    exit $LASTEXITCODE
}

# --- Next steps ---------------------------------------------------------------------
Write-Host ''
Write-Host 'Next steps:'
Write-Host "  search:  node `"$mjs`" search `"<query>`" --count 5"
Write-Host "  fetch:   node `"$mjs`" fetch <url>"
Write-Host "  help:    node `"$mjs`" --help"
Write-Host '  DEEPSEEK_API_KEY (if set) overrides the encrypted store - handy for CI.'
