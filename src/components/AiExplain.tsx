"use client";

// "Explain this for my site" button on each finding. Calls Claude on the server
// (POST /api/scans/[id]/explain); answers are cached per scan + finding.
import { useState } from "react";
import { SORRY } from "@/lib/messages";

type State = { kind: "idle" } | { kind: "loading" } | { kind: "done"; text: string } | { kind: "error"; message: string };

export function AiExplain({ scanId, issueKey }: { scanId: string; issueKey: string }) {
  const [state, setState] = useState<State>({ kind: "idle" });

  async function explain() {
    setState({ kind: "loading" });
    try {
      const res = await fetch(`/api/scans/${scanId}/explain`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: issueKey }),
      });
      const data = await res.json().catch(() => ({}));
      setState(res.ok ? { kind: "done", text: data.text } : { kind: "error", message: data.error ?? SORRY });
    } catch (err) {
      console.error(err);
      setState({ kind: "error", message: SORRY });
    }
  }

  if (state.kind === "done") {
    return (
      <div className="mt-4 rounded-xl border border-[#d9d2f5] bg-[#f7f5ff] p-4" aria-live="polite">
        <p className="text-sm font-semibold text-[#4b3aa8]">
          <span aria-hidden="true">✦ </span>AI explanation for your site
        </p>
        <p className="mt-2 whitespace-pre-line text-ink/85">{state.text}</p>
        <p className="mt-3 text-xs text-muted">Written by AI from this scan&apos;s data. Check the steps before changing your live site.</p>
      </div>
    );
  }

  return (
    <div className="mt-4">
      <button
        type="button"
        onClick={explain}
        disabled={state.kind === "loading"}
        className="inline-flex items-center gap-2 rounded-[10px] border border-[#d9d2f5] bg-[#f7f5ff] px-3.5 py-2 text-sm font-medium text-[#4b3aa8] hover:bg-[#efebff] disabled:opacity-60"
      >
        <span aria-hidden="true">✦</span>
        {state.kind === "loading" ? "Writing an explanation…" : "Explain this for my site (AI)"}
      </button>
      {state.kind === "error" && (
        <p role="alert" className="mt-2 text-sm text-[#9a1c1c]">
          {state.message}
        </p>
      )}
    </div>
  );
}
