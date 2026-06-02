<#
    claim-platform installer (Windows PowerShell).

    Mirror of install.sh — idempotent.

    Usage (from claim-platform repo root):
        powershell -ExecutionPolicy Bypass -File setup/install.ps1

    Prerequisites you must install yourself first:
        - Node.js 20+
        - Python 3.11
        - MongoDB 6+
        - Redis 6+    (memurai works on Windows)
        - Terraform   (only if you'll use the self-hosted engine)
#>
$ErrorActionPreference = "Stop"

function Step([string]$msg) { Write-Host ">> $msg" -ForegroundColor Cyan }
function Ok([string]$msg)   { Write-Host "++ $msg" -ForegroundColor Green }
function Warn([string]$msg) { Write-Host "!! $msg" -ForegroundColor Yellow }
function Die([string]$msg)  { Write-Host "XX $msg" -ForegroundColor Red; exit 1 }

$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

Step "Checking prerequisites"
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Die "Node.js is required. Install 20+ from https://nodejs.org" }
$nodeMajor = (node -p "process.versions.node.split('.')[0]")
if ([int]$nodeMajor -lt 20) { Die "Node $nodeMajor is too old. Need 20+." }
Ok ("Node " + (node -v))

$python = Get-Command python -ErrorAction SilentlyContinue
if (-not $python) { Die "Python 3 is required. Install 3.11+." }
Ok ("Python " + (python -c "import sys;print(f'{sys.version_info.major}.{sys.version_info.minor}')"))

if (-not (Get-Command mongod -ErrorAction SilentlyContinue)) { Warn "mongod not on PATH. Install MongoDB before starting the server." }
if (-not (Get-Command redis-server -ErrorAction SilentlyContinue)) { Warn "redis-server not on PATH (memurai works on Windows)." }
if (-not (Get-Command terraform -ErrorAction SilentlyContinue)) { Warn "terraform not on PATH. Required only for the self-hosted engine." }

Step "Installing server dependencies"
Push-Location server
npm install --no-audit --no-fund
Pop-Location
Ok "server/ npm install done"

Step "Installing client dependencies"
Push-Location client
npm install --no-audit --no-fund
Pop-Location
Ok "client/ npm install done"

Step "Setting up python-service virtualenv"
if (-not (Test-Path "python-service/.venv")) {
    python -m venv python-service/.venv
}
& "python-service/.venv/Scripts/python.exe" -m pip install --upgrade pip --quiet
& "python-service/.venv/Scripts/pip.exe" install -r python-service/requirements.txt --quiet
Ok "python-service/.venv ready"

Step "Bootstrapping .env"
$envPath = "server/.env"
if (-not (Test-Path $envPath)) {
    $master = node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
    $jwt    = node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
    $jwtRef = node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
    @"
NODE_ENV=development
PORT=5000
MONGO_URI=mongodb://localhost:27017/claim-platform
REDIS_URL=redis://localhost:6379
CLIENT_URL=http://localhost:5173
JWT_SECRET=$jwt
JWT_REFRESH_SECRET=$jwtRef
PLATFORM_MASTER_KEY=$master
PYTHON_SERVICE_URL=http://localhost:5500
NODE_PUBLIC_URL=http://localhost:5000
"@ | Out-File -FilePath $envPath -Encoding ascii
    Ok "server/.env generated"
} else {
    Ok "server/.env already exists; not overwriting"
}

Write-Host ""
Write-Host "----------------------------------------------------------------"
Write-Host "Next steps:"
Write-Host "  1. Start MongoDB + Redis if not already running."
Write-Host "  2. Seed admin: cd server; `$env:ADMIN_USERNAME='admin'; `$env:ADMIN_PASSWORD='<strong>'; npm run seed"
Write-Host "  3. Start python: cd python-service; .venv/Scripts/python main.py"
Write-Host "  4. Start server: cd server; npm start"
Write-Host "  5. Start client: cd client; npm run dev"
Write-Host "  6. Open http://localhost:5173"
Write-Host "----------------------------------------------------------------"
