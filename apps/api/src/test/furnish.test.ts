/**
 * AI furnishing: only the project's architect may ask, the model can only pick
 * from the studio's own list, and the usual sets stand in when it can't answer.
 * The chat model is replaced by a fake, so nothing leaves the machine.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { BuildingType, UserRole } from "@buildora/shared";
import { startTestApi, type TestApi } from "./harness";

let api: TestApi;
type User = Awaited<ReturnType<TestApi["createUser"]>>;
let owner: User;
let architect: User;
let stranger: User;
let path = "";

/** What the fake model says next. Null makes it fail like a busy service. */
let modelSays: string | null = null;
const sentToModel: string[] = [];
const realFetch = globalThis.fetch;

beforeAll(async () => {
  vi.stubGlobal("fetch", async (url: string, init?: { body?: string }) => {
    if (!String(url).includes("groq.com")) return realFetch(url, init as RequestInit);
    sentToModel.push(init!.body!);
    if (modelSays === null) return new Response("{}", { status: 429 });
    return new Response(JSON.stringify({ choices: [{ message: { content: modelSays } }] }));
  });
  api = await startTestApi({ GROQ_API_KEY: "test-key" });
  owner = await api.createUser("owner", UserRole.LAND_OWNER);
  architect = await api.createUser("architect", UserRole.ARCHITECT);
  stranger = await api.createUser("stranger", UserRole.ARCHITECT);

  const { Project } = await import("../models/Project");
  const project = await Project.create({
    owner: owner.id,
    architect: architect.id,
    title: "House",
    description: "A test house",
    address: "Road 1",
    areaName: "Uttara",
    landAreaKatha: 3,
    buildingType: BuildingType.RESIDENTIAL,
    floors: 2,
  });
  path = `/projects/${project.id}/floor-plans/furnish`;
}, 120_000);

afterAll(async () => {
  await api?.stop();
  vi.unstubAllGlobals();
});

const REQUEST = {
  rooms: [
    { name: "Master Bedroom", widthFt: 14, depthFt: 12 },
    { name: "Store", widthFt: 6, depthFt: 6 },
  ],
  catalog: ["bed-king", "wardrobe", "nightstand", "sofa"].map((id) => ({
    id,
    widthFt: 3,
    depthFt: 2,
  })),
};

const ask = (user: User, body: object = REQUEST) => api.call("POST", path, user.token, body);

describe("choosing furniture", () => {
  it("is only for the project's architect", async () => {
    expect((await ask(owner)).status).toBe(403);
    expect((await ask(stranger)).status).toBe(404);
    expect((await ask(architect, { ...REQUEST, rooms: [] })).status).toBe(400);
  });

  it("returns the model's picks, keeping only pieces on the list", async () => {
    modelSays = 'Here you go: {"rooms":[["bed-king","hot-tub","wardrobe"],[]]}';
    const res = await ask(architect);
    expect(res.status, res.text).toBe(200);
    expect(res.body.data).toEqual({ source: "ai", rooms: [["bed-king", "wardrobe"], []] });
    expect(sentToModel.at(-1)).toContain("Master Bedroom, 14 x 12 ft");
  });

  it("uses the usual sets when the model fails or talks nonsense", async () => {
    const usual = {
      source: "standard",
      rooms: [["bed-king", "wardrobe", "nightstand", "nightstand"], []],
    };
    modelSays = null;
    expect((await ask(architect)).body.data).toEqual(usual);
    modelSays = "A bed would be lovely.";
    expect((await ask(architect)).body.data).toEqual(usual);
  });
});
