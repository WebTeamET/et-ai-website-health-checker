"use client";

// Add up to 2 competitors to an existing scan, from the Compare tab.
import { useState } from "react";
import { SORRY, UserError, visitorMessage } from "@/lib/messages";

export function AddCompetitors({ scanId, slots, onAdded, empty, compact }: { scanId: string; slots: number; onAdded: () => void; empty: boolean; /** Side panel: leave out the explainer boxes. */ compact?: boolean }) {
  const [values, setValues] = useState<string[]>(Array(slots).fill(""));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (slots <= 0) return null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/scans/${scanId}/competitors`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ competitors: values }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new UserError(data.error ?? SORRY);
      setValues(Array(slots).fill(""));
      onAdded();
    } catch (err) {
      setError(visitorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="add-comp-heading" className={empty && !compact ? "card p-8" : "card p-6"}>
      {empty && !compact && (
        <ul className="mb-6 grid gap-3 @xl:grid-cols-3" aria-label="What the comparison shows">
          {[
            ["Side-by-side scores", "Accessibility, security and errors for you and each competitor."],
            ["Who's ahead, where", "See which issues your competitors have already fixed."],
            ["Same checks, fair test", "Competitors are scanned with the same pages and devices as you."],
          ].map(([t, d]) => (
            <li key={t} className="tile p-4">
              <p className="font-medium">{t}</p>
              <p className="mt-1 text-sm text-muted">{d}</p>
            </li>
          ))}
        </ul>
      )}
      <h2 id="add-comp-heading" className="text-lg font-medium">
        {empty ? "Compare with your competitors" : "Add another competitor"}
      </h2>
      <p className="text-sm text-muted">
        {empty ? "Add up to 2 competitor websites. They're scanned now; results appear here in a few minutes." : "You can compare up to 2 competitors."}
      </p>
      <form onSubmit={submit} noValidate className="mt-4 flex flex-col gap-2 @xl:flex-row">
        {values.map((v, i) => (
          <div key={i} className="flex-1">
            <label htmlFor={`add-comp-${i}`} className="sr-only">
              Competitor {i + 1} website
            </label>
            <input
              id={`add-comp-${i}`}
              type="text"
              inputMode="url"
              spellCheck={false}
              placeholder={`competitor${i + 1}.com`}
              value={v}
              onChange={(e) => setValues((cur) => cur.map((x, j) => (j === i ? e.target.value : x)))}
              aria-describedby={error ? "add-comp-error" : undefined}
              className="field h-11 w-full text-base"
            />
          </div>
        ))}
        <button type="submit" disabled={busy || values.every((v) => !v.trim())} className="btn-gold h-11 disabled:opacity-60">
          {busy ? "Adding…" : "Compare"}
        </button>
      </form>
      {error && (
        <p id="add-comp-error" role="alert" className="mt-2 text-sm font-medium text-[#9a1c1c]">
          {error}
        </p>
      )}
    </section>
  );
}
