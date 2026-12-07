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

// DAP zones, RAJUK fee rules and BOQ rates, loaded by the same scripts the real
// app uses.
for (const script of ["seed-permits", "seed-build"]) {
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

await connectDb({ autoIndex: true });

const passwordHash = await hashPassword(DEMO_PASSWORD);
const account = (username: string, name: string, role: UserRole) =>
  User.create({
    name,
    username,
    email: `${username}@example.test`,
    emailVerifiedAt: new Date(),
    passwordHash,
    role,
    verificationStatus: VerificationStatus.APPROVED,
  });

const owner = await account("demo_owner", "Rahim Uddin", UserRole.LAND_OWNER);
const architect = await account("demo_architect", "Nadia Karim", UserRole.ARCHITECT);
await account("demo_contractor", "Karim Builders", UserRole.CONTRACTOR);
await account("demo_admin", "Platform Supervisor", UserRole.ADMIN);
const supplier = await account("demo_supplier", "Dhaka Materials", UserRole.SUPPLIER);

await Product.create({
  seller: supplier._id,
  name: "Demo Portland Cement",
  category: ProductCategory.CEMENT,
  unit: "bag",
  priceBdt: 550,
});

// A project that already has its architect, for the studio and tender journeys.
const project = await Project.create({
  owner: owner._id,
  architect: architect._id,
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
  owner: owner._id,
  title: "Foundation and frame works",
  scope: "Foundation, columns, beams and slabs for the four storey house.",
  deadlineAt: new Date(Date.now() + 14 * 86_400_000),
  items: [{ id: "item-1", description: "RCC concrete work", unit: "cft", quantity: 1000 }],
  status: TenderStatus.DRAFT,
});

const server = createServer(createApp());
attachSignaling(server);
server.listen(PORT, () => console.log(`[demo] API ready on http://localhost:${PORT}`));
