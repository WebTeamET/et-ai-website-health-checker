"use client";

// Shared fix checklist: tick items off as they're fixed. Saved on the server, so
// everyone with the link sees the same progress.
import { useMemo, useState } from "react";
import type { Checklist } from "@/lib/types";
import { Chevron } from "./FixList";
import { plainTitle } from "@/lib/guidance";

export interface ChecklistItem {
  key: string;
  ruleId: string;
  title: string;
  area: string;
  kind: "error" | "warning" | "concern";
  impact: string;
  where: string;
  /** How to fix it. Only for signed-in staff. */
  action?: string;
}

const KIND = {
  error: { label: "Error", cls: "bg-[#fdecec] text-[#9a1c1c]" },
  warning: { label: "Warning", cls: "bg-[#fff4e5] text-[#8a4b00]" },
  concern: { label: "Journey", cls: "bg-sky-50 text-sky-900" },
} as const;

/** compact: side panel version, with everyday titles and no instructions under each item. */
export function FixChecklist({ scanId, items, initial, compact }: { scanId: string; items: ChecklistItem[]; initial: Checklist; compact?: boolean }) {
  const [list, setList] = useState(initial);
  const [hideDone, setHideDone] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");

  const done = items.filter((i) => list.items[i.key]?.done).length;
  const pct = items.length ? Math.round((done / items.length) * 100) : 100;
  const areas = useMemo(() => [...new Set(items.map((i) => i.area))], [items]);

  async function toggle(key: string, value: boolean) {
    const before = list;
    // Optimistic: tick immediately, undo if the save fails.
    setList({ items: { ...list.items, [key]: { done: value, at: new Date().toISOString() } } });
    setError("");
    const res = await fetch(`/api/scans/${scanId}/checklist`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key, done: value }),
    });
    if (res.ok) setList(await res.json());
    else {
      setList(before);
      setError("Couldn't save that change. Please try again.");
    }
  }

  async function copy() {
    await navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className={compact ? "space-y-3" : "space-y-6"}>
      <section className="card p-6" aria-labelledby="progress-title">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 id="progress-title" className="text-lg font-medium">
              {done} of {items.length} fixed
            </h2>
            <p className="text-muted">Anyone with this link can tick items off. Re-scan when you&apos;re done to confirm the fixes.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={copy} className="btn-ghost">
              {copied ? "✓ Link copied" : "Copy share link"}
            </button>
            <label className="btn-ghost cursor-pointer">
              <input type="checkbox" checked={hideDone} onChange={(e) => setHideDone(e.target.checked)} className="accent-[#141414]" />
              Hide fixed
            </label>
          </div>
        </div>
        <div
          className="mt-4 h-3 overflow-hidden rounded-full bg-[#eceef1]"
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Fixed so far"
        >
          <div className="h-full rounded-full bg-[#1f7a4d] transition-[width]" style={{ width: `${pct}%` }} />
        </div>
        {error && (
          <p role="alert" className="mt-3 text-sm font-medium text-[#9a1c1c]">
            {error}
          </p>
        )}
      </section>

      {areas.map((area) => {
        const inArea = items.filter((i) => i.area === area && !(hideDone && list.items[i.key]?.done));
        if (!inArea.length) return null;
        const rows = (
          <ul className="divide-y divide-[#eceef1]">
            {inArea.map((item) => {
              const checked = !!list.items[item.key]?.done;
              return (
                <li key={item.key}>
                  <label className="flex cursor-pointer gap-4 px-6 py-4 hover:bg-[#fafafa]">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => toggle(item.key, e.target.checked)}
                      className="mt-1 size-5 flex-none accent-[#1f7a4d]"
                    />
                    <span className="min-w-0">
                      <span className={`font-medium ${checked ? "text-muted line-through" : ""}`}>{compact ? plainTitle(item.ruleId, item.title) : item.title}</span>
                      <span className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
                        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${KIND[item.kind].cls}`}>{KIND[item.kind].label}</span>
                        <span className="capitalize">{item.impact}</span>· {item.where}
                      </span>
                      {!checked && item.action && <span className="mt-1.5 block text-[15px] text-ink/75">{item.action}</span>}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        );
        if (compact) {
          // Folded by area, so the visitor sees a few lines instead of every item at once.
          const fixed = items.filter((i) => i.area === area && list.items[i.key]?.done).length;
          return (
            <details key={area} className="card group overflow-hidden">
              <summary className="flex list-none items-center gap-3 px-6 py-4 font-medium [&::-webkit-details-marker]:hidden">
                <span className="flex-1">{area}</span>
                <span className="text-sm font-normal text-muted">
                  {fixed} of {items.filter((i) => i.area === area).length} fixed
                </span>
                <Chevron className="group-open:rotate-180" />
              </summary>
              <div className="border-t border-[#eceef1]">{rows}</div>
            </details>
          );
        }
        return (
          <section key={area} aria-labelledby={`area-${area}`} className="card overflow-hidden">
            <h2 id={`area-${area}`} className="border-b border-[#eceef1] px-6 py-4 text-lg font-medium">
              {area}
            </h2>
            {rows}
          </section>
        );
      })}
    </div>
  );
}
