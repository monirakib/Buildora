/**
 * A complete, disposable copy of the API for the end-to-end demo journeys:
 * temporary database, demo accounts, no outside services. Playwright starts
 * this itself (apps/web/playwright.config.ts); it can also be run by hand:
 *
 *   pnpm --filter ./apps/api demo:server
 *
 * Everything is recreated on every start, so a demo always begins the same way.
 */
import { spawnSync } from "node:child_process";
import { createServer } from "node:http";
import {
  BuildingType,
  ProductCategory,
  ProjectStatus,
  TenderStatus,
  UserRole,
  VerificationStatus,
} from "@buildora/shared";
import { useThrowawayDb } from "./harness";

// Not a secret: these accounts exist only in the temporary database above.
const DEMO_PASSWORD = "demo-password-123";
const PORT = 4100;

await useThrowawayDb({
  PORT: String(PORT),
  CORS_ORIGIN: "http://localhost:3100",
  WEB_BASE_URL: "http://localhost:3100",
  API_BASE_URL: `http://localhost:${PORT}`,
});

// DAP zones, RAJUK fee rules, BOQ rates and their cost breakdowns, loaded by the
// same scripts the real app uses.
for (const script of ["seed-permits", "seed-build", "seed-market-prices"]) {
  const seeded = spawnSync("pnpm", ["exec", "tsx", `src/scripts/${script}.ts`], {
    stdio: "inherit",
    shell: true,
    env: process.env,
  });
  if (seeded.status !== 0) throw new Error(`Couldn't run ${script}`);
}

// App code is imported only now, after the settings above are in place.
const { connectDb } = await import("../db/mongoose");
const { createApp } = await import("../app");
const { attachSignaling } = await import("../realtime/signaling");
const { User } = await import("../models/User");
const { Project } = await import("../models/Project");
const { Product } = await import("../models/Product");
const { Tender } = await import("../models/Tender");
const { hashPassword } = await import("../services/password");
const { seedDemoData } = await import("../scripts/demo-data");

await connectDb({ autoIndex: true });

// A project at every stage, with the people and listings they need.
const people = await seedDemoData(DEMO_PASSWORD);

// The rest is only for this throwaway copy. An admin account is never part of
// the shared demo data, because that can be loaded into a real database.
await User.create({
  name: "Platform Supervisor",
  username: "demo_admin",
  email: "demo_admin@example.test",
  emailVerifiedAt: new Date(),
  passwordHash: await hashPassword(DEMO_PASSWORD),
  role: UserRole.ADMIN,
  verificationStatus: VerificationStatus.APPROVED,
});

// The listing and the project that the end-to-end journeys change as they go.
await Product.create({
  seller: people.supplier,
  name: "Demo Portland Cement",
  category: ProductCategory.CEMENT,
  unit: "bag",
  priceBdt: 550,
});

const project = await Project.create({
  owner: people.owner,
  architect: people.architect,
  title: "Lakeview Family House",
  description: "A four storey family house in Uttara.",
  address: "Road 7, Sector 4",
  areaName: "Uttara",
  landAreaKatha: 5,
  buildingType: BuildingType.RESIDENTIAL,
  floors: 4,
  status: ProjectStatus.DESIGN_IN_PROGRESS,
});

await Tender.create({
  project: project._id,
  owner: people.owner,
  title: "Foundation and frame works",
  scope: "Foundation, columns, beams and slabs for the four storey house.",
  deadlineAt: new Date(Date.now() + 14 * 86_400_000),
  items: [{ id: "item-1", description: "RCC concrete work", unit: "cft", quantity: 1000 }],
  status: TenderStatus.DRAFT,
});

const server = createServer(createApp());
attachSignaling(server);
server.listen(PORT, () => console.log(`[demo] API ready on http://localhost:${PORT}`));
