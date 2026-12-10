/**
 * Proves the site-photo pre-screen on milestone claims: only the contractor's
 * own uploads are accepted, the AI reading is stored without touching the
 * money seal, a failed reading can be re-run, and a late answer for an old
 * claim never overwrites a newer one. Gemini itself is replaced by a stub.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BidStatus,
  BuildingType,
  MilestoneStatus,
  PhotoCheckStatus,
  PhotoMatch,
  TenderStatus,
  UserRole,
} from "@buildora/shared";
import { startTestApi, type TestApi } from "./harness";

const askGemini = vi.fn();
vi.mock("../services/geminiVision", () => ({
  isGeminiConfigured: () => true,
  askGeminiWithImages: (...args: unknown[]) => askGemini(...args),
}));

describe("claiming a stage with site photos", () => {
  let api: TestApi;
  let db: Awaited<ReturnType<typeof loadModels>>;
  const who = {} as Record<
    "owner" | "contractor" | "engineer",
    Awaited<ReturnType<TestApi["createUser"]>>
  >;

  async function loadModels() {
    return {
      ...(await import("../models/Project")),
      ...(await import("../models/Tender")),
      ...(await import("../models/Bid")),
      ...(await import("../models/BuildContract")),
      ...(await import("../models/Milestone")),
    };
  }

  beforeAll(async () => {
    api = await startTestApi();
    db = await loadModels();
    who.owner = await api.createUser("photoowner", UserRole.LAND_OWNER);
    who.contractor = await api.createUser("photocontractor", UserRole.CONTRACTOR);
    who.engineer = await api.createUser("photoengineer", UserRole.STRUCTURAL_ENGINEER);
  }, 120_000);

  afterAll(async () => {
    await api?.stop();
  });

  beforeEach(() => {
    askGemini.mockReset();
  });

  /** A build contract with one funded stage, ready to be claimed. */
  async function fundedStage() {
    const project = await db.Project.create({
      owner: who.owner.id,
      title: "House",
      description: "A test house",
      address: "Road 1",
      areaName: "Uttara",
      landAreaKatha: 3,
      buildingType: BuildingType.RESIDENTIAL,
      floors: 4,
    });
    const tender = await db.Tender.create({
      project: project._id,
      owner: who.owner.id,
      title: "Tender",
      scope: "Build it",
      deadlineAt: new Date(Date.now() + 7 * 86_400_000),
      items: [{ id: "a", description: "Concrete", unit: "cft", quantity: 100 }],
      status: TenderStatus.AWARDED,
    });
    const bid = await db.Bid.create({
      tender: tender._id,
      contractor: who.contractor.id,
      lines: [{ itemId: "a", ratePerUnitBdt: 10, amountBdt: 1000 }],
      totalBdt: 1000,
      timelineWeeks: 10,
      validityDays: 30,
      status: BidStatus.AWARDED,
    });
    const contract = await db.BuildContract.create({
      project: project._id,
      tender: tender._id,
      bid: bid._id,
      client: who.owner.id,
      contractor: who.contractor.id,
      engineer: who.engineer.id,
      contractSumBdt: 1000,
      timelineWeeks: 10,
    });
    const milestone = await db.Milestone.create({
      buildContract: contract._id,
      project: project._id,
      order: 1,
      title: "Ground floor slab casting",
      description: "Cast the ground floor RCC slab",
      amountPct: 100,
      amountBdt: 1000,
      status: MilestoneStatus.FUNDED,
    });
    return { contract, milestone };
  }

  /** A photo URL in a user's own Cloudinary folder, as the upload endpoint returns. */
  const photoOf = (userId: unknown, name: string) =>
    `https://res.cloudinary.com/demo/image/upload/v1/buildora/${String(userId)}/${name}.jpg`;

  const claim = (contractId: unknown, milestoneId: unknown, photoUrls?: string[]) =>
    api.call(
      "POST",
      `/build/${String(contractId)}/milestones/${String(milestoneId)}/claim`,
      who.contractor.token,
      photoUrls ? { photoUrls } : undefined
    );

  const reload = async (id: unknown) => (await db.Milestone.findById(id))!;

  it("refuses photos the contractor didn't upload", async () => {
    const { contract, milestone } = await fundedStage();

    const someoneElses = await claim(contract._id, milestone._id, [photoOf(who.owner.id, "slab")]);
    expect(someoneElses.status).toBe(400);
    const elsewhere = await claim(contract._id, milestone._id, ["https://example.com/slab.jpg"]);
    expect(elsewhere.status).toBe(400);

    expect((await reload(milestone._id)).status).toBe(MilestoneStatus.FUNDED);
    expect(askGemini).not.toHaveBeenCalled();
  });

  it("checks the photos after the claim and stores the findings, seal intact", async () => {
    askGemini.mockResolvedValue({
      photosShowSite: true,
      stageSeen: "slab shuttering",
      matchesClaim: "NO",
      reason: "Shuttering and rebar are in place but the slab isn't cast.",
      hazards: ["open slab edge without railing"],
    });
    const { contract, milestone } = await fundedStage();
    const photos = [photoOf(who.contractor.id, "a"), photoOf(who.contractor.id, "b")];

    const res = await claim(contract._id, milestone._id, photos);
    expect(res.status).toBe(200);
    expect(res.body.data.milestones[0].claimPhotoUrls).toEqual(photos);

    await vi.waitFor(async () =>
      expect((await reload(milestone._id)).photoCheck?.status).toBe(PhotoCheckStatus.DONE)
    );
    const saved = await reload(milestone._id);
    expect(saved.status).toBe(MilestoneStatus.AWAITING_INSPECTION);
    expect(saved.photoCheck?.matchesClaim).toBe(PhotoMatch.NO);
    expect(saved.photoCheck?.stageSeen).toBe("slab shuttering");
    expect([...saved.photoCheck!.hazards]).toEqual(["open slab edge without railing"]);
    // The money seal still matches: the check never touched a sealed field.
    expect(saved.integrityVerdict()).toBe("OK");

    // Gemini was asked once, with both photos and the claimed stage's title.
    expect(askGemini).toHaveBeenCalledTimes(1);
    const [prompt, urls] = askGemini.mock.calls[0]!;
    expect(urls).toEqual(photos);
    expect(prompt).toContain("Ground floor slab casting");
  });

  it("claims without photos exactly as before, with no check", async () => {
    const { contract, milestone } = await fundedStage();
    expect((await claim(contract._id, milestone._id)).status).toBe(200);

    const saved = await reload(milestone._id);
    expect(saved.status).toBe(MilestoneStatus.AWAITING_INSPECTION);
    expect(saved.photoCheck).toBeUndefined();
    expect(askGemini).not.toHaveBeenCalled();
  });

  it("records a failed reading, and the engineer can run it again", async () => {
    askGemini.mockRejectedValueOnce(new Error("The photo reader is busy, try again shortly"));
    const { contract, milestone } = await fundedStage();
    await claim(contract._id, milestone._id, [photoOf(who.contractor.id, "c")]);

    await vi.waitFor(async () =>
      expect((await reload(milestone._id)).photoCheck?.status).toBe(PhotoCheckStatus.FAILED)
    );
    expect((await reload(milestone._id)).photoCheck?.error).toMatch(/busy/);

    askGemini.mockResolvedValueOnce({ photosShowSite: true, matchesClaim: "YES", hazards: [] });
    const path = `/build/${String(contract._id)}/milestones/${String(milestone._id)}/photo-check`;
    expect((await api.call("POST", path, who.owner.token)).status).toBe(403);
    expect((await api.call("POST", path, who.engineer.token)).status).toBe(200);

    await vi.waitFor(async () =>
      expect((await reload(milestone._id)).photoCheck?.matchesClaim).toBe(PhotoMatch.YES)
    );
  });

  it("won't start a second check while one runs, but will restart a stalled one", async () => {
    // A check that never answers, so the claim's check stays pending.
    askGemini.mockReturnValue(new Promise(() => undefined));
    const { contract, milestone } = await fundedStage();
    await claim(contract._id, milestone._id, [photoOf(who.contractor.id, "e")]);
    const path = `/build/${String(contract._id)}/milestones/${String(milestone._id)}/photo-check`;

    expect((await api.call("POST", path, who.contractor.token)).status).toBe(409);

    // Pretend it started three minutes ago and stalled.
    await db.Milestone.updateOne(
      { _id: milestone._id },
      { $set: { "photoCheck.checkedAt": new Date(Date.now() - 3 * 60_000) } }
    );
    askGemini.mockResolvedValue({ photosShowSite: true, matchesClaim: "UNCLEAR", hazards: [] });
    expect((await api.call("POST", path, who.contractor.token)).status).toBe(200);
    await vi.waitFor(async () =>
      expect((await reload(milestone._id)).photoCheck?.matchesClaim).toBe(PhotoMatch.UNCLEAR)
    );
  });

  it("throws away a late answer for an older claim", async () => {
    const { checkClaimPhotos } = await import("../services/sitePhotoCheck");
    askGemini.mockResolvedValue({ photosShowSite: true, matchesClaim: "YES", hazards: [] });
    const { contract, milestone } = await fundedStage();
    await claim(contract._id, milestone._id, [photoOf(who.contractor.id, "d")]);
    await vi.waitFor(async () =>
      expect((await reload(milestone._id)).photoCheck?.status).toBe(PhotoCheckStatus.DONE)
    );

    // An answer that belongs to an earlier claim time changes nothing.
    askGemini.mockResolvedValue({ photosShowSite: true, matchesClaim: "NO", hazards: [] });
    await checkClaimPhotos(milestone._id, new Date(Date.now() - 86_400_000));
    expect((await reload(milestone._id)).photoCheck?.matchesClaim).toBe(PhotoMatch.YES);
  });
});
