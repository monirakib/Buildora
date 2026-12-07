import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { ProjectStatus, UserRole } from "@buildora/shared";
import { Project } from "../models/Project";
import { User } from "../models/User";
import { clearTestDb, oid, serve, startTestDb, stopTestDb, type TestServer } from "../test/harness";
import { getProject, listMyProjects } from "./projects.controller";

/**
 * The project API's answers, as the web app's error states rely on them: a
 * list with paging info, and a consistent `{ error: { message } }` 404 for
 * anything the caller can't have — malformed, missing or someone else's —
 * so the client can tell "failed" from "empty" and never has to guess.
 */

let app: TestServer;

beforeAll(async () => {
  await startTestDb([Project as never]);
  app = await serve([
    { method: "get", path: "/projects/mine", handlers: [listMyProjects as never] },
    { method: "get", path: "/projects/:id", handlers: [getProject as never] },
  ]);
});
afterAll(async () => {
  await app.close();
  await stopTestDb();
});
afterEach(clearTestDb);

async function get(path: string, user: string) {
  const res = await fetch(`${app.url}${path}`, {
    headers: { "x-test-user": user, "x-test-role": UserRole.LAND_OWNER },
  });
  return { status: res.status, body: (await res.json()) as Record<string, any> };
}

async function seed(owner: string, count: number) {
  await User.collection.insertOne({ _id: oid(owner), name: "Owner", username: "owner" } as never);
  const now = Date.now();
  await Project.collection.insertMany(
    Array.from({ length: count }, (_, i) => ({
      owner: oid(owner),
      title: `Project ${i}`,
      description: "d",
      address: "a",
      areaName: "Dhanmondi",
      landAreaKatha: 5,
      buildingType: "RESIDENTIAL",
      floors: 6,
      status: ProjectStatus.DRAFT,
      photoUrls: [],
      createdAt: new Date(now - i * 1000),
      updatedAt: new Date(now - i * 1000),
    }))
  );
}

describe("GET /projects/mine", () => {
  it("returns the newest page with paging info", async () => {
    const owner = String(oid());
    await seed(owner, 60);

    const first = await get("/projects/mine", owner);
    expect(first.status).toBe(200);
    expect(first.body.data.projects).toHaveLength(50);
    expect(first.body.data.projects[0].title).toBe("Project 0");
    expect(first.body.data.pagination).toEqual({ page: 1, pageSize: 50, total: 60, hasMore: true });

    const second = await get("/projects/mine?page=2", owner);
    expect(second.body.data.projects).toHaveLength(10);
    expect(second.body.data.pagination.hasMore).toBe(false);
  });

  it("answers an empty list as an empty list, not an error", async () => {
    const res = await get("/projects/mine", String(oid()));
    expect(res.status).toBe(200);
    expect(res.body.data.projects).toEqual([]);
    expect(res.body.data.pagination.total).toBe(0);
  });
});

describe("GET /projects/:id errors", () => {
  it("answers a malformed id with the standard 404 envelope, not a 500", async () => {
    const res = await get("/projects/not-an-id", String(oid()));
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: { message: "Project not found" } });
  });

  it("answers someone else's project exactly like a missing one", async () => {
    const owner = String(oid());
    await seed(owner, 1);
    const project = await Project.findOne({ owner });

    const stranger = await get(`/projects/${project!._id}`, String(oid()));
    const missing = await get(`/projects/${oid()}`, String(oid()));
    expect(stranger.status).toBe(404);
    expect(stranger.body).toEqual(missing.body);
  });
});
