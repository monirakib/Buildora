import type { Server as HttpServer } from "node:http";
import { isValidObjectId } from "mongoose";
import { Server, type Socket } from "socket.io";
import {
  CALL_EVENTS,
  CallMedia,
  CallStatus,
  NotificationType,
  type CallDescriptionPayload,
  type CallIcePayload,
  type CallMediaStatePayload,
  type CallPeer,
  type CallStartPayload,
} from "@buildora/shared";
import { verifyAccessToken } from "../services/jwt";
import { env } from "../config/env";
import { allowedOrigins } from "../config/origins";
import { Call } from "../models/Call";
import { touchSession } from "../models/Session";
import { User } from "../models/User";
import { mayCall } from "../services/callAccess";
import { notify } from "../services/notifications";
import { isUserOnline, registerIo, userRoom } from "./push";
import { safeOn } from "./safeOn";

// Presence and per-user pushes live in ./push, which holds the io reference.
// Re-exported here so the REST controllers that already ask signaling "is this
// user online?" keep working unchanged.
export { isUserOnline } from "./push";

/** Stamps "last seen" so an offline user can be shown as "Active 5 mins ago". */
async function touchLastSeen(userId: string) {
  await User.updateOne({ _id: userId }, { lastSeenAt: new Date() }).catch(() => null);
}

/** How long a call may ring before it counts as missed. */
const RING_TIMEOUT_MS = 45_000;

/** The most calls one person may start in a minute, so a script cannot ring someone nonstop. */
const MAX_DIALS_PER_MINUTE = 6;

/**
 * Attaches the WebRTC signaling server to the shared HTTP server. Audio flows
 * peer-to-peer between browsers; this server only carries the signaling — who's
 * calling whom, accept/reject, and the SDP/ICE handshake — plus it writes each
 * call to the DB as history.
 */
