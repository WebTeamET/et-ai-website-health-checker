"use client";

// Report shown beside the scan form. Starts with a short summary; every other
// feature opens inside this same panel, one at a time, with a way back.
import { useMemo, useRef } from "react";
import type { PublicScan } from "@/lib/types";
import { groupIssues } from "@/lib/group";
import { buildRoadmap } from "@/lib/roadmap";
import { isTrackedSection } from "@/lib/interest";
import { useInsights } from "./Insights";
import { LeadGate } from "./LeadGate";
import { RepairView, ReportView, VIEWS, type View } from "./ReportViews";
import { ToolIcon, TOOL_VIEWS, VIEW_META } from "./MainReport";
import { SimpleReport } from "./SimpleReport";


export function QuickReport({
  scan,
  view: rawView,
  onView,
  onUnlock,
}: {
  scan: PublicScan;
  view: string | null;
  onView: (v: View | null) => void;
  /** Fetches the full report after the visitor answers the questions. */
  onUnlock: () => Promise<void>;
}) {
  const locked = scan.locked;
  // Each section counts once per visit.
  const noted = useRef(new Set<string>());
  const { data: insights, reload } = useInsights(scan.locked ? null : scan.id);
  const issues = useMemo(() => groupIssues(scan.pages.flatMap((p) => p.issues)), [scan]);
  // Same ranking as the detailed report, so both name the same first fix.
  const roadmap = useMemo(() => buildRoadmap(issues, insights?.site?.imports ?? {}, scan.brief), [issues, insights, scan.brief]);
  function openView(next: View | null) {
    onView(next);
    if (!next || locked || scan.fixes || noted.current.has(next) || !isTrackedSection(next)) return;
    noted.current.add(next);
    // Only a note for the team: the visitor never waits for it or sees an error.
    fetch(`/api/scans/${scan.id}/viewed`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ section: next }), keepalive: true }).catch(() => undefined);
  }
  // The view comes from the URL, so ignore anything we don't know.
  const view = VIEWS.find((v) => v === rawView) ?? null;

  if (view) {
    const meta = VIEW_META[view];
    return (
      <div className="@container space-y-6">
        <button
          type="button"
          onClick={() => openView(null)}
          className="inline-flex items-center gap-2 rounded-full border border-ink/10 bg-white px-4 py-2 text-sm font-medium transition-colors hover:border-ink/30"
        >
          <span aria-hidden="true">←</span> Back to report
        </button>

        {/* Same header for every inner screen: icon, where it belongs, name, one line. */}
        <header className="card flex items-center gap-5 p-6 @xl:p-7">
          <ToolIcon name={meta.icon} className="size-14" />
          <div className="min-w-0">
            <p className="mono-label text-gold-text">
              {meta.group} · {scan.site}
            </p>
            <h2 className="mt-1 text-[clamp(1.6rem,1.2rem+1.2vw,2.3rem)] leading-tight font-medium tracking-[-0.03em]">{meta.title}</h2>
            <p className="mt-1 text-muted">{meta.note}</p>
          </div>
        </header>

        <div className="space-y-5">
          {locked && view === "repair" ? (
            <RepairView scan={scan} />
          ) : locked ? (
            // Once unlocked, the section they clicked opens right here.
            <LeadGate scanId={scan.id} onOpen={onUnlock} brief={scan.brief} nameKnown={locked.nameKnown} />
          ) : (
            <ReportView view={view} scan={scan} issues={issues} roadmap={roadmap} insights={insights} reload={reload} />
          )}
        </div>

        {/* Move between tools without going back first. */}
        {!locked && (
          <nav aria-label="Other tools" className="border-t border-line pt-5">
            <p className="mono-label mb-3">Other tools</p>
            <ul className="flex flex-wrap gap-2">
              {TOOL_VIEWS.filter((v) => v !== view).map((v) => (
                <li key={v}>
                  <button
                    type="button"
                    onClick={() => openView(v)}
                    className="inline-flex items-center gap-2 rounded-full border border-ink/10 bg-white py-1.5 pr-4 pl-1.5 text-sm transition-colors hover:border-ink/30"
                  >
                    <ToolIcon name={VIEW_META[v].icon} className="size-7" />
                    {VIEW_META[v].title}
                  </button>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </div>
    );
  }

  // One design before and after the details form. The key remounts it on unlock so new sections animate in.
  return <SimpleReport key={locked ? "locked" : "open"} scan={scan} insights={insights} openView={openView} onUnlock={onUnlock} />;
}
