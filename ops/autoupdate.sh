#!/usr/bin/env bash
# Actualizare automată: dacă pe GitHub e ceva nou pe main, îl aduce și repornește containerul.
set -euo pipefail
cd "$(dirname "$0")/.."
exec 9>/tmp/gasca-autoupdate.lock
flock -n 9 || exit 0
git fetch -q origin main
LOCAL=$(git rev-parse HEAD)
REMOTE=$(git rev-parse origin/main)
[ "$LOCAL" = "$REMOTE" ] && exit 0
git merge --ff-only -q origin/main
docker compose up -d --build --quiet-pull
docker image prune -f >/dev/null
echo "$(date -Is) actualizat ${LOCAL:0:7} -> ${REMOTE:0:7}"
