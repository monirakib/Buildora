/** Shown when something couldn't be fetched, so an outage never looks like "nothing yet". */
export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="alert alert-danger flex-wrap items-center">
      <span className="min-w-0 flex-1">{message}</span>
      <button type="button" onClick={onRetry} className="btn-secondary px-4 py-1.5 text-sm">
        Try again
      </button>
    </div>
  );
}
