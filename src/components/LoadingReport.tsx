"use client";

// "Loading report…" with a time limit: if nothing arrives, say so and offer to try again.
import { useEffect, useState } from "react";

const WAIT_MS = 30_000;

export function LoadingReport({ stalled, onRetry }: { /** Set by a caller that keeps its own time. */ stalled?: boolean; onRetry?: () => void }) {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (stalled !== undefined) return;
    const t = setTimeout(() => setLate(true), WAIT_MS);
    return () => clearTimeout(t);
  }, [stalled]);

  if (!(stalled ?? late)) {
    return (
      <p role="status" className="card p-7 text-muted">
        Loading report…
      </p>
    );
  }
  return (
    <div role="alert" className="card p-7">
      <h2 className="text-xl font-medium">We couldn&apos;t load your report yet</h2>
      <p className="mt-1 text-muted">This is taking longer than it should. Please try again. If it still doesn&apos;t open, come back in a few minutes.</p>
      <button type="button" onClick={onRetry ?? (() => window.location.reload())} className="btn-gold mt-4">
        Try again
      </button>
    </div>
  );
}
