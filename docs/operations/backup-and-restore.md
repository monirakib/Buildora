# MongoDB backup and restore

Buildora's data lives in one MongoDB Atlas database (`buildora`) on the
**shared (free) tier, which has no snapshot backups of its own**. This is the
procedure that gives it one: a logical dump with `mongodump`, encrypted, kept
off the repo, and proven by restoring it somewhere isolated and checking the
copy.

Scripts:

|                                               |                                                         |
| --------------------------------------------- | ------------------------------------------------------- |
| `infra/backup/backup.sh`                      | Dump → manifest → encrypt → checksum → prune old ones   |
| `infra/backup/restore.sh`                     | Checksum → decrypt → restore into a _separate_ database |
| `pnpm --filter @buildora/api backup:manifest` | Describe a database (run by `backup.sh`)                |
| `pnpm --filter @buildora/api verify:restore`  | Check a restored copy against its manifest              |

## What a backup contains — treat it like the database

Every user's name, email and phone; hashed passwords; NID numbers and bank
details **still encrypted** with `DATA_KEYRING`; contracts, payments and
messages. So:

- **Always set `BACKUP_PASSPHRASE`.** The archive is then AES-256 encrypted
  (OpenSSL, PBKDF2 with 200,000 iterations). Without it the script warns and
  writes plaintext.
- **Store the passphrase apart from the archives** — a password manager, not
  the same folder or bucket. Same for `DATA_KEYRING`: a restored database is
  only fully usable with the keyring that encrypted it, and losing the keyring
  makes the NID and bank fields unrecoverable **regardless of backups**. Back
  it up separately (it is already called out in `render.yaml`).
- Files are written with `umask 077` (owner-only), into `$BACKUP_DIR`
  (default `~/buildora-backups`). The script **refuses to write inside the
  repository**, and `.gitignore` also blocks archive names as a second line of
  defence. Never commit, email or paste a backup.
- The connection string is read from the environment and handed to the Mongo
  tools through a private temporary config file, never as a command-line
  argument (arguments are visible to every user via `ps`). Nothing prints it.
- Use a **read-only Atlas database user** for backups (Atlas → Database
  Access → built-in role _Read Any Database_), not the application's
  read-write user. A backup job then cannot damage the database even if its
  machine is compromised.

## Prerequisites

- MongoDB Database Tools (`mongodump`, `mongorestore`): `brew install
mongodb/brew/mongodb-database-tools`, or the package from mongodb.com for
  Linux. Verified with 100.16.1.
- `openssl` (any OpenSSL 3 / LibreSSL with `-pbkdf2`), Node 20+ and `pnpm`
  (the manifest step runs a repo script).

## Taking a backup

```bash
export MONGODB_URI='mongodb+srv://<read-only user>:<password>@<cluster>/buildora'
export BACKUP_PASSPHRASE='<long random passphrase from your password manager>'
infra/backup/backup.sh
```

Optional: `BACKUP_DIR` (where to write), `BACKUP_KEEP` (how many to keep,
default 14).

Output, for each run:

```
~/buildora-backups/buildora-20261206T173754Z.archive.gz.enc         the encrypted dump
~/buildora-backups/buildora-20261206T173754Z.archive.gz.enc.sha256  its checksum
~/buildora-backups/buildora-20261206T173754Z.manifest.json          counts/indexes/relationships to verify against
```

The dump is read-only against the database. So is the manifest step: it uses
`autoIndex: false` and `autoCreate: false` so Mongoose cannot build an index or
create a collection on the database it is describing.

### Schedule

Run it daily from a trusted machine you control, e.g. a cron entry on an
always-on box:

```cron
# 02:30 every day. Credentials come from a 0600 env file, not the crontab.
30 2 * * * . $HOME/.buildora-backup.env && /path/to/repo/infra/backup/backup.sh >> $HOME/buildora-backups/backup.log 2>&1
```

Then copy the `$BACKUP_DIR` contents somewhere off that machine (an encrypted
external drive, or a private cloud bucket). The archives are already
encrypted, so the copy destination never sees plaintext. Keep at least one
copy outside the machine that makes them.

**Recovery objectives this gives:** RPO ≤ 24 hours (at most a day's writes lost
with a daily run); RTO roughly 15 minutes for the current data size (restore of
~3,800 documents took under 10 seconds; most of the time is fetching the
archive and repointing the app). Upgrading Atlas to a dedicated tier (M10+)
adds continuous cloud backup with point-in-time restore; this procedure still
works alongside it.

