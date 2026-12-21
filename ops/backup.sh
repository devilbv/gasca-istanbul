#!/usr/bin/env bash
# Backup zilnic: datele și pozele aplicației, păstrate 14 zile.
set -euo pipefail
DEST=/opt/backups/gasca-istanbul
KEEP_DAYS=14
mkdir -p "$DEST"
TS=$(date +%F_%H%M)
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
docker cp gasca-istanbul:/data "$TMP/data"
tar -czf "$DEST/istanbul-$TS.tar.gz" -C "$TMP" data
find "$DEST" -name 'istanbul-*.tar.gz' -mtime +"$KEEP_DAYS" -delete
echo "$(date -Is) backup ok: $DEST/istanbul-$TS.tar.gz ($(du -h "$DEST/istanbul-$TS.tar.gz" | cut -f1))"
