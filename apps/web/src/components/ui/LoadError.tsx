import Link from "next/link";
import type { LoadErrorInfo } from "@/lib/loadError";
import { Alert } from "./Alert";

/**
 * A failed load, said as one — never as an empty list. Offers Retry when
 * retrying can help, and a way back in when the session has ended.
 */
export function LoadError({
  error,
  onRetry,
  retrying = false,
  className = "",
}: {
  error: LoadErrorInfo;
  onRetry?: () => void;
  retrying?: boolean;
  className?: string;
}) {
  return (
    <Alert className={className}>
      <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span>{error.message}</span>
        {error.kind === "signedOut" ? (
          <Link href="/auth" className="font-bold underline underline-offset-2">
            Sign in
          </Link>
        ) : (
          error.retryable &&
          onRetry && (
            <button
              type="button"
              onClick={onRetry}
              disabled={retrying}
              className="font-bold underline underline-offset-2 disabled:opacity-60"
            >
              {retrying ? "Retrying…" : "Retry"}
            </button>
          )
        )}
      </span>
    </Alert>
  );
}

/** The "show more" control under a paginated list. */
export function LoadMore({
  onClick,
  loading,
  remaining,
}: {
  onClick: () => void;
  loading: boolean;
  /** How many are still to come, when known. */
  remaining?: number;
}) {
  return (
    <div className="mt-6 flex justify-center">
      <button
        type="button"
        onClick={onClick}
        disabled={loading}
        className="rounded-full btn-secondary px-6 py-2.5 text-sm disabled:opacity-60"
      >
        {loading ? "Loading…" : remaining ? `Show more (${remaining} left)` : "Show more"}
      </button>
    </div>
  );
}
