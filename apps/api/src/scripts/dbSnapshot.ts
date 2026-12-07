import dns from "node:dns";
import mongoose from "mongoose";
import { env } from "../config/env";
import { Bid } from "../models/Bid";
import { BuildContract } from "../models/BuildContract";
import { Contract } from "../models/Contract";
import { Conversation } from "../models/Conversation";
import { MarketOrder } from "../models/MarketOrder";
import { Message } from "../models/Message";
import { Milestone } from "../models/Milestone";
import { PaymentSession } from "../models/PaymentSession";
import { Product } from "../models/Product";
import { Project } from "../models/Project";
import { Proposal } from "../models/Proposal";
import { StructuralEngagement } from "../models/StructuralEngagement";
import { Tender } from "../models/Tender";
import { User } from "../models/User";
import type { Sealed } from "../services/ledgerIntegrity";

/**
 * A description of a database that a restore can be checked against.
 *
 * Shared by `backup:manifest` (run against the live database right after a
 * dump) and `verify:restore` (run against the restored copy). It is read-only
 * by construction: counts, index names, `$lookup`s and a cursor over the money
 * records — no write of any kind — so pointing it at production is safe.
 *
 * Four things are recorded, because a restore can go wrong in four ways:
 *
 *   - **counts** per collection — a collection missing or short;
 *   - **index names** — mongorestore rebuilds indexes from metadata, and a
 *     missing unique index (one NID per account, one bid per contractor per
 *     tender, one claim per payable) would be a silent loss of an invariant;
 *   - **dangling references** — a project whose owner is missing, a bid whose
 *     tender is gone, an order for a product that isn't there. Recorded on the
 *     source too, since a live database can already hold a few, so the check
 *     is "no worse than the source" rather than "zero";
 *   - **ledger integrity** — the HMAC tags on contracts, escrows, milestones and
 *     payment sessions. They only verify if every protected field came back
 *     byte-for-byte, so this is the strictest check of the five money models.
 */

export interface Snapshot {
  generatedAt: string;
  database: string;
  collections: Record<string, { count: number; indexes: string[] }>;
  references: Record<string, number>;
  ledger: Record<string, { OK: number; UNSEALED: number; TAMPERED: number }>;
}

/** The relationships the business depends on: [model, field, target model]. */
const REFERENCES: [mongoose.Model<never>, string, mongoose.Model<never>][] = [
  [Project as never, "owner", User as never],
  [Proposal as never, "project", Project as never],
  [Proposal as never, "architect", User as never],
  [Contract as never, "project", Project as never],
  [Contract as never, "client", User as never],
  [StructuralEngagement as never, "project", Project as never],
  [Tender as never, "project", Project as never],
  [Bid as never, "tender", Tender as never],
  [Bid as never, "contractor", User as never],
  [BuildContract as never, "project", Project as never],
  [Milestone as never, "buildContract", BuildContract as never],
  [Product as never, "seller", User as never],
  [MarketOrder as never, "buyer", User as never],
  [MarketOrder as never, "product", Product as never],
  [PaymentSession as never, "payer", User as never],
  [Message as never, "conversation", Conversation as never],
];

const LEDGER_MODELS: mongoose.Model<never>[] = [
  Contract as never,
  StructuralEngagement as never,
  BuildContract as never,
  Milestone as never,
  PaymentSession as never,
];

/**
 * Connects the default Mongoose connection to `uri` for a script.
 *
 * Both flags matter, because this is pointed at production: `autoIndex: false`
 * stops Mongoose building the imported models' indexes, and `autoCreate:
 * false` stops it creating a collection for every imported model that doesn't
 * exist yet. Without them "read-only" would only be true of the queries.
 */
export async function connectForSnapshot(uri: string) {
  if (env.DNS_SERVERS) dns.setServers(env.DNS_SERVERS.split(",").map((s) => s.trim()));
  await mongoose.connect(uri, { autoIndex: false, autoCreate: false, maxPoolSize: 4 });
}

export async function takeSnapshot(): Promise<Snapshot> {
  const db = mongoose.connection.db!;

  const collections: Snapshot["collections"] = {};
  const names = (await db.listCollections({}, { nameOnly: true }).toArray())
    .map((c) => c.name)
    .filter((n) => !n.startsWith("system."))
    .sort();
  for (const name of names) {
    const col = db.collection(name);
    const [count, indexes] = await Promise.all([col.countDocuments(), col.indexes()]);
    collections[name] = { count, indexes: indexes.map((i) => String(i.name)).sort() };
  }

  const references: Snapshot["references"] = {};
  for (const [model, field, target] of REFERENCES) {
    const key = `${model.collection.name}.${field} -> ${target.collection.name}`;
    const [row] = await model.collection
      .aggregate<{ n: number }>([
        { $match: { [field]: { $ne: null } } },
        {
          $lookup: {
            from: target.collection.name,
            localField: field,
            foreignField: "_id",
            as: "_ref",
          },
        },
        { $match: { _ref: { $size: 0 } } },
        { $count: "n" },
      ])
      .toArray();
    references[key] = row?.n ?? 0;
  }

  const ledger: Snapshot["ledger"] = {};
  for (const model of LEDGER_MODELS) {
    const tally = { OK: 0, UNSEALED: 0, TAMPERED: 0 };
    for await (const doc of model.find().cursor()) {
      tally[(doc as unknown as Sealed).integrityVerdict()] += 1;
    }
    ledger[model.modelName] = tally;
  }

  return {
    generatedAt: new Date().toISOString(),
    database: db.databaseName,
    collections,
    references,
    ledger,
  };
}

/** Every way `restored` falls short of `source`. Empty means it holds up. */
export function compareSnapshots(source: Snapshot, restored: Snapshot): string[] {
  const problems: string[] = [];

  for (const [name, want] of Object.entries(source.collections)) {
    const got = restored.collections[name];
    if (!got) {
      problems.push(`collection ${name} is missing`);
      continue;
    }
    if (got.count !== want.count) {
      problems.push(`collection ${name}: ${got.count} documents, expected ${want.count}`);
    }
    const missing = want.indexes.filter((i) => !got.indexes.includes(i));
    if (missing.length) problems.push(`collection ${name}: missing indexes ${missing.join(", ")}`);
  }

  for (const [key, before] of Object.entries(source.references)) {
    const after = restored.references[key] ?? 0;
    if (after > before) {
      problems.push(`reference ${key}: ${after} dangling, source had ${before}`);
    }
  }

  for (const [model, want] of Object.entries(source.ledger)) {
    const got = restored.ledger[model];
    if (!got) {
      problems.push(`ledger ${model}: not checked`);
      continue;
    }
    if (got.TAMPERED > want.TAMPERED) {
      problems.push(
        `ledger ${model}: ${got.TAMPERED} records fail their integrity tag, source had ${want.TAMPERED}`
      );
    }
    if (got.OK !== want.OK) {
      problems.push(`ledger ${model}: ${got.OK} verified records, expected ${want.OK}`);
    }
  }

  return problems;
}
