# Backups and recovery

How to copy the database, how to bring it back, and what you can lose.

## Targets

| Term | Meaning                          | Our target |
| ---- | -------------------------------- | ---------- |
| RPO  | How much recent work we may lose | 24 hours   |
| RTO  | How long until we are back up    | 1 hour     |

An RPO of 24 hours only holds if somebody takes a backup every day. **Nothing
schedules backups yet.** MongoDB Atlas's free tier takes none for you, so check
which tier the cluster is on.

## What a backup holds

| Item                                       | In the backup?              |
| ------------------------------------------ | --------------------------- |
| Every collection in the database           | Yes                         |
| Indexes                                    | No, `restore` rebuilds them |
| Uploaded images and documents (Cloudinary) | No                          |
| Secrets in `.env` / Render settings        | No                          |

### Keep the keys too

Save these in a password manager, separately from the backups:

- `DATA_KEYRING`, `DATA_KEY_ACTIVE`: without them, stored NID and bank numbers
  can never be read again.
- `BLIND_INDEX_KEYRING`, `LEDGER_HMAC_KEYRING`, `LEDGER_KEY_ACTIVE` (if set):
  without the ledger key, payment records look tampered with and releases are
  refused.
- `JWT_SECRET`: on a machine with no `DATA_KEYRING`, the encryption key is
  derived from it.

## Take a backup

```bash
pnpm --filter @buildora/api backup
```

It reads the database named by `MONGODB_URI` and writes a new folder under
`apps/api/backups/`. Nothing in the database changes. Take it at a quiet time:
collections are copied one after another, not at a single instant.

The folder contains names, emails, phone numbers and password hashes, and it is
**not encrypted**. Keep it on an encrypted drive. Never commit it or send it in a
chat.

## Restore

A restore only writes into an **empty** database, so it cannot overwrite data.

1. Stop the API (on Render, suspend the service) so nothing new is written.
2. Choose a new database name on the cluster, for example `buildora_restored`.
3. In PowerShell:

   ```powershell
   $env:RESTORE_URI = "mongodb+srv://<user>:<password>@<cluster>/buildora_restored"
   pnpm --filter @buildora/api restore backups/<folder>
   ```

4. Set `MONGODB_URI` to the same address, keep the same keys, and start the API.
5. Check it worked:
   - `GET /api/health` reports the database as connected.
   - You can log in and open a project.
   - `pnpm --filter @buildora/api seal:ledger` (without `--apply`, it writes
     nothing) reports `0 failing`. Failures usually mean the keys differ.

## Practise it

A backup nobody has restored is only a hope.

- `pnpm test` restores a backup into a temporary database and compares every
  document (`apps/api/src/test/backup.test.ts`).
- Once a month, restore a real backup into a spare database and do step 5.

For scale: 20,000 test documents took about 1 second to back up and 2 seconds to
restore with indexes, on a local database. Over the internet to Atlas it will be
slower.
