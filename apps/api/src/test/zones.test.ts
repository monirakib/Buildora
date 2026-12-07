/**
 * Zones across all of Bangladesh: the seed script covers every district, the
 * lookup picks the right one, and a district with no official limit never gets
 * a made-up number.
 */
import { spawnSync } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BD_ALL_DISTRICTS, BuildingType, UserRole } from "@buildora/shared";
import { startTestApi, type TestApi } from "./harness";

let api: TestApi;
type User = Awaited<ReturnType<TestApi["createUser"]>>;
let admin: User;
let owner: User;

/** Runs the real script against the throwaway database set up by the harness. */
function seed() {
  const run = spawnSync("pnpm", ["exec", "tsx", "src/scripts/seed-permits.ts"], {
    shell: true,
    env: process.env,
    encoding: "utf8",
  });
  expect(run.status, run.stderr).toBe(0);
}

beforeAll(async () => {
  api = await startTestApi();
  admin = await api.createUser("boss", UserRole.ADMIN);
  owner = await api.createUser("owner", UserRole.LAND_OWNER);
  seed();
}, 120_000);

afterAll(async () => {
  await api?.stop();
});

const zones = async (query = "") =>
  (await api.call("GET", `/permits/dap-zones?${query}`)).body.data.zones;

const zoneFor = async (area: string, address = "") => {
  const query = new URLSearchParams({ area, address });
  return (await api.call("GET", `/permits/dap-zone-for?${query}`)).body.data.zone;
};

describe("the seeded records", () => {
  it("cover all 64 districts, without inventing limits for them", async () => {
    const all = await zones();
    expect(all).toHaveLength(8 + 64);
    for (const district of BD_ALL_DISTRICTS) {
      const record = all.find((z: any) => z.areaName === district);
      expect(record, district).toMatchObject({ district, authority: expect.any(String) });
      expect(record.maxFar, district).toBeUndefined();
    }
  });

  it("filter by district and accept old spellings", async () => {
    expect(await zones("district=Dhaka")).toHaveLength(9);
    expect(await zones("search=comilla")).toMatchObject([{ areaName: "Cumilla" }]);
  });
});

describe("which record covers a plot", () => {
  it.each([
    ["Gulshan 2", "", "Gulshan"],
    ["Mirpur, Dhaka", "", "Mirpur"],
    ["Chittagong", "", "Chattogram"],
    ["Sherpur, Bogura", "", "Bogura"],
    ["Agrabad", "Agrabad, Chattogram District, Chattogram Division, Bangladesh", "Chattogram"],
    // A Mirpur in Kushtia must not get the limits of Mirpur in Dhaka.
    ["Mirpur", "Mirpur, Kushtia District, Khulna Division, Bangladesh", "Kushtia"],
  ])("%s %s -> %s", async (area, address, expected) => {
    expect(await zoneFor(area, address)).toMatchObject({ areaName: expected });
  });

  it("does not mistake a district for an area that merely contains its name", async () => {
    const { DapZone } = await import("../models/DapZone");
    const old = await DapZone.create({
      areaName: "Old Dhaka",
      zoneCode: "DAP-OLD",
      district: "Dhaka",
    });
    expect(await zoneFor("Dhaka")).toMatchObject({ areaName: "Dhaka" });
    expect(await zoneFor("Old Dhaka")).toMatchObject({ areaName: "Old Dhaka" });
    await old.deleteOne();
  });

  it("says nothing for a place it doesn't know", async () => {
    expect(await zoneFor("Atlantis")).toBeNull();
    // An upazila in Dhaka, not the district of Chapai Nawabganj.
    expect(await zoneFor("Nawabganj")).toBeNull();
  });
});

describe("a district with no limit on record", () => {
  it("gets a warning and no figures from the brief check", async () => {
    const res = await api.call("POST", "/assistant/brief-coach", owner.token, {
      areaName: "Barguna",
      landAreaKatha: 3,
      floors: 4,
    });
    expect(res.status, res.text).toBe(200);
    const { coach } = res.body.data;
    expect(coach).toMatchObject({ maxFloorAreaSqm: null, permitFeeBdt: null });
    expect(coach.checks.map((c: any) => c.id)).toContain("NO_ZONE_RECORD");
  });

  it("is not checked against anything in the design studio", async () => {
    const { Project } = await import("../models/Project");
    const project = await Project.create({
      owner: owner.id,
      title: "House",
      description: "A test house",
      address: "Station Road",
      areaName: "Barguna",
      landAreaKatha: 3,
      buildingType: BuildingType.RESIDENTIAL,
      floors: 2,
    });
    const res = await api.call("GET", `/projects/${project.id}/floor-plans`, owner.token);
    expect(res.status, res.text).toBe(200);
    expect(res.body.data.compliance.verdict).toBe("no-zone");
  });
});

describe("the supervisor", () => {
  const blank = {
    areaName: "Agrabad",
    zoneCode: "CTG-01",
    district: "Chattogram",
    authority: "CDA",
    landUse: "",
    maxFar: "",
    maxGroundCoveragePct: "",
    maxFloors: "",
    notes: "",
  };

  it("can add a record, give it limits, and take them away again", async () => {
    const half = await api.call("POST", "/permits/dap-zones", admin.token, {
      ...blank,
      maxFar: "3",
    });
    expect(half.status, half.text).toBe(400);

    const created = await api.call("POST", "/permits/dap-zones", admin.token, blank);
    expect(created.status, created.text).toBe(201);
    const path = `/permits/dap-zones/${created.body.data.zone.id}`;

    const filled = { ...blank, maxFar: "3", maxGroundCoveragePct: "60" };
    await api.call("PATCH", path, admin.token, filled);
    expect(await zoneFor("Agrabad")).toMatchObject({ maxFar: 3, maxGroundCoveragePct: 60 });

    await api.call("PATCH", path, admin.token, blank);
    expect((await zoneFor("Agrabad")).maxFar).toBeUndefined();
  });

  it("keeps their edits when the seed script runs again", async () => {
    const { DapZone } = await import("../models/DapZone");
    await DapZone.updateOne({ areaName: "Sylhet" }, { notes: "Edited by hand" });
    const before = await DapZone.countDocuments();

    seed();

    expect(await DapZone.countDocuments()).toBe(before);
    expect(await DapZone.findOne({ areaName: "Sylhet" })).toMatchObject({
      notes: "Edited by hand",
    });
  }, 60_000);
});
