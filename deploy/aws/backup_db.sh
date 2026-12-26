#!/usr/bin/env bash
set -euo pipefail

# Daily safe online backup of NiftyTracker SQLite database.
# Optional cron (weekdays at 16:00 IST, after NSE close):
#   0 16 * * 1-5 /opt/niftytracker/deploy/aws/backup_db.sh >> /var/log/niftytracker-backup.log 2>&1

APP_DIR="${APP_DIR:-/opt/niftytracker}"
DB_FILE="${DB_PATH:-$APP_DIR/market_news.db}"
BACKUP_DIR="${BACKUP_DIR:-$APP_DIR/backups}"
STAMP="$(date +%Y-%m-%d_%H%M)"
OUT_FILE="$BACKUP_DIR/market_news_${STAMP}.db"

mkdir -p "$BACKUP_DIR"

if [ ! -f "$DB_FILE" ]; then
  echo "[backup] Database not found: $DB_FILE"
  exit 0
fi

if command -v sqlite3 >/dev/null 2>&1; then
  sqlite3 "$DB_FILE" ".backup '$OUT_FILE'"
else
  python3 -c "
import sqlite3
src = sqlite3.connect('$DB_FILE')
dst = sqlite3.connect('$OUT_FILE')
src.backup(dst)
dst.close()
src.close()
"
fi

echo "[backup] Saved $OUT_FILE"

# Keep last 14 daily backups locally
ls -1t "$BACKUP_DIR"/market_news_*.db 2>/dev/null | tail -n +15 | xargs -r rm -f

# Optional: upload to Amazon S3 if S3_BACKUP_BUCKET is set (e.g. s3://my-bucket/niftytracker)
if [ -n "${S3_BACKUP_BUCKET:-}" ] && command -v aws >/dev/null 2>&1; then
  aws s3 cp "$OUT_FILE" "$S3_BACKUP_BUCKET/$(basename "$OUT_FILE")"
  echo "[backup] Uploaded to $S3_BACKUP_BUCKET"
fi
