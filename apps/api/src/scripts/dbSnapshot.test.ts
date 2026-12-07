import { describe, expect, it } from "vitest";
import { compareSnapshots, type Snapshot } from "./dbSnapshot";

/**
 * The restore check's judgement, without a database: what counts as a
 * restore that holds up and what doesn't. (The full drill — a real dump
 * restored into a real mongod — is described in
 * docs/operations/backup-and-restore.md.)
 */

const source: Snapshot = {
  generatedAt: "2026-12-06T00:00:00.000Z",
  database: "buildora",
  collections: {
    users: { count: 27, indexes: ["_id_", "email_1", "profile.nidKeyBlind_1"] },
    bids: { count: 1, indexes: ["_id_", "tender_1_contractor_1"] },
  },
  references: { "projects.owner -> users": 0, "contracts.client -> users": 1 },
  ledger: { Milestone: { OK: 2, UNSEALED: 0, TAMPERED: 0 } },
};

const clone = (): Snapshot => JSON.parse(JSON.stringify(source));

describe("compareSnapshots", () => {
  it("passes an identical restore", () => {
    expect(compareSnapshots(source, { ...clone(), database: "buildora_restore" })).toEqual([]);
  });

  it("tolerates references that were already dangling in the source", () => {
    expect(compareSnapshots(source, clone())).toEqual([]);
  });

  it("reports a missing collection, a short count and a lost unique index", () => {
    const restored = clone();
    delete restored.collections.bids;
    restored.collections.users = { count: 26, indexes: ["_id_", "email_1"] };
    expect(compareSnapshots(source, restored)).toEqual([
      "collection users: 26 documents, expected 27",
      "collection users: missing indexes profile.nidKeyBlind_1",
      "collection bids is missing",
    ]);
  });

  it("reports new dangling references and records that no longer verify", () => {
    const restored = clone();
    restored.references["projects.owner -> users"] = 3;
    restored.ledger.Milestone = { OK: 1, UNSEALED: 0, TAMPERED: 1 };
    expect(compareSnapshots(source, restored)).toEqual([
      "reference projects.owner -> users: 3 dangling, source had 0",
      "ledger Milestone: 1 records fail their integrity tag, source had 0",
      "ledger Milestone: 1 verified records, expected 2",
    ]);
  });
});