export function attachSignaling(
  server: HttpServer,
  // Only the tests change this, so they need not wait most of a minute for a ring to time out.
  { ringTimeoutMs = RING_TIMEOUT_MS }: { ringTimeoutMs?: number } = {}
) {
  const io = new Server(server, {
    // The same allowlist the REST side uses. Passing the parsed array rather
    // than the raw env string matters now that CORS_ORIGIN can hold several
    // origins — as one string it would be compared whole and never match.
    cors: { origin: allowedOrigins, credentials: true },
  });
  registerIo(io);

  // Active calls kept in memory so we can route each signal to the right peer
  // and enforce that only participants can signal on a call. The DB row is the
  // durable record; this map is just the live routing table.
  const activeCalls = new Map<string, { caller: string; callee: string }>();

  // One timer per ringing call, so finalize() can cancel it when the call ends
  // some other way first (answered, declined, cancelled).
  const ringTimers = new Map<string, NodeJS.Timeout>();

  // When each person last started a call, kept for a minute, for the dial limit.
  const dialLog = new Map<string, number[]>();

  /** Records a dial attempt and says whether this person is over the limit. */
  function dialedTooOften(userId: string): boolean {
    const now = Date.now();
    const recent = (dialLog.get(userId) ?? []).filter((at) => now - at < 60_000);
    recent.push(now);
    dialLog.set(userId, recent);
    return recent.length > MAX_DIALS_PER_MINUTE;
  }

  // Refresh "last seen" for everyone currently connected, so the timestamp is
  // still about right if the server stops without clean disconnects. `unref()`
  // keeps this timer from holding the process open.
  setInterval(() => {
    // Forget people who have not dialed for a minute, so the map cannot grow forever.
    const cutoff = Date.now() - 60_000;
    for (const [userId, times] of dialLog) {
      if (times.every((at) => at < cutoff)) dialLog.delete(userId);
    }
    const ids = [...io.sockets.sockets.values()].map((s) => s.data.userId as string);
    if (ids.length === 0) return;
    User.updateMany({ _id: { $in: ids } }, { lastSeenAt: new Date() }).catch(() => null);
  }, 60_000).unref();

  /** Given a call and one participant, returns the other participant's id. */
  function peerOf(callId: unknown, me: string): string | null {
    if (typeof callId !== "string") return null;
    const call = activeCalls.get(callId);
    if (!call) return null;
    if (call.caller === me) return call.callee;
    if (call.callee === me) return call.caller;
    return null; // not a participant — ignore the signal
  }

  /**
   * Finalizes a call: stamps the terminal status (and talk time if it was
   * answered) on the DB row and drops it from the live map.
   */
  async function finalize(callId: string, status: CallStatus) {
    activeCalls.delete(callId);
    clearTimeout(ringTimers.get(callId));
    ringTimers.delete(callId);
    const call = await Call.findById(callId).catch(() => null);
    if (!call || call.endedAt) return;
    call.status = status;
    call.endedAt = new Date();
    if (call.answeredAt) {
      call.durationSec = Math.max(
        0,
        Math.round((call.endedAt.getTime() - call.answeredAt.getTime()) / 1000)
      );
    }
    await call.save().catch(() => null);

    // A call nobody picked up is the one call outcome worth a notification —
    // the callee never saw it ring, so the bell is how they find out.
    if (status === CallStatus.MISSED) {
      const caller = await User.findById(call.caller)
        .select("name")
        .catch(() => null);
      notify(String(call.callee), {
        type: NotificationType.CALL,
        title: `Missed ${call.media === CallMedia.VIDEO ? "video " : ""}call from ${caller?.name ?? "someone"}`,
        body: "They tried to reach you. Open the conversation to call them back.",
        link: "/messages",
        actorId: String(call.caller),
      });
    }
  }

  /**
   * Nobody picked up in time. Stops the callee's ringing, tells the caller the
   * person is unavailable, and records the call as missed. Does nothing if the
   * call was answered in the meantime.
   */
  async function ringTimedOut(callId: string) {
    try {
      ringTimers.delete(callId);
      const call = activeCalls.get(callId);
      if (!call) return;
      const record = await Call.findById(callId).select("status");
      if (record?.status !== CallStatus.RINGING) return;
      io.to(userRoom(call.callee)).emit(CALL_EVENTS.cancelled, { callId });
      io.to(userRoom(call.caller)).emit(CALL_EVENTS.unavailable, { callId });
      await finalize(callId, CallStatus.MISSED);
    } catch (err) {
      console.error("[signaling] ring timeout failed:", err);
    }
  }

  // --- Handshake auth: verify the JWT and its session, exactly like the REST
  // requireAuth middleware, then remember who this socket belongs to. ---
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token as string | undefined;
      if (!token) return next(new Error("Authentication required"));
      const payload = await verifyAccessToken(token);

      if (!payload.sid) return next(new Error("Session expired"));
      // The User-Agent is not checked here — `bindUserAgent` is left off.
      // Socket.IO's handshake carries the browser's, but it also reconnects on
      // its own after a network blip, and failing a reconnect on a header the
      // user never sees would drop calls for no security gain — the REST side
      // already binds the same session.
      const touched = await touchSession(payload.sid, payload.sub, {
        ip: socket.handshake.address,
      });
      if (!touched.ok) return next(new Error("Session expired"));

      const user = await User.findById(payload.sub).select("name username role profile.avatarUrl");
      if (!user) return next(new Error("User not found"));

      socket.data.userId = payload.sub;
      socket.data.me = {
        id: payload.sub,
        name: user.name,
        username: user.username,
        role: user.role,
        avatarUrl: user.profile?.avatarUrl,
      } satisfies CallPeer;
      return next();
    } catch {
      return next(new Error("Invalid or expired token"));
    }
  });

  io.on("connection", (socket: Socket) => {
    const me: string = socket.data.userId;
    const meInfo: CallPeer = socket.data.me;
    socket.join(userRoom(me));
    touchLastSeen(me);

    // Every handler below is registered through safeOn, and reads its payload
    // with `?.`, because a client can send an event with nothing attached. See
    // safeOn.ts for what used to happen when it did.

    // Caller dials someone. Acks with { callId } so the caller can track the
    // call it just started, or { error } when the callee can't be reached.
    safeOn<CallStartPayload>(socket, CALL_EVENTS.start, async (payload, ack) => {
      const toUserId = payload?.toUserId;
      if (typeof toUserId !== "string" || !isValidObjectId(toUserId) || toUserId === me) {
        return ack?.({ error: "Invalid call target" });
      }
      if (dialedTooOften(me)) {
        return ack?.({ error: "You're calling too often, wait a minute and try again" });
      }
      const callee = await User.findById(toUserId).select("_id");
      if (!callee) return ack?.({ error: "User not found" });
      if (!(await mayCall(me, toUserId))) {
        return ack?.({ error: "You can only call people you have a conversation or meeting with" });
      }

      // Only the two kinds are accepted; anything else is treated as voice.
      const media = payload?.media === CallMedia.VIDEO ? CallMedia.VIDEO : CallMedia.AUDIO;
      const call = await Call.create({
        caller: me,
        callee: toUserId,
        status: CallStatus.RINGING,
        media,
      });
      const callId = call._id.toString();

      if (!isUserOnline(toUserId)) {
        await finalize(callId, CallStatus.MISSED);
        return ack?.({ error: "User is offline" });
      }

      activeCalls.set(callId, { caller: me, callee: toUserId });
      io.to(userRoom(toUserId)).emit(CALL_EVENTS.incoming, { callId, from: meInfo, media });
      // If nobody answers, end the ring ourselves rather than leaving it open.
      const timer = setTimeout(() => ringTimedOut(callId), ringTimeoutMs);
      timer.unref();
      ringTimers.set(callId, timer);
      return ack?.({ callId });
    });

    // Callee picks up. Tell the caller so it starts the WebRTC offer.
    safeOn<{ callId?: unknown }>(socket, CALL_EVENTS.accept, async (payload) => {
      const callId = payload?.callId;
      if (typeof callId !== "string") return;
      const call = activeCalls.get(callId);
      if (!call || call.callee !== me) return;
      await Call.findByIdAndUpdate(callId, {
        status: CallStatus.ACCEPTED,
        answeredAt: new Date(),
      }).catch(() => null);
      io.to(userRoom(call.caller)).emit(CALL_EVENTS.accepted, { callId });
    });

    // Callee declines the invite.
    safeOn<{ callId?: unknown }>(socket, CALL_EVENTS.reject, async (payload) => {
      const callId = payload?.callId;
      if (typeof callId !== "string") return;
      const call = activeCalls.get(callId);
      if (!call || call.callee !== me) return;
      io.to(userRoom(call.caller)).emit(CALL_EVENTS.rejected, { callId });
      await finalize(callId, CallStatus.REJECTED);
    });

    // Caller gives up before the callee answered.
    safeOn<{ callId?: unknown }>(socket, CALL_EVENTS.cancel, async (payload) => {
      const callId = payload?.callId;
      if (typeof callId !== "string") return;
      const call = activeCalls.get(callId);
      if (!call || call.caller !== me) return;
      io.to(userRoom(call.callee)).emit(CALL_EVENTS.cancelled, { callId });
      await finalize(callId, CallStatus.CANCELLED);
    });

    // Either party hangs up. If it had connected it's a normal end; if it was
    // still ringing, it counts as a cancel (caller) or reject (callee).
    safeOn<{ callId?: unknown }>(socket, CALL_EVENTS.hangup, async (payload) => {
      const callId = payload?.callId;
      if (typeof callId !== "string") return;
      const call = activeCalls.get(callId);
      const other = peerOf(callId, me);
      if (!call || !other) return;
      io.to(userRoom(other)).emit(CALL_EVENTS.ended, { callId });
      const record = await Call.findById(callId)
        .select("status")
        .catch(() => null);
      const wasAnswered = record?.status === CallStatus.ACCEPTED;
      await finalize(
        callId,
        wasAnswered
          ? CallStatus.ENDED
          : call.caller === me
            ? CallStatus.CANCELLED
            : CallStatus.REJECTED
      );
    });

    // --- Pure relay: forward the SDP offer/answer and ICE candidates to the
    // other participant. The server never inspects the media, just routes it. ---
    safeOn<CallDescriptionPayload>(socket, CALL_EVENTS.offer, (payload) => {
      const other = peerOf(payload?.callId, me);
      if (other) io.to(userRoom(other)).emit(CALL_EVENTS.peerOffer, payload);
    });
    safeOn<CallDescriptionPayload>(socket, CALL_EVENTS.answer, (payload) => {
      const other = peerOf(payload?.callId, me);
      if (other) io.to(userRoom(other)).emit(CALL_EVENTS.peerAnswer, payload);
    });
    safeOn<CallIcePayload>(socket, CALL_EVENTS.ice, (payload) => {
      const other = peerOf(payload?.callId, me);
      if (other) io.to(userRoom(other)).emit(CALL_EVENTS.peerIce, payload);
    });
    // "My camera/screen went on or off." The video track is negotiated once at
    // the start of the call and swapped underneath, so this note is how the
    // other side knows whether to show a video tile or the camera-off avatar.
    safeOn<CallMediaStatePayload>(socket, CALL_EVENTS.mediaState, (payload) => {
      const other = peerOf(payload?.callId, me);
      if (other) io.to(userRoom(other)).emit(CALL_EVENTS.peerMediaState, payload);
    });

    // A dropped connection ends any calls this tab was on — but only if the
    // user has no other tab still connected (so a refresh doesn't kill a call).
    safeOn(socket, "disconnect", async () => {
      // Stamped on every tab close: whichever one goes last leaves the correct
      // "last seen" behind, which is what the offline label counts from.
      await touchLastSeen(me);
      if (isUserOnline(me)) return;
      for (const [callId, call] of activeCalls) {
        if (call.caller !== me && call.callee !== me) continue;
        const other = call.caller === me ? call.callee : call.caller;
        io.to(userRoom(other)).emit(CALL_EVENTS.ended, { callId });
        const record = await Call.findById(callId)
          .select("status")
          .catch(() => null);
        await finalize(
          callId,
          record?.status === CallStatus.ACCEPTED ? CallStatus.ENDED : CallStatus.MISSED
        );
      }
    });
  });

  return io;
}
