/**
 * The land vault through the real routes, with Gemini replaced by a stub:
 * only the owner's own uploads are accepted, what the reader sees is checked
 * against the project, the owner's corrections win over a later reading, and
 * the land tax reminder goes out once.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BuildingType,
  LandDocKind,
  LandReadStatus,
  NotificationType,
  UserRole,
} from "@buildora/shared";
import { startTestApi, type TestApi } from "./harness";

const askGemini = vi.fn();
vi.mock("../services/geminiVision", () => ({
  isGeminiConfigured: () => true,
  askGeminiWithImages: (...args: unknown[]) => askGemini(...args),
}));

describe("land document vault", () => {
  let api: TestApi;
  type Who = Awaited<ReturnType<TestApi["createUser"]>>;
  const who = {} as Record<"owner" | "architect" | "stranger", Who>;
  let projectId: string;

  /** A file in a user's own Cloudinary folder, as the upload endpoint returns. */
  const fileOf = (userId: unknown, name: string) =>
    `https://res.cloudinary.com/demo/image/upload/v1/buildora/${String(userId)}/documents/${name}.pdf`;

  const list = async (token = who.owner.token) =>
    (await api.call("GET", `/projects/${projectId}/land-docs`, token)).body.data;

  /** Adds a paper and waits for the background reading to finish. */
  async function addAndRead(kind: LandDocKind, name: string) {
    const added = await api.call("POST", `/projects/${projectId}/land-docs`, who.owner.token, {
      kind,
      fileUrl: fileOf(who.owner.id, name),
    });
    expect(added.status).toBe(201);
    const id = added.body.data.document.id as string;
    await vi.waitFor(
      async () => {
        const doc = (await list()).documents.find((d: { id: string }) => d.id === id);
        expect(doc.readStatus).not.toBe(LandReadStatus.READING);
      },
      { timeout: 5000, interval: 50 }
    );
    return id;
  }

  const findDoc = async (id: string) =>
    (await list()).documents.find((d: { id: string }) => d.id === id);
  const check = async (key: string) =>
    (await list()).assessment.checks.find((c: { key: string }) => c.key === key);

  beforeAll(async () => {
    api = await startTestApi();
    const { Project } = await import("../models/Project");
    const { User } = await import("../models/User");

    who.owner = await api.createUser("landowner", UserRole.LAND_OWNER);
    who.architect = await api.createUser("landarchitect", UserRole.ARCHITECT);
    who.stranger = await api.createUser("landstranger", UserRole.LAND_OWNER);
    await User.updateOne({ _id: who.owner.id }, { $set: { name: "Rahim Uddin" } });

    const project = await Project.create({
      owner: who.owner.id,
      architect: who.architect.id,
      title: "House",
      description: "A test house",
      address: "Road 1",
      areaName: "Uttara",
      landAreaKatha: 3,
      buildingType: BuildingType.RESIDENTIAL,
      floors: 4,
    });
    projectId = project.id;
  });

  afterAll(async () => {
    await api?.stop();
  });

  beforeEach(() => {
    askGemini.mockReset();
  });

  it("accepts only the owner's own uploads, and only from the owner", async () => {
    const elsewhere = await api.call("POST", `/projects/${projectId}/land-docs`, who.owner.token, {
      kind: LandDocKind.DEED,
      fileUrl: "https://example.com/deed.pdf",
    });
    expect(elsewhere.status).toBe(400);

    const someoneElses = await api.call(
      "POST",
      `/projects/${projectId}/land-docs`,
      who.owner.token,
      { kind: LandDocKind.DEED, fileUrl: fileOf(who.architect.id, "deed") }
    );
    expect(someoneElses.status).toBe(400);

    const byArchitect = await api.call(
      "POST",
      `/projects/${projectId}/land-docs`,
      who.architect.token,
      { kind: LandDocKind.DEED, fileUrl: fileOf(who.architect.id, "deed") }
    );
    expect(byArchitect.status).toBe(404);

    const strangerList = await api.call(
      "GET",
      `/projects/${projectId}/land-docs`,
      who.stranger.token
    );
    expect(strangerList.status).toBe(404);
    expect(askGemini).not.toHaveBeenCalled();
  });

  it("reads a deed and checks it against the project", async () => {
    askGemini.mockResolvedValue({
      readable: true,
      documentKind: "DEED",
      ownerName: "Md. Rahim Uddin",
      dagNumber: "১২৩",
      mouza: "Dakshinkhan",
      areaValue: 4.96,
      areaUnit: "DECIMAL",
    });
    const id = await addAndRead(LandDocKind.DEED, "deed");

    // The PDF was allowed through to the reader.
    expect(askGemini.mock.calls[0]![2]).toEqual({ allowPdf: true });

    const doc = await findDoc(id);
    expect(doc.readStatus).toBe(LandReadStatus.READ);
    expect(doc.fields).toMatchObject({ dagNumber: "123", areaUnit: "DECIMAL" });
    expect((await check("owner_name")).status).toBe("PASS");
    expect((await check("area")).status).toBe("PASS");

    // The architect preparing the application can read the vault, not change it.
    const forArchitect = await list(who.architect.token);
    expect(forArchitect.documents).toHaveLength(1);
    expect(forArchitect.canEdit).toBe(false);
  });

  it("notices a khatian with a different dag number, and a paper of the wrong kind", async () => {
    askGemini.mockResolvedValue({
      readable: true,
      documentKind: "TAX_RECEIPT",
      dagNumber: "999",
    });
    const id = await addAndRead(LandDocKind.KHATIAN, "khatian");
    expect((await findDoc(id)).readNote).toMatch(/looks like a land tax receipt/);
    expect((await check("dag")).status).toBe("FAIL");

    // The owner corrects the number; the check passes.
    const fixed = await api.call(
      "PATCH",
      `/projects/${projectId}/land-docs/${id}`,
      who.owner.token,
      { dagNumber: "123" }
    );
    expect(fixed.status).toBe(200);
    expect(fixed.body.data.document.editedByOwner).toBe(true);
    expect((await check("dag")).status).toBe("PASS");

    // A late reading doesn't undo the owner's correction.
    const { readLandDocument } = await import("../services/landVault");
    const { LandDocument } = await import("../models/LandDocument");
    askGemini.mockResolvedValue({ readable: true, documentKind: "KHATIAN", dagNumber: "999" });
    const stored = await LandDocument.findById(id);
    await readLandDocument(stored!._id, stored!.fileUrl);
    expect((await findDoc(id)).fields.dagNumber).toBe("123");
  });

  it("records a failed reading, which can be tried again", async () => {
    askGemini.mockRejectedValue(new Error("The photo reader couldn't be reached"));
    const id = await addAndRead(LandDocKind.MOUZA_MAP, "map");
    expect(await findDoc(id)).toMatchObject({
      readStatus: LandReadStatus.FAILED,
      readNote: "The photo reader couldn't be reached",
    });

    askGemini.mockResolvedValue({ readable: true, documentKind: "MOUZA_MAP" });
    const again = await api.call(
      "POST",
      `/projects/${projectId}/land-docs/${id}/read`,
      who.owner.token
    );
    expect(again.status).toBe(200);
    await vi.waitFor(async () => {
      expect((await findDoc(id)).readStatus).toBe(LandReadStatus.READ);
    });
  });

  it("works out the tax date and reminds the owner once when it has lapsed", async () => {
    askGemini.mockResolvedValue({
      readable: true,
      documentKind: "TAX_RECEIPT",
      taxYearPaid: "2019-2020",
    });
    const id = await addAndRead(LandDocKind.TAX_RECEIPT, "receipt");
    expect((await findDoc(id)).fields.taxPaidThrough).toBe("2020-06-30");
    expect((await check("tax")).status).toBe("FAIL");

    const { runReminders } = await import("../services/reminders");
    const { Notification } = await import("../models/Notification");
    await runReminders();
    await runReminders();
    const sent = await Notification.find({ user: who.owner.id, type: NotificationType.LAND_TAX });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.title).toMatch(/no longer up to date/);

    // Without a secret configured, the scheduler endpoint refuses everyone.
    const endpoint = await api.call("POST", "/reminders/run");
    expect(endpoint.status).toBe(503);
  });

  it("lets the owner remove a paper", async () => {
    const before = (await list()).documents.length;
    const id = (await list()).documents[0].id;
    const removed = await api.call(
      "DELETE",
      `/projects/${projectId}/land-docs/${id}`,
      who.owner.token
    );
    expect(removed.status).toBe(200);
    expect((await list()).documents).toHaveLength(before - 1);
  });
});
