#!/usr/bin/env bash
# Serves the built frontend with the real API and a fictional school.
# Usage: bun run build && bun run e2e
# Mail goes to e2e/mailbox.ts, only open during its test. e2e/solver.mjs stands for the solver.
# Needs PostgreSQL 18 on DB_HOST:DB_PORT. Its database "gadia_e2e" is emptied.
# E2E_PORT and E2E_DATABASE let two checkouts run at the same time.
set -euo pipefail

cd "$(dirname "$0")/.."
root=$PWD
revision=$(node -p "require('./package.json').apiRevision")
api=$root/.e2e/api
port=${E2E_PORT:-3399}

if [ "$(git -C "$api" rev-parse HEAD 2>/dev/null)" != "$revision" ] || [ ! -d "$api/node_modules" ]; then
  rm -rf "$api"
  git clone --quiet https://github.com/GadiaApp/gadia-api.git "$api"
  git -C "$api" checkout --quiet "$revision"
  (cd "$api" && bun install --frozen-lockfile)
fi

cat >"$api/.env" <<ENV
TZ=Europe/Paris
NODE_ENV=development
HOST=127.0.0.1
PORT=$port
LOG_LEVEL=warn
APP_URL=http://127.0.0.1:$port
APP_KEY=$(openssl rand -base64 32)
MFA_KEY_BASE64=$(openssl rand -base64 32)
DB_HOST=${DB_HOST:-127.0.0.1}
DB_PORT=${DB_PORT:-5432}
DB_USER=${DB_USER:-gadia}
DB_PASSWORD=${DB_PASSWORD:-}
DB_DATABASE=${E2E_DATABASE:-gadia_e2e}
LIMITER_STORE=database
RATE_GLOBAL_POINTS=100000
RATE_GLOBAL_DURATION=60
STORAGE_DISK=local
STORAGE_PATH=tmp/storage
TYPST_PATH=${TYPST_PATH:-}
SMTP_HOST=127.0.0.1
SMTP_PORT=$((port - 1))
SMTP_SECURITY=none
MAIL_FROM=gadia@lycee.example
SOLVER_URL=http://127.0.0.1:$((port - 2))
SOLVER_KEY=gadia_key_for_the_tests_only
ENV

rm -rf "$api/public"
cp -R dist/gadia/browser "$api/public"
cd "$api"
unset DB_HOST DB_PORT DB_USER DB_PASSWORD DB_DATABASE
node ace migration:fresh
node ace demo:school | tee "$root/.e2e/accounts.txt"
node ace worker &
node "$root/e2e/solver.mjs" $((port - 2)) &
exec node ace serve
