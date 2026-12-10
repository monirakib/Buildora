/**
 * Proves the call signalling is safe against a client that misbehaves:
 *  - an event sent with no payload no longer crashes the server;
 *  - a stranger cannot ring someone they have no conversation or meeting with;
 *  - nobody can start more than a handful of calls a minute;
 *  - a call nobody answers stops ringing and is recorded as missed.
 *
 * Real Socket.IO clients talk to a real server over a real (throwaway) database.
 */
import { createServer, type Server as HttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import { io as connect, type Socket as ClientSocket } from "socket.io-client";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { CALL_EVENTS, CallStatus, UserRole } from "@buildora/shared";
import { startTestApi, type TestApi } from "./harness";

let api: TestApi;
let httpServer: HttpServer;
let url: string;
const open: ClientSocket[] = [];

beforeAll(async () => {
  api = await startTestApi();
  const { attachSignaling } = await import("../realtime/signaling");
  httpServer = createServer();
  attachSignaling(httpServer, { ringTimeoutMs: 400 });
  await new Promise<void>((resolve) => httpServer.listen(0, resolve));
  url = `http://127.0.0.1:${(httpServer.address() as AddressInfo).port}`;
}, 120_000);

afterEach(() => {
  while (open.length) open.pop()!.disconnect();
});

afterAll(async () => {
  httpServer?.close();
  await api?.stop();
});

/** Connects as a signed-in user and waits until the server accepts the handshake. */
async function connectAs(token: string) {
  const socket = connect(url, { auth: { token }, transports: ["websocket"] });
  open.push(socket);
  await new Promise<void>((resolve, reject) => {
    socket.once("connect", () => resolve());
    socket.once("connect_error", reject);
  });
  return socket;
}

/** Emits call:start and returns the server's acknowledgement. */
function dial(socket: ClientSocket, toUserId: string): Promise<{ callId?: string; error?: string }> {
  return socket.timeout(5000).emitWithAck(CALL_EVENTS.start, { toUserId });
}

/** Waits for one server-to-client event. */
function waitFor<T = unknown>(socket: ClientSocket, event: string, ms = 5000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no "${event}" within ${ms} ms`)), ms);
    socket.once(event, (payload: T) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

// Six accounts, made once: the login route limits how many sign-ins one address
// may make in a few minutes, so a fresh pair per test would be refused.
// Each caller is used by one test only, because the dial limit counts per person.
type Account = { id: unknown; token: string };
let callee: Account;
let stranger: Account;
let friend: Account;
let meetingGuest: Account;
let spammer: Account;
let slowpoke: Account;

beforeAll(async () => {
  const { Conversation, sortPair } = await import("../models/Conversation");
  const { Meeting } = await import("../models/Meeting");
  callee = await api.createUser("sig-callee", UserRole.ARCHITECT);
  stranger = await api.createUser("sig-stranger", UserRole.LAND_OWNER);
  friend = await api.createUser("sig-friend", UserRole.LAND_OWNER);
  meetingGuest = await api.createUser("sig-meeting", UserRole.LAND_OWNER);
  spammer = await api.createUser("sig-spammer", UserRole.LAND_OWNER);
  slowpoke = await api.createUser("sig-slowpoke", UserRole.LAND_OWNER);

  // Who has a thread with the callee: everyone except the stranger and the meeting guest.
  for (const caller of [friend, spammer, slowpoke]) {
    const [userA, userB] = sortPair(String(caller.id), String(callee.id));
    await Conversation.create({ userA, userB });
  }
  // The meeting guest has no thread, only a booked meeting.
  await Meeting.collection.insertOne({ landOwner: meetingGuest.id, architect: callee.id });
}, 120_000);

describe("a client that sends bad events", () => {
  it("does not crash the server when events arrive with no payload", async () => {
    const socket = await connectAs(stranger.token);

    // Each of these used to throw inside an async handler and end the process.
    for (const event of [
      CALL_EVENTS.accept,
      CALL_EVENTS.reject,
      CALL_EVENTS.cancel,
      CALL_EVENTS.hangup,
      CALL_EVENTS.offer,
      CALL_EVENTS.answer,
      CALL_EVENTS.ice,
      CALL_EVENTS.mediaState,
    ]) {
      socket.emit(event);
      socket.emit(event, null);
      socket.emit(event, "not an object");
      socket.emit(event, { callId: 42 });
    }

    // Still alive, and still answering: an invalid target gets a proper refusal.
    const reply = await socket.timeout(5000).emitWithAck(CALL_EVENTS.start, {});
    expect(reply.error).toBe("Invalid call target");
  });
});

describe("who may be rung", () => {
  it("refuses to ring a stranger", async () => {
    const socket = await connectAs(stranger.token);
    await connectAs(callee.token); // online, so the only thing stopping the call is the rule

    const reply = await dial(socket, String(callee.id));
    expect(reply.callId).toBeUndefined();
    expect(reply.error).toMatch(/conversation or meeting/);
  });

  it("rings someone she has a conversation with", async () => {
    const caller = await connectAs(friend.token);
    const phone = await connectAs(callee.token);

    const incoming = waitFor<{ callId: string }>(phone, CALL_EVENTS.incoming);
    const reply = await dial(caller, String(callee.id));
    expect(reply.callId).toBeTruthy();
    expect((await incoming).callId).toBe(reply.callId);
  });

  it("allows a call between two people who booked a meeting", async () => {
    const caller = await connectAs(meetingGuest.token);
    await connectAs(callee.token);

    const reply = await dial(caller, String(callee.id));
    expect(reply.callId).toBeTruthy();
  });
});

describe("how often and how long", () => {
  it("stops a caller who dials more than six times a minute", async () => {
    const caller = await connectAs(spammer.token);
    await connectAs(callee.token);

    const replies = [];
    for (let i = 0; i < 7; i++) replies.push(await dial(caller, String(callee.id)));

    expect(replies.slice(0, 6).every((r) => r.callId)).toBe(true);
    expect(replies[6]!.error).toMatch(/too often/);
  });

  it("stops ringing and records a missed call when nobody answers", async () => {
    const caller = await connectAs(slowpoke.token);
    const phone = await connectAs(callee.token);

    const calleeStops = waitFor(phone, CALL_EVENTS.cancelled);
    const callerTold = waitFor(caller, CALL_EVENTS.unavailable);
    const reply = await dial(caller, String(callee.id));
    await Promise.all([calleeStops, callerTold]);

    // The events go out first and the database row is updated just after, so wait for it.
    const { Call } = await import("../models/Call");
    await vi.waitFor(async () => {
      const row = await Call.findById(reply.callId);
      expect(row?.status).toBe(CallStatus.MISSED);
    });
  });
});
