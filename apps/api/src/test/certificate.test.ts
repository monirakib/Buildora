/**
 * Progress certificates through the real routes: the owner issues one, the
 * public page checks it against the ledger, an edit made to a payment record
 * behind the platform's back turns it invalid, and revoking it says so.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BidStatus, BuildingType, MilestoneStatus, TenderStatus, UserRole } from "@buildora/shared";
import { startTestApi, type TestApi } from "./harness";

describe("progress certificates", () => {
  let api: TestApi;
  type Who = Awaited<ReturnType<TestApi["createUser"]>>;
  const who = {} as Record<"owner" | "contractor" | "stranger", Who>;
  let projectId: string;
  let paidStageId: string;
  let openStageId: string;
  let code: string;
  let certId: string;

  beforeAll(async () => {
    api = await startTestApi();
    const { Project } = await import("../models/Project");
    const { Tender } = await import("../models/Tender");
    const { Bid } = await import("../models/Bid");
    const { BuildContract } = await import("../models/BuildContract");
    const { Milestone } = await import("../models/Milestone");

    who.owner = await api.createUser("certowner", UserRole.LAND_OWNER);
    who.contractor = await api.createUser("certcontractor", UserRole.CONTRACTOR);
    who.stranger = await api.createUser("certstranger", UserRole.LAND_OWNER);

    const project = await Project.create({
      owner: who.owner.id,
      title: "Family house",
      description: "A test house",
      address: "Road 1",
      areaName: "Mirpur",
      landAreaKatha: 3,
      buildingType: BuildingType.RESIDENTIAL,
      floors: 5,
    });
    projectId = project.id;
    const tender = await Tender.create({
      project: project._id,
      owner: who.owner.id,
      title: "Tender",
      scope: "Build it",
      deadlineAt: new Date(Date.now() + 7 * 86_400_000),
      items: [{ id: "a", description: "Concrete", unit: "cft", quantity: 100 }],
      status: TenderStatus.AWARDED,
    });
    const bid = await Bid.create({
      tender: tender._id,
      contractor: who.contractor.id,
      lines: [{ itemId: "a", ratePerUnitBdt: 20, amountBdt: 2000 }],
      totalBdt: 2000,
      timelineWeeks: 10,
      validityDays: 30,
      status: BidStatus.AWARDED,
    });
    const contract = await BuildContract.create({
      project: project._id,
      tender: tender._id,
      bid: bid._id,
      client: who.owner.id,
      contractor: who.contractor.id,
      contractSumBdt: 2000,
      timelineWeeks: 10,
    });
    // Created through save(), so each carries a valid ledger seal.
    paidStageId = (
      await Milestone.create({
        buildContract: contract._id,
        project: project._id,
        order: 1,
        title: "Foundation",
        amountPct: 50,
        amountBdt: 1000,
        status: MilestoneStatus.RELEASED,
        releasedAt: new Date(),
        releasedAmountBdt: 1000,
      })
    ).id;
    openStageId = (
      await Milestone.create({
        buildContract: contract._id,
        project: project._id,
        order: 2,
        title: "Ground floor slab",
        amountPct: 50,
        amountBdt: 1000,
        status: MilestoneStatus.FUNDED,
      })
    ).id;
  });

  afterAll(async () => {
    await api?.stop();
  });

  it("lets only the owner issue one, sealing today's figures", async () => {
    const byStranger = await api.call(
      "POST",
      `/projects/${projectId}/certificates`,
      who.stranger.token
    );
    expect(byStranger.status).toBe(404);

    const issued = await api.call("POST", `/projects/${projectId}/certificates`, who.owner.token);
    expect(issued.status).toBe(201);
    const cert = issued.body.data.certificate;
    expect(cert.code).toMatch(/^[A-Za-z0-9_-]{20}$/);
    expect(cert.snapshot).toMatchObject({
      projectTitle: "Family house",
      ownerName: expect.any(String),
      contractSumBdt: 2000,
      releasedBdt: 1000,
      permit: "NOT_STARTED",
    });
    expect(cert.snapshot.stages).toHaveLength(2);
    code = cert.code;
    certId = cert.id;

    const list = await api.call("GET", `/projects/${projectId}/certificates`, who.owner.token);
    expect(list.body.data.certificates).toHaveLength(1);
  });

  it("verifies on the public page with no login", async () => {
    const res = await api.call("GET", `/public/certificates/${code}`);
    expect(res.status).toBe(200);
    expect(res.body.data.certificate.check).toMatchObject({
      verdict: "VALID",
      sealIntact: true,
      ledgerIntact: true,
      agreesWithLedger: true,
      releasedSince: 0,
    });

    const junk = await api.call("GET", "/public/certificates/not-a-code");
    expect(junk.status).toBe(404);
    const unknown = await api.call("GET", `/public/certificates/${"A".repeat(20)}`);
    expect(unknown.status).toBe(404);
  });

  it("counts a stage paid after issue as progress", async () => {
    const { Milestone } = await import("../models/Milestone");
    const stage = await Milestone.findById(openStageId);
    stage!.status = MilestoneStatus.RELEASED;
    stage!.releasedAt = new Date();
    stage!.releasedAmountBdt = 1000;
    await stage!.save();

    const res = await api.call("GET", `/public/certificates/${code}`);
    expect(res.body.data.certificate.check).toMatchObject({
      verdict: "VALID",
      releasedSince: 1,
      releasedBdtNow: 2000,
    });
  });

  it("turns invalid when a payment record is edited behind the platform's back", async () => {
    const { Milestone } = await import("../models/Milestone");
    // updateOne skips the save hook, so the seal isn't refreshed: exactly
    // what an edit made straight in the database looks like.
    await Milestone.updateOne(
      { _id: paidStageId },
      { $set: { status: MilestoneStatus.FUNDED, releasedAmountBdt: 0 } }
    );

    const res = await api.call("GET", `/public/certificates/${code}`);
    const check = res.body.data.certificate.check;
    expect(check.verdict).toBe("INVALID");
    expect(check.ledgerIntact).toBe(false);
    expect(check.agreesWithLedger).toBe(false);
    expect(check.problems.join(" ")).toMatch(/Foundation/);

    // And a new certificate can't be issued on top of the edited record.
    const again = await api.call("POST", `/projects/${projectId}/certificates`, who.owner.token);
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("LEDGER_INTEGRITY");

    // Put it back so the next test checks revoking alone.
    const stage = await Milestone.findById(paidStageId);
    stage!.status = MilestoneStatus.RELEASED;
    stage!.releasedAmountBdt = 1000;
    await stage!.save();
  });

  it("notices a certificate edited after issue", async () => {
    const { ProgressCertificate } = await import("../models/ProgressCertificate");
    const cert = await ProgressCertificate.findById(certId);
    const snapshot = JSON.parse(cert!.snapshotJson);
    snapshot.releasedBdt = 2_000_000;
    await ProgressCertificate.updateOne(
      { _id: certId },
      { $set: { snapshotJson: JSON.stringify(snapshot) } }
    );

    const res = await api.call("GET", `/public/certificates/${code}`);
    expect(res.body.data.certificate.check).toMatchObject({
      verdict: "INVALID",
      sealIntact: false,
    });

    await ProgressCertificate.updateOne(
      { _id: certId },
      { $set: { snapshotJson: cert!.snapshotJson } }
    );
  });

  it("refuses to email without a mail server, and says revoked once revoked", async () => {
    const send = await api.call(
      "POST",
      `/projects/${projectId}/certificates/${certId}/send`,
      who.owner.token,
      { email: "officer@bank.example" }
    );
    // The test server has no email key.
    expect(send.status).toBe(503);

    const byStranger = await api.call(
      "POST",
      `/projects/${projectId}/certificates/${certId}/revoke`,
      who.stranger.token
    );
    expect(byStranger.status).toBe(404);

    const revoked = await api.call(
      "POST",
      `/projects/${projectId}/certificates/${certId}/revoke`,
      who.owner.token
    );
    expect(revoked.status).toBe(200);
    expect(revoked.body.data.certificate.revokedAt).toBeTruthy();

    const res = await api.call("GET", `/public/certificates/${code}`);
    expect(res.body.data.certificate.check.verdict).toBe("REVOKED");

    const sendRevoked = await api.call(
      "POST",
      `/projects/${projectId}/certificates/${certId}/send`,
      who.owner.token,
      { email: "officer@bank.example" }
    );
    expect(sendRevoked.status).toBe(409);
  });
});
