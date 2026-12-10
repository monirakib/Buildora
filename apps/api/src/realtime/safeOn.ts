import type { Socket } from "socket.io";

/** The reply function a client may pass along with an event, when it wants an answer. */
export type Ack = (reply: Record<string, unknown>) => void;

/**
 * Registers a Socket.IO event handler that can never take the server down.
 *
 * **The bug this prevents.** A handler written as
 * `async ({ callId }) => { ... }` throws a TypeError the moment a client emits
 * the event with no argument, because `{ callId }` cannot be taken out of
 * `undefined`. An async function turns that throw into a rejected promise, and
 * Socket.IO does not wait on the promise it gets back, so nothing ever handles
 * the rejection. Since Node 15 an unhandled rejection ends the whole process, so
 * one signed-in user sending one malformed message disconnected everybody.
 *
 * **What this does.** It catches both kinds of failure — a handler that throws
 * straight away and one that rejects later — and logs them instead.
 *
 * **What the handler receives.** The payload is whatever the client sent, so it
 * can be anything, including nothing. Handlers must read it defensively
 * (`payload?.callId`) and check the type before using a value. The acknowledgement
 * is passed as `undefined` unless it really is a function.
 */
export function safeOn<Payload>(
  socket: Pick<Socket, "on">,
  event: string,
  handler: (payload: Payload | undefined, ack: Ack | undefined) => void | Promise<void>
) {
  socket.on(event, (payload?: Payload, maybeAck?: unknown) => {
    const report = (err: unknown) => console.error(`[signaling] "${event}" handler failed:`, err);
    const ack = typeof maybeAck === "function" ? (maybeAck as Ack) : undefined;
    try {
      // Promise.resolve covers a plain function and an async one with one line.
      Promise.resolve(handler(payload, ack)).catch(report);
    } catch (err) {
      report(err);
    }
  });
}
