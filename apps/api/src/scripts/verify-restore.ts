/**
 * `pnpm verify:restore --manifest <file>` — checks a restored database against
 * the manifest written when its backup was taken.
 *
 * Connects to RESTORE_URI (never MONGODB_URI: the point is to look at the
 * copy, and a check that quietly read production would pass for the wrong
 * reason). Read-only, like the manifest. Exits non-zero on any shortfall, so
 * it can gate a scripted restore drill.
 *
 * See docs/operations/backup-and-restore.md for what each check means.
 */
import { readFile } from "node:fs/promises";
import mongoose from "mongoose";
import { compareSnapshots, connectForSnapshot, takeSnapshot, type Snapshot } from "./dbSnapshot";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const manifestPath = arg("manifest");
  if (!manifestPath) throw new Error("Usage: verify:restore --manifest <file>");
  const uri = process.env.RESTORE_URI;
  if (!uri) throw new Error("RESTORE_URI is not set — point it at the restored copy");
  if (process.env.MONGODB_URI && uri === process.env.MONGODB_URI) {
    throw new Error("RESTORE_URI is the live database. Verify the restored copy, not the source.");
  }

  const source = JSON.parse(await readFile(manifestPath, "utf8")) as Snapshot;
  await connectForSnapshot(uri);
  const restored = await takeSnapshot();
  const problems = compareSnapshots(source, restored);

  const docs = Object.values(restored.collections).reduce((n, c) => n + c.count, 0);
  const refs = Object.keys(restored.references).length;
  const sealed = Object.values(restored.ledger).reduce((n, l) => n + l.OK, 0);
  console.log(
    `[verify] ${restored.database}: ${Object.keys(restored.collections).length} collections, ` +
      `${docs} documents, ${refs} relationships checked, ${sealed} ledger records verified`
  );

  if (problems.length) {
    console.error(`[verify] FAILED — ${problems.length} problem(s):`);
    for (const p of problems) console.error(`  - ${p}`);
    process.exitCode = 1;
    return;
  }
  console.log("[verify] PASSED — the restore matches the backup's manifest");
}

main()
  .catch((err) => {
    console.error("[verify] failed:", err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
