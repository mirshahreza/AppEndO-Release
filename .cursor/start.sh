#!/usr/bin/env bash
# Per-boot reconciliation for AppEndO: bring up the local PostgreSQL service the
# dev server depends on. The dev server itself runs in the "dev-server" terminal.
set -euo pipefail

echo "[start] Starting the PostgreSQL cluster…"
sudo pg_ctlcluster 16 main start 2>/dev/null || true

echo "[start] Waiting for PostgreSQL readiness…"
for _ in $(seq 1 30); do
  if sudo -u postgres pg_isready -q 2>/dev/null; then
    echo "[start] PostgreSQL is ready."
    exit 0
  fi
  sleep 1
done

echo "[start] PostgreSQL did not become ready in time." >&2
exit 1
