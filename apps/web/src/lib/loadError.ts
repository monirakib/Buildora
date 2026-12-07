import { ApiError } from "./api";

/**
 * Why a load failed, in the terms a screen needs to decide what to show.
 *
 * The distinction that matters is between "there is nothing here" and "we
 * couldn't find out". A page that turns a failed request into an empty list
 * tells a land owner their project has no contract when the truth is that the
 * server didn't answer — and invites them to act on that. So every load either
 * succeeds (and may be empty) or lands in one of these, each with its own
 * wording and whether retrying can help.
 */
export type LoadErrorKind = "signedOut" | "forbidden" | "notFound" | "network" | "server";

export interface LoadErrorInfo {
  kind: LoadErrorKind;
  message: string;
  /** False when pressing Retry cannot change the outcome. */
  retryable: boolean;
}

export function describeLoadError(err: unknown, what = "this"): LoadErrorInfo {
  if (err instanceof ApiError) {
    if (err.status === 401) {
      return {
        kind: "signedOut",
        message: "Your session has ended. Sign in again to continue.",
        retryable: false,
      };
    }
    if (err.status === 403) {
      return {
        kind: "forbidden",
        message: err.message || `You don't have access to ${what}.`,
        retryable: false,
      };
    }
    if (err.status === 404) {
      return {
        kind: "notFound",
        message: err.message || `We couldn't find ${what}.`,
        retryable: false,
      };
    }
    if (err.status === 429) {
      return { kind: "server", message: err.message, retryable: true };
    }
    if (err.status >= 500) {
      return {
        kind: "server",
        message: `Buildora couldn't load ${what} just now. This is on our side, not yours.`,
        retryable: true,
      };
    }
    return { kind: "server", message: err.message, retryable: true };
  }
  // fetch() rejects with a TypeError when the request never got an answer:
  // offline, DNS, the API asleep on a cold start, CORS.
  return {
    kind: "network",
    message: `Couldn't reach Buildora to load ${what}. Check your connection and try again.`,
    retryable: true,
  };
}
