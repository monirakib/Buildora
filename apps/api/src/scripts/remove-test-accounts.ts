/**
 * Removes the accounts an integration test once wrote into the real database
 * by mistake, and everything they created. Run from apps/api:
 *
 *   pnpm cleanup:test-accounts           lists what would be deleted, changes nothing
 *   pnpm cleanup:test-accounts --apply   deletes it
 *
 * What happened: on 2026-12-10 a test file imported app code before the test
 * harness had swapped in its throwaway database, so the app used apps/api/.env
 * and wrote three verified users (with the public test password) plus their
 * projects, tenders, bids, contracts and milestones into it. The harness now
 * refuses to run in that state (see useThrowawayDb in test/harness.ts).
 *
 * Only these three usernames, and records that belong to them, are touched.
 * Their emails all end in @example.test, which is checked too, so a real
 * person who happened to pick one of these usernames is never matched.
 */
import mongoose, { type Types } from "mongoose";
import { connectDb } from "../db/mongoose";

const USERNAMES = ["photoowner", "photocontractor", "photoengineer"];
const apply = process.argv.includes("--apply");

async function main() {
  if (!(await connectDb())) {
    console.error("No database connection, set MONGODB_URI first.");
    process.exit(1);
  }
  const db = mongoose.connection.db!;

  const users = await db
    .collection("users")
    .find(
      { username: { $in: USERNAMES }, email: { $regex: /@example\.test$/ } },
      { projection: { username: 1, email: 1 } }
    )
    .toArray();
  if (users.length === 0) {
    console.log("None of the test accounts are in this database. Nothing to do.");
    return;
  }
  const userIds = users.map((u) => u._id as Types.ObjectId);
  const projectIds = (
    await db
      .collection("projects")
      .find({ owner: { $in: userIds } }, { projection: { _id: 1 } })
      .toArray()
  ).map((p) => p._id);

  // Each collection, and the filter that picks out only the test accounts' records.
  const targets: [string, object][] = [
    ["milestones", { project: { $in: projectIds } }],
    ["buildcontracts", { client: { $in: userIds } }],
    ["bids", { contractor: { $in: userIds } }],
    ["tenders", { owner: { $in: userIds } }],
    ["projects", { _id: { $in: projectIds } }],
    ["notifications", { $or: [{ user: { $in: userIds } }, { actor: { $in: userIds } }] }],
    ["sessions", { user: { $in: userIds } }],
    ["users", { _id: { $in: userIds } }],
  ];

  console.log(`Test accounts found: ${users.map((u) => `${u.username} <${u.email}>`).join(", ")}`);
  for (const [collection, filter] of targets) {
    const count = await db.collection(collection).countDocuments(filter);
    if (apply) {
      const { deletedCount } = await db.collection(collection).deleteMany(filter);
      console.log(`${collection}: deleted ${deletedCount}`);
    } else {
      console.log(`${collection}: ${count} would be deleted`);
    }
  }
  if (!apply) console.log("\nNothing was changed. Run again with --apply to delete these.");
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