## Restoring

### A restore drill (do this regularly — a backup nobody has restored is a hope)

Restore into an isolated, throwaway MongoDB — never the live cluster:

```bash
# 1. An isolated instance: local mongod, or Docker
docker run -d --name buildora-restore -p 127.0.0.1:27999:27017 mongo:8
#    (or: mongod --dbpath /tmp/restore-db --port 27999 --bind_ip 127.0.0.1)

# 2. Restore into a separate database name
export RESTORE_URI='mongodb://127.0.0.1:27999/buildora_restore'
export BACKUP_PASSPHRASE='<the passphrase>'
infra/backup/restore.sh ~/buildora-backups/buildora-<stamp>.archive.gz.enc

# 3. Verify the copy against the manifest taken with that backup
pnpm --filter @buildora/api verify:restore \
  --manifest ~/buildora-backups/buildora-<stamp>.manifest.json

# 4. Throw the copy away
docker rm -f buildora-restore
```

`restore.sh` verifies the checksum, decrypts into a private temp directory
(deleted on exit), and restores only the `buildora.*` namespaces, renamed to
the database in `RESTORE_URI`. It refuses an Atlas target unless
`ALLOW_REMOTE_RESTORE=yes`, refuses `RESTORE_URI == MONGODB_URI`, never drops
anything unless `RESTORE_DROP=yes`, and fails (exit 1) if zero documents were
restored, since `mongorestore` itself exits 0 in that case.

### What `verify:restore` checks

| Check                                                                                                                                                                                                       | Catches                                                                                                                                      |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Every collection exists with the same document count                                                                                                                                                        | A missing or partial collection                                                                                                              |
| Every index exists, by name                                                                                                                                                                                 | A lost unique index — one NID per account, one bid per contractor per tender, one claim per payable — which would silently drop an invariant |
| 16 business relationships (project→owner, proposal→project, bid→tender, milestone→build contract, order→product, message→conversation, payment→payer…) have no more dangling references than the source had | Related records lost or broken by the restore                                                                                                |
| Ledger integrity tags on contracts, structural escrows, build contracts, milestones and payment sessions verify exactly as in the source                                                                    | Any change to a protected money field — the strictest byte-for-byte check                                                                    |

It exits non-zero on any problem and lists each one. A count mismatch on a busy
collection (notifications, sessions) can mean writes landed between the dump
and the manifest; re-run the backup at a quiet time to confirm.

### Real disaster recovery

1. Stop writes: suspend the Render service.
2. Restore into a **new** database (e.g. `buildora_recovered`) on the cluster:
   `ALLOW_REMOTE_RESTORE=yes RESTORE_URI='mongodb+srv://…/buildora_recovered' infra/backup/restore.sh <archive>`
3. `verify:restore` against it.
4. Point `MONGODB_URI` on Render at `buildora_recovered`, make sure
   `DATA_KEYRING` is the same keyring the backup was taken under, and resume.
   Run `pnpm ensure:indexes` if the restore was told to skip indexes.
5. Keep the damaged database until you're sure you don't need anything from it.

## Restore test performed — 6 December 2026

Run with the scripts above against the live Atlas database (read-only dump),
restored into an isolated local `mongod` 8.2.6 bound to 127.0.0.1:

| Step                                                                                                 | Result                                                                                                                                   |
| ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `backup.sh`                                                                                          | 59 collections, 3,757 documents; encrypted archive 320 KB; all files mode 0600 in a 0700 directory; no plaintext left                    |
| `restore.sh`                                                                                         | Checksum OK; 3,757 documents restored, 0 failed                                                                                          |
| `verify:restore`                                                                                     | **PASSED** — 59 collections and counts match, all indexes present, 16 relationships no worse than source, 5 sealed ledger records verify |
| Wrong passphrase                                                                                     | Refused (exit 1)                                                                                                                         |
| Atlas as restore target                                                                              | Refused                                                                                                                                  |
| Wrong `SOURCE_DB`                                                                                    | Restored nothing, wrote nothing, exit 1                                                                                                  |
| Deliberately damaged copy (one milestone amount changed, one user deleted, one unique index dropped) | `verify:restore` **FAILED** with 8 findings naming all three                                                                             |

Two defects were found by the drill and fixed before it passed: a
database-qualified `RESTORE_URI` made `mongorestore` silently restore nothing
(exit 0), and without `--nsInclude` an unmatched namespace was restored
un-renamed into the source's database name on the target server.

The archive, manifest, passphrase and restored copy were deleted after the
test.
