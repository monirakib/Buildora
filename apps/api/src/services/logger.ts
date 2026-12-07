/**
 * Structured logging, without a logging library.
 *
 * One JSON object per line on stdout/stderr. That is the whole format, and it
 * is chosen for where the API actually runs: Render keeps whatever the process
 * prints and lets you search it, so a line that is already JSON can be filtered
 * by `event` or `requestId` without a log shipper, an agent or a bill. A
 * library would add little beyond what these forty lines do.
 *
 * The part that matters is `redact`. Logs are the place secrets leak from most
 * quietly — nobody reviews them, they are kept for days, and they are read by
 * people who were never meant to see a password. So every field passes through
 * a deny-list of key names before it is printed, and the call sites are written
 * to hand over shapes and ids, never request bodies.
 */

type Level = "debug" | "info" | "warn" | "error";

/**
 * Key names whose values are never printed, matched case-insensitively against
 * every key at every depth. Deliberately broad: a false positive costs one
 * `[redacted]` in a log line, a false negative costs a credential.
 */
const SENSITIVE_KEY =
  /pass(word)?|secret|token|authorization|cookie|api[-_]?key|credential|nid|otp|bank|card|signature|session[-_]?key|store[-_]?passwd|private/i;

const MAX_DEPTH = 5;
const MAX_STRING = 2000;

/** Copies a value with every sensitive key's value replaced. Exported for tests. */
export function redact(value: unknown, depth = 0): unknown {
  if (value == null) return value;
  if (typeof value === "string") {
    return value.length > MAX_STRING ? `${value.slice(0, MAX_STRING)}…` : value;
  }
  if (typeof value !== "object") return value;
  if (depth >= MAX_DEPTH) return "[depth]";

  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
      // The stack is the point of logging an error at all. It holds code
      // locations, not data.
      stack: value.stack,
      ...("code" in value ? { code: (value as { code?: unknown }).code } : {}),
    };
  }
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => redact(v, depth + 1));

  const out: Record<string, unknown> = {};
  for (const [key, inner] of Object.entries(value as Record<string, unknown>)) {
    out[key] = SENSITIVE_KEY.test(key) ? "[redacted]" : redact(inner, depth + 1);
  }
  return out;
}

function write(level: Level, event: string, fields: Record<string, unknown> = {}) {
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    event,
    ...(redact(fields) as Record<string, unknown>),
  });
  // Errors and warnings to stderr so they can be told apart even where the
  // platform does not parse the JSON.
  if (level === "error" || level === "warn") console.error(line);
  else console.log(line);
}

export const log = {
  debug: (event: string, fields?: Record<string, unknown>) => write("debug", event, fields),
  info: (event: string, fields?: Record<string, unknown>) => write("info", event, fields),
  warn: (event: string, fields?: Record<string, unknown>) => write("warn", event, fields),
  error: (event: string, fields?: Record<string, unknown>) => write("error", event, fields),
};
