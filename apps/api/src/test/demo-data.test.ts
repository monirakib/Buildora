/**
 * The demo data: a project at every stage, each one opening through the real
 * API, money records that pass their integrity check, and a removal that takes
 * the demo away without touching anybody else's records.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BuildingType, ProjectStatus, UserRole } from "@buildora/shared";
import { startTestApi, type TestApi } from "./harness";

let api: TestApi;
let demo: typeof import("../scripts/demo-data");
let models: typeof import("../models");
let token = "";
const PASSWORD = "demo-data-test-password";

beforeAll(async () => {
  api = await startTestApi();
  demo = await import("../scripts/demo-data");
  models = await import("../models");
}, 120_000);

afterAll(async () => {
  await api?.stop();
});

/** A collection by model name, for checks that span many of them. */
const collection = (name: string) =>
  models.allModels.find((m) => m.modelName === name) as unknown as import("mongoose").Model<any>;

describe("demo data", () => {
  it("has a project at every stage of the journey", async () => {
    await demo.seedDemoData(PASSWORD);

    const stages = await collection("Project").distinct("status");
    const expected = Object.values(ProjectStatus).filter((s) => s !== ProjectStatus.ARCHIVED);
    expect(stages.sort()).toEqual(expected.sort());
  });

  it("opens every project for its owner", async () => {
    const login = await api.call("POST", "/auth/login", undefined, {
      identifier: "demo_owner",
      password: PASSWORD,
    });
    expect(login.status, login.text).toBe(200);
    token = login.body.data.token;

    const mine = await api.call("GET", "/projects/mine", token);
    expect(mine.status, mine.text).toBe(200);

    for (const project of await collection("Project").find()) {
      const parts = [
        `/projects/${project.id}`,
        `/projects/${project.id}/contract`,
        `/projects/${project.id}/tender`,
        `/projects/${project.id}/build`,
        `/projects/${project.id}/diary`,
        `/projects/${project.id}/handover`,
        `/projects/${project.id}/floor-plans`,
        `/projects/${project.id}/studio`,
        `/projects/${project.id}/studio/comments`,
        `/projects/${project.id}/materials`,
        `/structural/project/${project.id}`,
      ];
      for (const path of parts) {
        const res = await api.call("GET", path, token);
        // 404 is fine: not every stage has a tender or a handover yet.
        expect([200, 404], `${project.title} ${path}: ${res.text}`).toContain(res.status);
      }
    }
  });

  it("writes money records that pass their integrity check", async () => {
    for (const name of ["Contract", "StructuralEngagement", "BuildContract", "Milestone"]) {
      const records = await collection(name).find();
      expect(records.length, name).toBeGreaterThan(0);
      for (const record of records) expect(record.integrityVerdict(), name).toBe("OK");
    }
  });

  it("refuses to load twice", async () => {
    await expect(demo.seedDemoData(PASSWORD)).rejects.toThrow(/already exist/);
  });

  it("removes the demo and leaves other people's records", async () => {
    const real = await api.createUser("real_owner", UserRole.LAND_OWNER);
    const architect = await collection("User").findOne({ username: "demo_architect" });
    // A real person who hired a demo architect keeps their project.
    const theirs = await collection("Project").create({
      owner: real.id,
      architect: architect!._id,
      title: "A real house",
      description: "Not part of the demo",
      address: "Road 1",
      areaName: "Uttara",
      landAreaKatha: 3,
      buildingType: BuildingType.RESIDENTIAL,
      floors: 2,
    });
    await collection("FloorPlan").create({ project: theirs._id, level: 0, updatedBy: real.id });

    const gone = await demo.removeDemoData();
    expect(gone).toEqual({ users: demo.DEMO_USERNAMES.length, projects: 8 });

    expect(await collection("Project").distinct("title")).toEqual(["A real house"]);
    expect(await collection("FloorPlan").countDocuments()).toBe(1);
    expect(await collection("User").distinct("username")).toEqual(["real_owner"]);
    for (const name of ["Contract", "Milestone", "Bid", "Tender", "Product", "DesignComment"]) {
      expect(await collection(name).countDocuments(), name).toBe(0);
    }
  });
});
