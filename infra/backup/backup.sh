#!/usr/bin/env bash
#
# Buildora — back up the MongoDB database.
#
#   MONGODB_URI=... BACKUP_PASSPHRASE=... infra/backup/backup.sh
#
# Produces, in $BACKUP_DIR (default ~/buildora-backups, never inside the repo):
#   buildora-<UTC stamp>.archive.gz[.enc]   the dump (gzip; AES-256 when a passphrase is set)
#   …sha256                                  checksum of that file
#   …manifest.json                           what a restore must reproduce (pnpm verify:restore)
#
# Read-only against the database. Full procedure and the restore drill:
# docs/operations/backup-and-restore.md
#
# Why mongodump: the API runs on MongoDB Atlas' free tier, which has no
# snapshot backups of its own. A logical dump is the backup this deployment
# can actually have.

set -euo pipefail
umask 077 # every file this creates is readable by its owner only

: "${MONGODB_URI:?Set MONGODB_URI in the environment (never pass it as an argument: arguments are visible to every user in ps)}"
OUT_DIR="${BACKUP_DIR:-$HOME/buildora-backups}"
KEEP="${BACKUP_KEEP:-14}"
REPO_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"

case "$(cd "$(dirname "$OUT_DIR")" 2>/dev/null && pwd)/$(basename "$OUT_DIR")" in
  "$REPO_ROOT"/*) echo "Refusing to write backups inside the repository ($OUT_DIR)." >&2; exit 1 ;;
esac

command -v mongodump >/dev/null || { echo "mongodump not found — install MongoDB Database Tools." >&2; exit 1; }

mkdir -p "$OUT_DIR"
chmod 700 "$OUT_DIR"

stamp="$(date -u +%Y%m%dT%H%M%SZ)"
base="$OUT_DIR/buildora-$stamp"
archive="$base.archive.gz"

# The URI goes to mongodump through a private config file rather than
# --uri=..., which would put the password in the process list.
cfg="$(mktemp)"
trap 'rm -f "$cfg"' EXIT
printf 'uri: "%s"\n' "$MONGODB_URI" >"$cfg"

echo "[backup] dumping to $archive"
mongodump --config="$cfg" --archive="$archive" --gzip --quiet

# The manifest is taken straight after the dump. Writes that land in between
# (a busy database) show up as a count difference in verify:restore, which the
# docs explain how to read.
echo "[backup] writing manifest"
(cd "$REPO_ROOT" && pnpm --silent --filter @buildora/api backup:manifest --out "$base.manifest.json")

if [[ -n "${BACKUP_PASSPHRASE:-}" ]]; then
  openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt \
    -pass env:BACKUP_PASSPHRASE -in "$archive" -out "$archive.enc"
  rm -f "$archive"
  archive="$archive.enc"
  echo "[backup] encrypted"
else
  echo "[backup] WARNING: BACKUP_PASSPHRASE not set — the archive is NOT encrypted." >&2
  echo "[backup]          It contains every user's email, phone and the encrypted NID fields." >&2
fi

if command -v sha256sum >/dev/null; then
  (cd "$OUT_DIR" && sha256sum "$(basename "$archive")" >"$archive.sha256")
else
  (cd "$OUT_DIR" && shasum -a 256 "$(basename "$archive")" >"$archive.sha256")
fi

# Keep the newest $KEEP archives (and their checksums and manifests).
ls -1t "$OUT_DIR"/buildora-*.archive.gz* 2>/dev/null | grep -v '\.sha256$' | tail -n +"$((KEEP + 1))" |
  while read -r old; do
    stem="${old%.archive.gz*}"
    rm -f "$old" "$old.sha256" "$stem.manifest.json"
    echo "[backup] pruned $(basename "$old")"
  done

echo "[backup] done: $archive ($(du -h "$archive" | cut -f1))"
