/**
 * Saves a copy of the database to a folder.
 *
 *   pnpm --filter @buildora/api backup
 *
 * Reads only; nothing in the database changes. The copy holds people's personal
 * details, so keep it private (apps/api/backups is git-ignored).
 * See docs/backup-and-restore.md.
 */
import path from "node:path";
import mongoose from "mongoose";
import { connectDb } from "../db/mongoose";
import { backupDatabase } from "../services/backup";

async function main() {
  if (!(await connectDb({ autoIndex: false }))) {
    console.error("[backup] MONGODB_URI is not set, there is nothing to back up.");
    process.exit(1);
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, "-"); // safe in a folder name
  const dir = path.resolve("backups", stamp);
  const { collections } = await backupDatabase(mongoose.connection.db!, dir);

  const total = Object.values(collections).reduce((sum, count) => sum + count, 0);
  console.log(`[backup] ${total} documents from ${Object.keys(collections).length} collections`);
  console.log(`[backup] saved to ${dir}`);
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error("[backup] failed:", err);
  await mongoose.disconnect();
  process.exit(1);
});
