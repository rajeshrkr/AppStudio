$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$packages = @('generator','backend','studio')
Write-Host 'Checking Node.js and npm...' -ForegroundColor Cyan
node --version
npm --version
npm ping --registry=https://registry.npmjs.org/ --fetch-retries=1 --fetch-timeout=15000
if ($LASTEXITCODE -ne 0) { throw 'npm registry unreachable. Check DNS, firewall, proxy or internet access before installation.' }
foreach ($package in $packages) {
  Write-Host "Installing $package..." -ForegroundColor Cyan
  Push-Location (Join-Path $root $package)
  try {
    npm ci --no-audit --no-fund --fetch-retries=3 --fetch-retry-mintimeout=10000 --fetch-retry-maxtimeout=60000 --fetch-timeout=120000
    if ($LASTEXITCODE -ne 0) { throw "npm ci failed in $package" }
  } finally { Pop-Location }
}
Write-Host 'All dependencies installed.' -ForegroundColor Green
