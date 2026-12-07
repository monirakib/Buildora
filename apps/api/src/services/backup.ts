/**
 * Copying the whole database to files, and back again.
 *
 * Each collection becomes one file with one document per line, written as
 * MongoDB "Extended JSON". Plain JSON would turn every id and date into a
 * string; Extended JSON remembers what they were.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import mongoose from "mongoose";

const { EJSON } = mongoose.mongo.BSON;
type Db = mongoose.mongo.Db;

export interface BackupManifest {
  takenAt: string;
  database: string;
  /** Collection name → how many documents it held. */
  collections: Record<string, number>;
}

export async function backupDatabase(db: Db, dir: string): Promise<BackupManifest> {
  await mkdir(dir, { recursive: true });
  const manifest: BackupManifest = {
    takenAt: new Date().toISOString(),
    database: db.databaseName,
    collections: {},
  };

  for (const { name, type } of await db.listCollections().toArray()) {
    if (type !== "collection" || name.startsWith("system.")) continue;
    const documents = await db.collection(name).find().toArray();
    const lines = documents.map((doc) => EJSON.stringify(doc, { relaxed: false }));
    await writeFile(path.join(dir, `${name}.jsonl`), lines.join("\n"), "utf8");
    manifest.collections[name] = documents.length;
  }

  // Written last, so a folder without it is a backup that never finished.
  await writeFile(path.join(dir, "manifest.json"), JSON.stringify(manifest, null, 2), "utf8");
  return manifest;
}

/** Loads a backup into an empty database and checks that every document arrived. */
export async function restoreDatabase(db: Db, dir: string): Promise<BackupManifest> {
  const manifest: BackupManifest = JSON.parse(
    await readFile(path.join(dir, "manifest.json"), "utf8")
  );

  // Never write over data: a restore goes into a new database, and the app is
  // pointed at it afterwards.
  for (const { name } of await db.listCollections().toArray()) {
    if ((await db.collection(name).countDocuments({}, { limit: 1 })) > 0) {
      throw new Error(`"${db.databaseName}" already has data (in "${name}"). Use an empty one.`);
    }
  }

  for (const [name, expected] of Object.entries(manifest.collections)) {
    const text = await readFile(path.join(dir, `${name}.jsonl`), "utf8");
    const documents = text
      .split("\n")
      .filter(Boolean)
      .map((line) => EJSON.parse(line, { relaxed: false }) as mongoose.mongo.Document);

    // In batches: one request has a size limit.
    for (let i = 0; i < documents.length; i += 500) {
      await db.collection(name).insertMany(documents.slice(i, i + 500));
    }

    const restored = await db.collection(name).countDocuments();
    if (restored !== expected) {
      throw new Error(`${name}: restored ${restored} documents, the backup had ${expected}`);
    }
  }
  return manifest;
}
