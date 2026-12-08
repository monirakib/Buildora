/**
 * Answering a contact request: only the professional who received it can, only
 * once, and a decline lets the land owner ask again.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { InquiryStatus, UserRole } from "@buildora/shared";
import { startTestApi, type TestApi } from "./harness";

type TestUser = Awaited<ReturnType<TestApi["createUser"]>>;

let api: TestApi;
let owner: TestUser;
let architect: TestUser;
let otherArchitect: TestUser;

const accept = { status: InquiryStatus.ACCEPTED };
const decline = { status: InquiryStatus.DECLINED };

/** The land owner sends a request through the real route and gets its id back. */
async function sendRequest(to: TestUser) {
  const res = await api.call("POST", "/inquiries", owner.token, {
    professionalId: String(to.id),
    message: "I would like to build a house",
  });
  expect(res.status).toBe(201);
  return res.body.data.inquiry.id as string;
}

beforeAll(async () => {
  api = await startTestApi();
  owner = await api.createUser("owner", UserRole.LAND_OWNER);
  architect = await api.createUser("architect", UserRole.ARCHITECT);
  otherArchitect = await api.createUser("otherarchitect", UserRole.ARCHITECT);
}, 120_000);

afterAll(async () => {
  await api.stop();
});

describe("answering a contact request", () => {
  it("lets only the professional who received it answer", async () => {
    const id = await sendRequest(architect);

    expect((await api.call("PATCH", `/inquiries/${id}`, owner.token, accept)).status).toBe(404);
    expect((await api.call("PATCH", `/inquiries/${id}`, otherArchitect.token, accept)).status).toBe(
      404
    );

    const res = await api.call("PATCH", `/inquiries/${id}`, architect.token, accept);
    expect(res.status).toBe(200);
    expect(res.body.data.inquiry.status).toBe(InquiryStatus.ACCEPTED);
  });

  it("can't be answered twice", async () => {
    const id = await sendRequest(otherArchitect);
    await api.call("PATCH", `/inquiries/${id}`, otherArchitect.token, decline);

    const again = await api.call("PATCH", `/inquiries/${id}`, otherArchitect.token, accept);
    expect(again.status).toBe(409);
  });

  it("lets the land owner ask again after a decline", async () => {
    // The previous test left a declined request with this architect.
    await sendRequest(otherArchitect);
  });

  it("refuses any status other than accepted or declined", async () => {
    const mine = await api.call("GET", "/inquiries/mine", architect.token);
    const id = mine.body.data.inquiries[0].id;

    const res = await api.call("PATCH", `/inquiries/${id}`, architect.token, {
      status: InquiryStatus.SENT,
    });
    expect(res.status).toBe(400);
  });
});
