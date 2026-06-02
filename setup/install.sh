#!/usr/bin/env bash
# claim-platform installer (Linux / macOS).
#
# Idempotent — re-running on an already-installed system is safe.
#
# Usage:
#   bash setup/install.sh
#
# Steps:
#   1. Verify prerequisites (Node 20+, Python 3.11, MongoDB, Redis, Terraform).
#   2. npm install in server/ and client/.
#   3. python -m venv .venv + pip install -r python-service/requirements.txt.
#   4. Generate a PLATFORM_MASTER_KEY (if not already in .env).
#   5. Print next-step instructions (start MongoDB, npm run seed, npm start).
#
# This script does NOT install MongoDB/Redis/Terraform itself — those are
# customer-managed external services. It checks for them and tells you how.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

step() { printf "\033[1;36m▶ %s\033[0m\n" "$*"; }
ok()   { printf "\033[1;32m✓ %s\033[0m\n" "$*"; }
warn() { printf "\033[1;33m! %s\033[0m\n" "$*"; }
die()  { printf "\033[1;31m✗ %s\033[0m\n" "$*" >&2; exit 1; }

step "Checking prerequisites"

command -v node >/dev/null || die "Node.js is required. Install Node 20+ from https://nodejs.org"
NODE_MAJOR=$(node -p 'process.versions.node.split(".")[0]')
[ "$NODE_MAJOR" -ge 20 ] || die "Node $NODE_MAJOR is too old. Need 20+."
ok "Node $(node -v)"

command -v python3 >/dev/null || die "Python 3 is required. Install Python 3.11."
PY_VER=$(python3 -c 'import sys; print(f"{sys.version_info.major}.{sys.version_info.minor}")')
ok "Python $PY_VER"

command -v mongod >/dev/null || warn "mongod not found in PATH. Install MongoDB 6+ before npm start."
command -v redis-server >/dev/null || warn "redis-server not found in PATH. Install Redis 6+ before npm start."
command -v terraform >/dev/null || warn "terraform not found in PATH. Required only if you'll use the self-hosted engine."

step "Installing server dependencies"
( cd server && npm install --no-audit --no-fund )
ok "server/ npm install done"

step "Installing client dependencies"
( cd client && npm install --no-audit --no-fund )
ok "client/ npm install done"

step "Setting up python-service virtualenv"
if [ ! -d python-service/.venv ]; then
    python3 -m venv python-service/.venv
fi
# shellcheck disable=SC1091
. python-service/.venv/bin/activate
pip install --quiet --upgrade pip
pip install --quiet -r python-service/requirements.txt
deactivate
ok "python-service/.venv ready"

step "Bootstrapping .env"
if [ ! -f server/.env ]; then
    MASTER_KEY=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
    JWT_SECRET=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
    JWT_REFRESH=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
    cat > server/.env <<EOF
NODE_ENV=development
PORT=5000
MONGO_URI=mongodb://localhost:27017/claim-platform
REDIS_URL=redis://localhost:6379
CLIENT_URL=http://localhost:5173
JWT_SECRET=$JWT_SECRET
JWT_REFRESH_SECRET=$JWT_REFRESH
PLATFORM_MASTER_KEY=$MASTER_KEY
PYTHON_SERVICE_URL=http://localhost:5500
NODE_PUBLIC_URL=http://localhost:5000
EOF
    ok "server/.env generated (PLATFORM_MASTER_KEY rooted, never re-entered)"
else
    ok "server/.env already exists; not overwriting"
fi

cat <<NEXT

────────────────────────────────────────────────────────────
Next steps:

  1. Start MongoDB and Redis if they're not already running.
  2. Seed the admin user:
       cd server && ADMIN_USERNAME=admin ADMIN_PASSWORD='<strong>' npm run seed
  3. Start the python service:
       cd python-service && .venv/bin/python main.py
  4. Start the server:
       cd server && npm start
  5. Start the client:
       cd client && npm run dev
  6. Open http://localhost:5173 and log in as the admin you seeded.
     The app will redirect you to /admin/setup until the wizard is complete.
────────────────────────────────────────────────────────────
NEXT
