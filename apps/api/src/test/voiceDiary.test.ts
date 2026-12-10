/**
 * Proves the voice site diary end to end through the real route: only people
 * on the project may use it, only real audio is accepted, nothing is saved,
 * and the model's draft is checked before it reaches the form. Whisper and
 * the language model are replaced by stubs.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BuildingType, LabourTrade, ProjectStatus, UserRole } from "@buildora/shared";
import { startTestApi, type TestApi } from "./harness";

const transcribe = vi.fn();
vi.mock("../services/transcribe", () => ({
  isTranscriptionConfigured: () => true,
  transcribeAudio: (...args: unknown[]) => transcribe(...args),
}));

const askAi = vi.fn();
let aiOn = true;
vi.mock("../services/ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../services/ai")>()),
  isAiConfigured: () => aiOn,
  askAi: (...args: unknown[]) => askAi(...args),
}));

/** The first bytes of a WebM file, which is what Chrome and Android record. */
const WEBM = Buffer.concat([Buffer.from("1a45dfa3", "hex"), Buffer.alloc(64)]);
const SPOKEN = "আজকে ছয়জন রাজমিস্ত্রি আর দশজন জোগালি কাজ করেছে, ১২০ ব্যাগ সিমেন্ট লেগেছে";

describe("voice site diary", () => {
  let api: TestApi;
  let projectId: string;
  let diaryCount: () => Promise<number>;
  // Two people on the project, because the route allows each person 6 AI
  // calls a minute and these tests make more than that.
  const who = {} as Record<
    "owner" | "engineer" | "stranger",
    Awaited<ReturnType<TestApi["createUser"]>>
  >;

  beforeAll(async () => {
    api = await startTestApi();
    const { Project } = await import("../models/Project");
    const { SiteDiaryEntry } = await import("../models/SiteDiaryEntry");
    diaryCount = () => SiteDiaryEntry.countDocuments();

    who.owner = await api.createUser("voiceowner", UserRole.LAND_OWNER);
    who.engineer = await api.createUser("voiceengineer", UserRole.STRUCTURAL_ENGINEER);
    who.stranger = await api.createUser("voicestranger", UserRole.LAND_OWNER);
    const project = await Project.create({
      owner: who.owner.id,
      title: "House",
      description: "A test house",
      address: "Road 1",
      areaName: "Uttara",
      landAreaKatha: 3,
      buildingType: BuildingType.RESIDENTIAL,
      floors: 4,
      status: ProjectStatus.UNDER_CONSTRUCTION,
      engineer: who.engineer.id,
    });
    projectId = project.id;
  });

  afterAll(async () => {
    await api?.stop();
  });

  beforeEach(() => {
    transcribe.mockReset();
    askAi.mockReset();
    aiOn = true;
  });

  /** Posts a recording the way the browser does: multipart, field "audio". */
  async function sendRecording(token: string, audio: Buffer, name = "diary.webm") {
    const form = new FormData();
    form.append("audio", new Blob([new Uint8Array(audio)]), name);
    const res = await fetch(`${api.base}/projects/${projectId}/diary/voice`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
      body: form,
    });
    return { status: res.status, body: (await res.json()) as any };
  }

  it("turns a spoken report into a checked draft and saves nothing", async () => {
    transcribe.mockResolvedValue(SPOKEN);
    askAi.mockResolvedValue({
      text:
        "```json\n" +
        JSON.stringify({
          workDone: "ছাদের কাজ",
          labour: [
            { trade: "MASON", count: "৬" },
            { trade: "HELPER", count: 10 },
          ],
          materials: [{ item: "সিমেন্ট", quantity: 120, unit: "bag" }],
          equipment: null,
          issues: null,
        }) +
        "\n```",
      toolCalls: [],
      provider: "groq",
    });

    const res = await sendRecording(who.owner.token, WEBM);
    expect(res.status).toBe(200);
    expect(transcribe).toHaveBeenCalledWith(expect.any(Buffer), "webm", "bn");
    expect(res.body.data.draft).toEqual({
      transcript: SPOKEN,
      workDone: "ছাদের কাজ",
      labour: [
        { trade: LabourTrade.MASON, count: 6 },
        { trade: LabourTrade.HELPER, count: 10 },
      ],
      materials: [{ item: "সিমেন্ট", quantity: 120, unit: "bag" }],
      structured: true,
    });
    expect(await diaryCount()).toBe(0);
  });

  it("still gives the transcript when the model can't sort it", async () => {
    transcribe.mockResolvedValue(SPOKEN);
    askAi.mockResolvedValue({ text: "Sorry, I can't help.", toolCalls: [], provider: "groq" });
    let res = await sendRecording(who.owner.token, WEBM);
    expect(res.status).toBe(200);
    expect(res.body.data.draft).toMatchObject({ workDone: SPOKEN, labour: [], structured: false });

    askAi.mockRejectedValue(new Error("down"));
    res = await sendRecording(who.owner.token, WEBM);
    expect(res.body.data.draft).toMatchObject({ workDone: SPOKEN, structured: false });

    aiOn = false;
    askAi.mockClear();
    res = await sendRecording(who.owner.token, WEBM);
    expect(res.body.data.draft).toMatchObject({ workDone: SPOKEN, structured: false });
    expect(askAi).not.toHaveBeenCalled();
  });

  it("refuses files that aren't recordings, and silence", async () => {
    const jpeg = Buffer.concat([Buffer.from("ffd8ffe0", "hex"), Buffer.alloc(64)]);
    let res = await sendRecording(who.engineer.token, jpeg, "diary.webm");
    expect(res.status).toBe(400);
    expect(transcribe).not.toHaveBeenCalled();

    transcribe.mockResolvedValue("  ");
    res = await sendRecording(who.engineer.token, WEBM);
    expect(res.status).toBe(422);
  });

  it("says so when the voice reader fails", async () => {
    transcribe.mockRejectedValue(new Error("The voice reader is busy, try again in a minute"));
    const res = await sendRecording(who.engineer.token, WEBM);
    expect(res.status).toBe(502);
    expect(res.body.error.message).toMatch(/busy/);
  });

  it("is only for people on the project", async () => {
    const res = await sendRecording(who.stranger.token, WEBM);
    expect(res.status).toBe(404);
    expect(transcribe).not.toHaveBeenCalled();
  });
});
