"use client";

// Visitors never see a technical error. Next.js logs the details on the server.
import { useEffect } from "react";

export default function ErrorPage({ error, retry }: { error: Error; retry: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <div role="alert" className="card mx-auto mt-16 max-w-xl p-8 text-center">
      <h1 className="text-2xl font-medium">Something went wrong on our side</h1>
      <p className="mt-2 text-muted">Please try again in a few minutes.</p>
      <button type="button" onClick={() => retry()} className="btn-gold mt-5">
        Try again
      </button>
    </div>
  );
}
