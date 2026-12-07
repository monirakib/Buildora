/**
 * Who can record site attendance: the people on the project, including the
 * contractor whose crews are the ones arriving, and nobody else.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BuildingType, LabourTrade, UserRole } from "@buildora/shared";
import { startTestApi, type TestApi } from "./harness";

let api: TestApi;
let contractor: Awaited<ReturnType<TestApi["createUser"]>>;
let stranger: Awaited<ReturnType<TestApi["createUser"]>>;
let path = "";

const crew = { trade: Object.values(LabourTrade)[0], count: 6, lat: 23.8759, lng: 90.3795 };

beforeAll(async () => {
  api = await startTestApi();
  const { Project } = await import("../models/Project");

  const owner = await api.createUser("owner", UserRole.LAND_OWNER);
  contractor = await api.createUser("contractor", UserRole.CONTRACTOR);
  stranger = await api.createUser("othercontractor", UserRole.CONTRACTOR);

  const project = await Project.create({
    owner: owner.id,
    contractor: contractor.id, // set by the real app when a bid is awarded
    title: "Owner's house",
    description: "A test house",
    address: "Road 1",
    areaName: "Uttara",
    landAreaKatha: 3,
    buildingType: BuildingType.RESIDENTIAL,
    floors: 4,
  });
  path = `/projects/${project._id}/attendance`;
}, 120_000);

afterAll(async () => {
  await api.stop();
});

describe("site attendance", () => {
  it("lets the project's contractor check a crew in and out", async () => {
    const checkIn = await api.call("POST", path, contractor.token, crew);
    expect(checkIn.status).toBe(201);

    const out = await api.call(
      "POST",
      `${path}/${checkIn.body.data.checkIn.id}/out`,
      contractor.token
    );
    expect(out.status).toBe(200);

    const day = await api.call("GET", path, contractor.token);
    expect(day.body.data.summary.headcount).toBe(crew.count);
  });

  it("hides the project from a contractor who isn't on it", async () => {
    expect((await api.call("GET", path, stranger.token)).status).toBe(404);
    expect((await api.call("POST", path, stranger.token, crew)).status).toBe(404);
  });
});
