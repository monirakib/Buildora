/**
 * Loads a backup into an empty database and rebuilds its indexes.
 *
 * The target is named separately from MONGODB_URI on purpose, so nobody can
 * restore into the live database by forgetting a setting. In PowerShell:
 *
 *   $env:RESTORE_URI = "mongodb+srv://.../buildora_restored"
 *   pnpm --filter @buildora/api restore backups/<folder>
 *
 * See docs/backup-and-restore.md.
 */
import path from "node:path";
import mongoose from "mongoose";
import { connectDb } from "../db/mongoose";
import { allModels } from "../models";
import { restoreDatabase } from "../services/backup";

async function main() {
  const folder = process.argv[2];
  const uri = process.env.RESTORE_URI;
  if (!folder || !uri) {
    console.error("[restore] usage: set RESTORE_URI, then: pnpm restore <backup folder>");
    process.exit(1);
  }

  const started = Date.now();
  await connectDb({ uri, autoIndex: false });
  const { collections, takenAt } = await restoreDatabase(
    mongoose.connection.db!,
    path.resolve(folder)
  );
  for (const model of allModels) await model.createIndexes();

  const total = Object.values(collections).reduce((sum, count) => sum + count, 0);
  console.log(`[restore] ${total} documents restored and checked (backup of ${takenAt})`);
  console.log(`[restore] took ${Math.round((Date.now() - started) / 1000)}s, indexes included`);
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error("[restore] failed:", err instanceof Error ? err.message : err);
  await mongoose.disconnect();
  process.exit(1);
});
