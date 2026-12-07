#!/usr/bin/env bash
#
# Buildora — restore a backup made by backup.sh.
#
#   RESTORE_URI=mongodb://127.0.0.1:27017/buildora_restore \
#   BACKUP_PASSPHRASE=... infra/backup/restore.sh ~/buildora-backups/buildora-<stamp>.archive.gz.enc
#
# Then check it:  RESTORE_URI=... pnpm --filter @buildora/api verify:restore --manifest <...manifest.json>
#
# Safety rails, because a restore is the one operation here that writes:
#   - it restores into the database named in RESTORE_URI (default buildora_restore),
#     renaming the dump's namespaces on the way in, so it never lands on top of
#     the source database by accident;
#   - it refuses an Atlas (mongodb+srv / *.mongodb.net) target unless
#     ALLOW_REMOTE_RESTORE=yes — restore drills belong on an isolated instance;
#   - it never drops anything unless RESTORE_DROP=yes.
#
# Full procedure: docs/operations/backup-and-restore.md

set -euo pipefail
umask 077

archive="${1:?Usage: restore.sh <archive.gz | archive.gz.enc>}"
: "${RESTORE_URI:?Set RESTORE_URI to the database to restore INTO (an isolated instance)}"
SOURCE_DB="${SOURCE_DB:-buildora}"

if [[ "$RESTORE_URI" == mongodb+srv://* || "$RESTORE_URI" == *mongodb.net* ]] && [[ "${ALLOW_REMOTE_RESTORE:-}" != "yes" ]]; then
  echo "Refusing to restore into an Atlas cluster. Restore drills go to an isolated instance;" >&2
  echo "set ALLOW_REMOTE_RESTORE=yes only for a real disaster recovery." >&2
  exit 1
fi
if [[ -n "${MONGODB_URI:-}" && "$RESTORE_URI" == "$MONGODB_URI" ]]; then
  echo "RESTORE_URI is the live database (MONGODB_URI). Refusing." >&2
  exit 1
fi

command -v mongorestore >/dev/null || { echo "mongorestore not found — install MongoDB Database Tools." >&2; exit 1; }

# The target database is the path part of the URI, e.g. …/buildora_restore?…
target_db="$(printf '%s' "$RESTORE_URI" | sed -E 's#^mongodb(\+srv)?://[^/]+/?([^?]*).*#\2#')"
target_db="${target_db:-buildora_restore}"

# 1. Integrity: the archive must be exactly what backup.sh wrote.
if [[ -f "$archive.sha256" ]]; then
  if command -v sha256sum >/dev/null; then
    (cd "$(dirname "$archive")" && sha256sum -c "$(basename "$archive").sha256" >/dev/null)
  else
    (cd "$(dirname "$archive")" && shasum -a 256 -c "$(basename "$archive").sha256" >/dev/null)
  fi
  echo "[restore] checksum OK"
else
  echo "[restore] WARNING: no checksum file next to the archive; integrity not verified." >&2
fi

work="$(mktemp -d)"
cfg="$work/cfg.yaml"
trap 'rm -rf "$work"' EXIT

# 2. Decrypt into a private temp dir if needed.
if [[ "$archive" == *.enc ]]; then
  : "${BACKUP_PASSPHRASE:?This archive is encrypted; set BACKUP_PASSPHRASE}"
  openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 \
    -pass env:BACKUP_PASSPHRASE -in "$archive" -out "$work/archive.gz"
  plain="$work/archive.gz"
else
  plain="$archive"
fi

# 3. Restore, renaming <source db>.* to <target db>.* so the copy is separate.
#
# mongorestore gets the URI *without* its database path. Given one, it limits
# the restore to that database's namespaces before applying --nsFrom/--nsTo,
# finds no "buildora_restore.*" in an archive of "buildora.*", restores nothing
# — and still exits 0. The target database is set by --nsTo alone.
server_uri="$(printf '%s' "$RESTORE_URI" | sed -E 's#^(mongodb(\+srv)?://[^/?]+)/?[^?]*#\1/#')"
printf 'uri: "%s"\n' "$server_uri" >"$cfg"
# A plain string rather than an array: macOS still ships bash 3.2, where an
# empty array under `set -u` is an "unbound variable" and aborts the restore.
drop=""
if [[ "${RESTORE_DROP:-}" == "yes" ]]; then drop="--drop"; fi

echo "[restore] restoring ${SOURCE_DB}.* -> ${target_db}.*"
# shellcheck disable=SC2086 # $drop is deliberately unquoted: empty means no argument
# --nsInclude is what keeps the copy contained: without it, any namespace the
# rename doesn't match (a wrong SOURCE_DB, say) is restored *un-renamed*, into
# the source's own database name on the target server.
result="$(mongorestore --config="$cfg" --archive="$plain" --gzip \
  --nsInclude="${SOURCE_DB}.*" --nsFrom="${SOURCE_DB}.*" --nsTo="${target_db}.*" $drop 2>&1 | tail -n 1)"
echo "[restore] $result"

# mongorestore exits 0 even when its filters matched nothing, so a restore of
# zero documents is treated as the failure it is.
if [[ "$result" =~ ^.*[[:space:]]0\ document\(s\)\ restored ]]; then
  echo "[restore] FAILED: nothing was restored. Check SOURCE_DB (currently '${SOURCE_DB}')." >&2
  exit 1
fi

echo "[restore] done. Verify with:"
echo "  RESTORE_URI=<same uri> pnpm --filter @buildora/api verify:restore --manifest <manifest.json>"
