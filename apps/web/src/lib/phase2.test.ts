import { describe, expect, it } from "vitest";
import { ApiError, idempotencyHeader, newIdempotencyKey } from "./api";
import { mergeMessages } from "./apiMessages";
import { describeLoadError } from "./loadError";

/**
 * The client halves of the reliability work: how a failed load is described
 * (so it is never shown as an empty list), how thread pages merge, and the
 * idempotency keys sent with payments, orders and bids.
 */

describe("describeLoadError", () => {
  it("treats a 401 as an ended session, with no retry", () => {
    const info = describeLoadError(new ApiError("Authentication required", 401));
    expect(info).toMatchObject({ kind: "signedOut", retryable: false });
  });

  it("passes a 403's own reason through, with no retry", () => {
    const info = describeLoadError(new ApiError("Only the owner can read the bids", 403));
    expect(info).toEqual({
      kind: "forbidden",
      message: "Only the owner can read the bids",
      retryable: false,
    });
  });

  it("offers a retry for a server failure and says whose fault it is", () => {
    const info = describeLoadError(new ApiError("Internal server error", 500), "the contract");
    expect(info.kind).toBe("server");
    expect(info.retryable).toBe(true);
    expect(info.message).toContain("the contract");
  });

  it("treats a request that never got an answer as a network problem", () => {
    const info = describeLoadError(new TypeError("Failed to fetch"), "your projects");
    expect(info).toMatchObject({ kind: "network", retryable: true });
  });
});

describe("mergeMessages", () => {
  const m = (id: string, at: number) => ({
    id,
    senderId: "u",
    senderName: "U",
    body: id,
    createdAt: new Date(at).toISOString(),
  });

  it("puts an earlier page above, keeps one copy of each, oldest first", () => {
    const current = [m("c", 3), m("d", 4)];
    const earlier = [m("a", 1), m("b", 2), m("c", 3)];
    expect(mergeMessages(current, earlier).map((x) => x.id)).toEqual(["a", "b", "c", "d"]);
  });

  it("adds new messages from a poll without dropping loaded history", () => {
    const loaded = [m("a", 1), m("b", 2), m("c", 3)];
    const newest = [m("c", 3), m("d", 4)];
    expect(mergeMessages(loaded, newest).map((x) => x.id)).toEqual(["a", "b", "c", "d"]);
  });
});

describe("idempotency keys", () => {
  it("are unique and match the server's accepted pattern", () => {
    const keys = new Set(Array.from({ length: 200 }, newIdempotencyKey));
    expect(keys.size).toBe(200);
    for (const key of keys) expect(key).toMatch(/^[A-Za-z0-9_-]{8,128}$/);
  });

  it("only produce a header when there is a key", () => {
    expect(idempotencyHeader()).toEqual({});
    expect(idempotencyHeader("abc12345")).toEqual({ "Idempotency-Key": "abc12345" });
  });
});
