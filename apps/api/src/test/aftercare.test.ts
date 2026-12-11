/**
 * Aftercare through the real routes: it opens only once the owner accepts
 * the handover, the checklist is added once and moves on when a job is done,
 * claims reach the contractor, and each reminder is sent once.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  BuildingType,
  NotificationType,
  UserRole,
  addDays,
  dhakaDateKey,
  warrantyExpiry,
} from "@buildora/shared";
import { startTestApi, type TestApi } from "./harness";

describe("aftercare", () => {
  let api: TestApi;
  type Who = Awaited<ReturnType<TestApi["createUser"]>>;
  const who = {} as Record<"owner" | "contractor" | "stranger", Who>;
  let projectId: string;
  let handoverId: unknown;
  const today = dhakaDateKey(new Date());

  const get = () => api.call("GET", `/projects/${projectId}/aftercare`, who.owner.token);

  beforeAll(async () => {
    api = await startTestApi();
    const { Project } = await import("../models/Project");
    const { Handover } = await import("../models/Handover");

    who.owner = await api.createUser("careowner", UserRole.LAND_OWNER);
    who.contractor = await api.createUser("carecontractor", UserRole.CONTRACTOR);
    who.stranger = await api.createUser("carestranger", UserRole.LAND_OWNER);

    const project = await Project.create({
      owner: who.owner.id,
      contractor: who.contractor.id,
      title: "Family house",
      description: "A test house",
      address: "Road 1",
      areaName: "Uttara",
      landAreaKatha: 3,
      buildingType: BuildingType.RESIDENTIAL,
      floors: 4,
    });
    projectId = project.id;

    // Handed over 400 days ago, so the yearly jobs are already overdue.
    const handedOverAt = addDays(today, -400);
    const handover = await Handover.create({
      project: project._id,
      occupancyCertificateUrl: "https://res.cloudinary.com/demo/image/upload/oc.pdf",
      handedOverAt,
      warranties: [
        {
          item: "Roof waterproofing",
          provider: "Rahman Builders",
          months: 1,
          startsAt: addDays(today, -10),
          // Runs out in 20 days: inside the reminder window.
          expiresAt: addDays(today, 20),
        },
        {
          item: "Paint",
          provider: "Berger",
          months: 12,
          startsAt: handedOverAt,
          expiresAt: warrantyExpiry(handedOverAt, 12),
        },
      ],
    });
    handoverId = handover._id;
  });

  afterAll(async () => {
    await api?.stop();
  });

  it("opens only for the owner, once the handover is accepted", async () => {
    expect((await get()).status).toBe(409);

    const { Handover } = await import("../models/Handover");
    await Handover.updateOne({ _id: handoverId }, { $set: { acceptedByOwner: true } });

    const stranger = await api.call("GET", `/projects/${projectId}/aftercare`, who.stranger.token);
    expect(stranger.status).toBe(404);

    const res = await get();
    expect(res.status).toBe(200);
    const care = res.body.data.aftercare;
    expect(care.warranties.map((w: { state: string }) => w.state)).toEqual(["EXPIRING", "EXPIRED"]);
    expect(care.hasContractor).toBe(true);
    // The default checklist, without the lift job: this house has no lift.
    expect(care.tasks).toHaveLength(8);
    expect(care.tasks.some((t: { title: string }) => /lift/i.test(t.title))).toBe(false);

    // Opening it again doesn't add the list twice.
    expect((await get()).body.data.aftercare.tasks).toHaveLength(8);
  });

  it("moves a job on by its interval when it's done, and takes the owner's own jobs", async () => {
    const tasks = (await get()).body.data.aftercare.tasks;
    const tank = tasks.find((t: { title: string }) => t.title === "Water tank cleaning");
    expect(tank.state).toBe("OVERDUE");

    const done = await api.call(
      "POST",
      `/projects/${projectId}/aftercare/tasks/${tank.id}/done`,
      who.owner.token,
      {}
    );
    expect(done.status).toBe(200);
    expect(done.body.data.task).toMatchObject({
      lastDoneAt: today,
      nextDueAt: warrantyExpiry(today, 6),
      state: "OK",
    });

    const future = await api.call(
      "POST",
      `/projects/${projectId}/aftercare/tasks/${tank.id}/done`,
      who.owner.token,
      { doneOn: addDays(today, 3) }
    );
    expect(future.status).toBe(400);

    const added = await api.call(
      "POST",
      `/projects/${projectId}/aftercare/tasks`,
      who.owner.token,
      {
        title: "Generator servicing",
        intervalMonths: 6,
      }
    );
    expect(added.status).toBe(201);
    const removed = await api.call(
      "DELETE",
      `/projects/${projectId}/aftercare/tasks/${added.body.data.task.id}`,
      who.owner.token
    );
    expect(removed.status).toBe(200);
  });

  it("sends a claim to the contractor, refusing an expired warranty", async () => {
    const claim = (body: Record<string, unknown>) =>
      api.call("POST", `/projects/${projectId}/aftercare/claims`, who.owner.token, {
        description: "Water is coming through the top-floor ceiling after rain.",
        ...body,
      });

    expect((await claim({ warrantyIndex: 1, notifyContractor: true })).status).toBe(409);
    expect((await claim({ warrantyIndex: 0 })).status).toBe(400);
    expect(
      (
        await claim({
          warrantyIndex: 0,
          photoUrls: ["https://example.com/leak.jpg"],
          notifyContractor: true,
        })
      ).status
    ).toBe(400);
    // The test server has no email key, so an emailed claim is refused, not faked.
    expect((await claim({ warrantyIndex: 0, toEmail: "service@rahman.example" })).status).toBe(503);

    const sent = await claim({
      warrantyIndex: 0,
      notifyContractor: true,
      photoUrls: [
        `https://res.cloudinary.com/demo/image/upload/v1/buildora/${String(who.owner.id)}/leak.jpg`,
      ],
    });
    expect(sent.status).toBe(201);
    expect(sent.body.data.claim).toMatchObject({ notifiedContractor: true, status: "OPEN" });

    const { Notification } = await import("../models/Notification");
    const told = await Notification.find({
      user: who.contractor.id,
      type: NotificationType.AFTERCARE,
    });
    expect(told).toHaveLength(1);

    const resolved = await api.call(
      "POST",
      `/projects/${projectId}/aftercare/claims/${sent.body.data.claim.id}/resolve`,
      who.owner.token,
      { note: "Roof resealed by the contractor." }
    );
    expect(resolved.body.data.claim.status).toBe("RESOLVED");
  });

  it("reminds the owner once about the warranty and once about the jobs due", async () => {
    const { runReminders } = await import("../services/reminders");
    const first = await runReminders();
    expect(first).toMatchObject({ warranties: 1, maintenance: 1 });
    const second = await runReminders();
    expect(second).toMatchObject({ warranties: 0, maintenance: 0 });

    const { Notification } = await import("../models/Notification");
    const forOwner = await Notification.find({
      user: who.owner.id,
      type: NotificationType.AFTERCARE,
    }).sort({ createdAt: 1 });
    expect(forOwner).toHaveLength(2);
    expect(forOwner[0]!.title).toMatch(/Roof waterproofing warranty runs out/);
    expect(forOwner[1]!.title).toMatch(/maintenance jobs are due/);
  });
});
