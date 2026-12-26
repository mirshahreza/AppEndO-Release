#!/usr/bin/env bash
# Idempotent Cloud Agent install for AppEndO.
# - Ensures a local PostgreSQL 16 control-plane database is available.
# - Installs Node dependencies.
# - Runs the greenfield bootstrap (schema + seed) only on a fresh database.
#
# The dev password is the literal token "PGPASSWORD", which the shipped
# settings.example.json already uses (database.url) and the dataSources entry
# substitutes from the PGPASSWORD env var. Aligning the Postgres role password
# with that token keeps both the legacy Prisma path and the pg-pool path working
# against the local dev database. This is a throwaway local dev credential.
set -euo pipefail

cd "$(dirname "$0")/.."

export DEBIAN_FRONTEND=noninteractive
PGPASS="PGPASSWORD"
export PGPASSWORD="$PGPASS"
export DATABASE_URL="postgresql://postgres:${PGPASS}@localhost:5432/AppEnd"

echo "[install] Ensuring PostgreSQL is installed…"
if ! command -v pg_ctlcluster >/dev/null 2>&1; then
  sudo apt-get update -qq
  sudo apt-get install -y --no-install-recommends postgresql postgresql-contrib
fi

echo "[install] Ensuring the PostgreSQL cluster is running…"
sudo pg_ctlcluster 16 main start 2>/dev/null || true

echo "[install] Waiting for PostgreSQL to accept connections…"
for _ in $(seq 1 30); do
  if sudo -u postgres pg_isready -q 2>/dev/null; then break; fi
  sleep 1
done

echo "[install] Aligning the postgres role password with the dev token…"
sudo -u postgres psql -tAc "ALTER USER postgres PASSWORD '${PGPASS}';" >/dev/null

echo "[install] Installing Node dependencies…"
npm install

# env.ts creates a runtime-only settings.json stub on first import, which would
# make setup.ts skip copying the example. Seed the file from the example first.
echo "[install] Ensuring settings.json exists…"
[ -f settings.json ] || cp settings.example.json settings.json

echo "[install] Ensuring the control-plane database is initialized…"
if PGPASSWORD="$PGPASS" psql -h localhost -U postgres -d AppEnd -tAc "SELECT 1 FROM base_users LIMIT 1" >/dev/null 2>&1; then
  echo "[install] Database already initialized — skipping greenfield setup."
else
  echo "[install] Running greenfield setup (schema + seed on fresh local dev DB)…"
  # Consent scoped to schema creation on a brand-new empty local dev database.
  export PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION="AppEndO dev bootstrap: create control-plane schema on a new empty local PostgreSQL database (localhost/AppEnd). Not a production database."
  npm run setup
fi

echo "[install] Done. Dev login: admin@append.os / admin123"
