/** A backup is only worth something if it can be restored, so restore one. */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import type { MongoMemoryServer } from "mongodb-memory-server-core";
import { useThrowawayDb } from "./harness";

let mongo: MongoMemoryServer;
let folder = "";

beforeAll(async () => {
  mongo = await useThrowawayDb();
  await mongoose.connect(process.env.MONGODB_URI!);
  folder = await mkdtemp(path.join(tmpdir(), "buildora-backup-"));
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
  if (folder) await rm(folder, { recursive: true, force: true });
});

describe("backup and restore", () => {
  it("brings every document back exactly, and never overwrites data", async () => {
    const { backupDatabase, restoreDatabase } = await import("../services/backup");
    const live = mongoose.connection.db!;
    const owner = new mongoose.Types.ObjectId();
    await live.collection("projects").insertOne({
      owner,
      title: "বাড়ি, with a\nsecond line",
      createdAt: new Date("2026-01-02T03:04:05.678Z"),
      payments: [{ amountBdt: 150000.5, at: new Date() }],
      note: null,
    });
    // More than one insert batch.
    await live
      .collection("messages")
      .insertMany(Array.from({ length: 1201 }, (_, n) => ({ n, from: owner })));

    const manifest = await backupDatabase(live, folder);
    expect(manifest.collections).toMatchObject({ projects: 1, messages: 1201 });

    const copy = mongoose.connection.useDb("buildora_restored").db!;
    await restoreDatabase(copy, folder);

    for (const name of ["projects", "messages"]) {
      const read = (db: mongoose.mongo.Db) => db.collection(name).find().sort({ _id: 1 }).toArray();
      expect(await read(copy)).toEqual(await read(live));
    }
    const project = await copy.collection("projects").findOne();
    expect(project!.owner).toBeInstanceOf(mongoose.mongo.ObjectId);
    expect(project!.createdAt).toBeInstanceOf(Date);

    await expect(restoreDatabase(copy, folder)).rejects.toThrow("already has data");
  });
});
