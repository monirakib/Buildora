/**
 * `pnpm backup:manifest --out <file>` — describes the live database so a
 * restore of the backup taken alongside it can be checked
 * (`pnpm verify:restore`). Run by infra/backup/backup.sh right after the dump.
 *
 * Read-only: counts, index names, `$lookup`s and a cursor over the money
 * records. Connects to MONGODB_URI, or to the URI in the variable named by
 * `--uri-env`. The URI is never printed.
 *
 * The manifest holds no personal data — collection names, numbers and index
 * names only — but it sits beside the archive, so it gets the same 0600.
 */
import { writeFile } from "node:fs/promises";
import mongoose from "mongoose";
import { connectForSnapshot, takeSnapshot } from "./dbSnapshot";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const out = arg("out");
  if (!out) throw new Error("Usage: backup:manifest --out <file> [--uri-env MONGODB_URI]");
  const uriEnv = arg("uri-env") ?? "MONGODB_URI";
  const uri = process.env[uriEnv];
  if (!uri) throw new Error(`${uriEnv} is not set`);

  await connectForSnapshot(uri);
  const snapshot = await takeSnapshot();
  await writeFile(out, JSON.stringify(snapshot, null, 2), { mode: 0o600 });

  const docs = Object.values(snapshot.collections).reduce((n, c) => n + c.count, 0);
  console.log(
    `[manifest] ${Object.keys(snapshot.collections).length} collections, ${docs} documents -> ${out}`
  );
}

main()
  .catch((err) => {
    console.error("[manifest] failed:", err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
