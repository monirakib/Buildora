/**
 * Comments on the 3D design: the owner can leave them even though they can't
 * draw, the architect can mark them done, and outsiders see nothing.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BuildingType, UserRole } from "@buildora/shared";
import { startTestApi, type TestApi } from "./harness";

let api: TestApi;
type User = Awaited<ReturnType<TestApi["createUser"]>>;
let owner: User;
let architect: User;
let stranger: User;
let projectId = "";
let briefId = "";

beforeAll(async () => {
  api = await startTestApi();
  const { Project } = await import("../models/Project");
  owner = await api.createUser("owner", UserRole.LAND_OWNER);
  architect = await api.createUser("architect", UserRole.ARCHITECT);
  stranger = await api.createUser("stranger", UserRole.ARCHITECT);

  const brief = {
    owner: owner.id,
    title: "House",
    description: "A test house",
    address: "Road 1",
    areaName: "Uttara",
    landAreaKatha: 3,
    buildingType: BuildingType.RESIDENTIAL,
    floors: 1,
  };
  projectId = (await Project.create({ ...brief, architect: architect.id })).id;
  briefId = (await Project.create(brief)).id;
}, 120_000);

afterAll(async () => {
  await api?.stop();
});

const path = (id = "") => `/projects/${projectId}/studio/comments${id && `/${id}`}`;
const note = {
  floorId: "ground",
  point: [4, 6],
  roomName: "Kitchen",
  text: "Bigger window, please",
};

const list = async (user: User) => (await api.call("GET", path(), user.token)).body.data.comments;

describe("design comments", () => {
  let id = "";

  it("lets the owner comment, and tells the architect", async () => {
    const res = await api.call("POST", path(), owner.token, note);
    expect(res.status, res.text).toBe(201);
    id = res.body.data.comment.id;

    expect(await list(architect)).toMatchObject([
      { ...note, id, resolved: false, author: { name: "owner" } },
    ]);

    // The bell entry is written after the reply is sent, so give it a moment.
    const { Notification } = await import("../models/Notification");
    await expect.poll(() => Notification.countDocuments({ user: architect.id })).toBeGreaterThan(0);
  });

  it("refuses an empty comment", async () => {
    const res = await api.call("POST", path(), owner.token, { ...note, text: "   " });
    expect(res.status).toBe(400);
  });

  it("shows outsiders nothing", async () => {
    expect((await api.call("GET", path(), stranger.token)).status).toBe(404);
    expect((await api.call("POST", path(), stranger.token, note)).status).toBe(404);
    expect((await api.call("DELETE", path(id), stranger.token)).status).toBe(404);
  });

  it("waits for an architect before taking comments", async () => {
    const res = await api.call("POST", `/projects/${briefId}/studio/comments`, owner.token, note);
    expect(res.status).toBe(400);
  });

  it("lets the architect mark it done but not delete it", async () => {
    const done = await api.call("PATCH", path(id), architect.token, { resolved: true });
    expect(done.status, done.text).toBe(200);
    expect(done.body.data.comment.resolved).toBe(true);

    expect((await api.call("DELETE", path(id), architect.token)).status).toBe(403);
  });

  it("stops the owner closing a note the architect wrote", async () => {
    const mine = await api.call("POST", path(), architect.token, { ...note, text: "Is this ok?" });
    const res = await api.call("PATCH", path(mine.body.data.comment.id), owner.token, {
      resolved: true,
    });
    expect(res.status).toBe(403);
  });

  it("lets the writer delete their own", async () => {
    expect((await api.call("DELETE", path(id), owner.token)).status).toBe(200);
    expect(await list(owner)).toHaveLength(1);
  });
});
