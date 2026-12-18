"use client";

// Report shown beside the scan form. Starts with a short summary; every other
// feature opens inside this same panel, one at a time, with a way back.
import { useMemo, useRef, useState } from "react";
import type { PublicScan } from "@/lib/types";
import { countBy, groupIssues } from "@/lib/group";
import { buildRoadmap } from "@/lib/roadmap";
import { DOMAIN_LABELS } from "@/lib/rules";
import { actionLabel, blocksAction, briefLabel, GOALS } from "@/lib/brief";
import { scoreBand } from "@/lib/scoring";
import { isTrackedSection } from "@/lib/interest";
import { FixList } from "./FixList";
import { overallHealth } from "./HealthPanels";
import { useInsights } from "./Insights";
import { LeadGate } from "./LeadGate";
import { ageOf, techOf } from "./SiteInfo";
import { AREA_VIEWS, RepairView, ReportView, VIEWS, type View } from "./ReportViews";
import { startScan } from "./ScanForm";
import { SavePdfButton, useSavePdf } from "./SavePdf";
import { ReportCharts } from "./ReportCharts";
import { ToolIcon, TOOL_VIEWS, VIEW_META } from "./MainReport";
import { SimpleReport } from "./SimpleReport";
import { ScoreRing } from "./ScoreRing";

// Light to full colour, so the strong end marks the score.
const BAR = {
  good: "bg-linear-to-r from-[#7fd3a4] to-[#1f7a4d]",
  fair: "bg-linear-to-r from-[#fbdc8a] to-gold",
  poor: "bg-linear-to-r from-[#f6a57f] to-[#c2410c]",
};
const plural = (n: number, word: string, many = `${word}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? word : many}`;

export function QuickReport({
  scan,
  view: rawView,
  onView,
  onScan,
  onUnlock,
}: {
  scan: PublicScan;
  view: string | null;
  onView: (v: View | null) => void;
  onScan: (id: string) => void;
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

  // Full results: the main report in numbered sections. Below is the short preview for locked reports.
  // Simple one-column report, laid out like the reference (see SimpleReport).
  if (!locked) return <SimpleReport scan={scan} insights={insights} openView={openView} />;

  const s = scan.summary!;
  const health = overallHealth(scan);
  const all = [...roadmap.now, ...roadmap.next, ...roadmap.later].map((r) => r.issue);
  const goal = scan.brief && GOALS[scan.brief.goal];
  const goalCount = locked ? (locked.goalCount ?? 0) : goal ? all.filter(goal.matches).length : 0;
  const urgent = locked ? (locked.urgent ?? 0) : goal ? all.filter((i) => i.releaseGroup === "blocker" && !goal.matches(i)).length : 0;
  // Their goal's area first, the rest in the usual order.
  const areas = goal ? [goal.area, ...AREA_VIEWS.filter((d) => d !== goal.area)] : AREA_VIEWS;
  const action = actionLabel(scan.brief);
  const actionCount = locked ? (locked.actionCount ?? 0) : all.filter((i) => blocksAction(i, scan.brief)).length;
  const total = locked?.total ?? all.length;
  // Counted from the same list as "We found N problems", so the graphs add up to it.
  const urgency = locked?.urgency ?? countBy(all, (i) => i.releaseGroup);
  const areaCounts = locked?.areas ?? countBy(all, (i) => i.domain ?? "accessibility");
  // Up to this scan: an older report shouldn't show later scores.
  const past = (insights?.history ?? []).filter((h) => h.createdAt <= scan.createdAt);
  const concerns = s.byDomain?.journey ?? 0;
  const tech = techOf(scan.publicData);
  const outdated = tech.filter((t) => t.status === "update" || t.status === "unsupported").length;
  const cwv = scan.publicData?.realSpeed?.passesCoreWebVitals;

  return (
    <div className="card @container p-5 sm:p-7">
      <div className="grid items-center gap-6 @4xl:grid-cols-2 @4xl:gap-10">
        <div className="flex min-w-0 flex-col items-start gap-4 @md:flex-row @md:items-center @md:gap-6 @xl:gap-8">
          <ScoreRing score={health} size={148} caption={false} gradient />
          <div className="min-w-0">
            <p className="text-muted wrap-anywhere">
              {scan.site} · {plural(s.pagesScanned, "page")}
            </p>
            <h2 className="mt-1 text-[clamp(1.6rem,1.2rem+1.4vw,2.6rem)] leading-[1.1] font-medium tracking-[-0.03em]">Website health: {scoreBand(health).label.toLowerCase()}</h2>
          </div>
        </div>
        <ReportCharts urgency={{ blocker: 0, "fix-soon": 0, "can-wait": 0, ...urgency }} areas={areaCounts} history={past} />
      </div>

      {/* Home page version: one offer. Staff don't need it. */}
      {!scan.brief && !scan.fixes && total > 0 && (
        <section aria-labelledby="plan-title" className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-gold/50 bg-gold-wash p-5 @xl:p-6">
          <div>
            <h3 id="plan-title" className="text-[clamp(1.3rem,1.1rem+0.7vw,1.75rem)] leading-snug tracking-[-0.02em] font-medium">
              We found {plural(total, "problem")} on your website
            </h3>
            <p className="mt-0.5 text-[17px]">{total > 3 ? "Want us to fix the top 3 for you?" : "Want us to fix this for you?"}</p>
          </div>
          <button type="button" onClick={() => openView("repair")} className="btn-gold h-12 px-6 text-[17px]">
            Get my fix plan <span aria-hidden="true">→</span>
          </button>
        </section>
      )}

      {(goal || action) && (
        <div className="mt-5 rounded-xl bg-gold-wash p-4">
          {goal && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm">Your goal</p>
                <p className="text-lg leading-snug font-medium">{briefLabel("goal", scan.brief!.goal)}</p>
                <p className="text-sm">{goalCount ? `${plural(goalCount, "problem")} may be holding this back.` : "We found no confirmed problems for this goal."}</p>
                {urgent > 0 && <p className="text-sm font-medium text-[#9a1c1c]">Also: {plural(urgent, "urgent problem")} in other areas.</p>}
              </div>
              <button type="button" onClick={() => openView(goal.view)} className="btn-dark h-10 px-4 text-sm">
                See details <span aria-hidden="true">→</span>
              </button>
            </div>
          )}
          {action && (
            <p className={`text-sm ${goal ? "mt-3 border-t border-ink/10 pt-3" : ""}`}>
              {actionCount ? (
                <>
                  <strong className="font-medium">{plural(actionCount, "problem")}</strong> can stop visitors from {action}.
                </>
              ) : (
                <>We found nothing that stops visitors from {action}.</>
              )}
            </p>
          )}
        </div>
      )}

      {/* Site facts at a glance; the box opens the full list with versions. */}
      <button
        type="button"
        onClick={() => openView("site")}
        className="group mt-5 flex w-full items-center gap-3 rounded-xl border border-[#dfe2e6] bg-[#fafafb] p-4 text-left transition-colors hover:border-ink"
      >
        <span className="min-w-0 flex-1">
          <span className="block font-medium">About this site</span>
          <span className="block text-sm text-muted">
            {[ageOf(scan.publicData) && `Domain ${ageOf(scan.publicData)} old`, scan.publicData?.sitemap?.found && plural(scan.publicData.sitemap.pages ?? 0, "page") + " in total"]
              .filter(Boolean)
              .join(" · ") || "Domain, pages and technology"}
          </span>
          {tech.length > 0 && (
            <span className="block text-sm break-words">
              {tech.slice(0, 4).map((t) => `${t.name}${t.version ? ` ${t.version}` : ""}`).join(" · ")}
              {tech.length > 4 && ` · +${tech.length - 4} more`}
            </span>
          )}
          {outdated > 0 && <span className="block text-sm font-medium text-[#9a3412]">↑ {plural(outdated, "technology", "technologies")} can be updated</span>}
        </span>
        <span className="inline-flex flex-none items-center gap-1.5 rounded-lg bg-[#eef0f3] px-3 py-1.5 text-sm font-medium transition-colors group-hover:bg-ink group-hover:text-white">
          View <span aria-hidden="true">→</span>
        </span>
      </button>

      {/* Each row opens that area; the box and the "View" button make that obvious. */}
      {/* Wide screens: scores on the left, what to fix on the right. */}
      <div className="grid gap-x-10 @4xl:grid-cols-2">
      <div className="min-w-0">
      <h3 className="mt-6 text-lg font-medium">Results by area</h3>
      <p className="text-sm text-muted">Click an area to open its report.</p>
      <ul className="mt-3 space-y-2">
        {areas.map((d) => {
          const score = s.scores?.[d];
          // Older scans have no SEO score: leave that row out.
          if (d !== "journey" && score === undefined) return null;
          return (
            <li key={d}>
              <button
                type="button"
                onClick={() => openView(d)}
                className="group grid w-full grid-cols-[6.25rem_1fr_auto_auto] items-center gap-2 rounded-xl @xs:grid-cols-[7.5rem_1fr_auto_auto] @xs:gap-3 border border-[#dfe2e6] bg-white py-2 pr-2 pl-4 text-left text-sm transition-colors hover:border-ink hover:bg-[#fafafb] @xl:grid-cols-[8.5rem_1fr_auto_auto]"
              >
                <span className="font-medium">
                  {DOMAIN_LABELS[d]}
                  {d === goal?.area && <span className="block text-xs font-normal text-gold-text">Your goal</span>}
                </span>
                {d === "journey" ? (
                  <span className="col-span-2 text-right text-muted">{concerns ? plural(concerns, "concern") : "No concerns"}</span>
                ) : (
                  <>
                    <span aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-[#eef0f3]">
                      <span className={`block h-full rounded-full ${BAR[scoreBand(score!).tone]}`} style={{ width: `${score}%` }} />
                    </span>
                    <span className="w-8 text-right font-medium tabular-nums">
                      {score}
                      <span className="sr-only"> out of 100</span>
                    </span>
                  </>
                )}
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#eef0f3] px-3 py-1.5 font-medium transition-colors group-hover:bg-ink group-hover:text-white">
                  View <span aria-hidden="true">→</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      </div>
      <div className="min-w-0">
      <h3 className="mt-7 text-lg font-medium @4xl:mt-6">{total ? "Fix these first" : "No urgent fixes found"}</h3>
      {all.length > 0 && <p className="text-sm text-muted">Click a problem to see why it matters and where it is.</p>}
      {all.length > 0 && (
        <div className="mt-3">
          <FixList issues={all.slice(0, 3)} scanId={scan.id} />
        </div>
      )}
      {locked && total > 0 && (
        <ol className="mt-3 divide-y divide-[#eceef1] rounded-xl border border-[#e4e6ea]">
          {locked.top.map((t, i) => (
            <li key={t.title} className="flex gap-3 p-4">
              <span aria-hidden="true" className="grid size-6 flex-none place-items-center rounded-full bg-ink text-xs font-medium text-white">
                {i + 1}
              </span>
              <span className="min-w-0">
                <span className="block font-medium break-words">{t.title}</span>
                <span className="block text-sm text-muted">{t.why}</span>
              </span>
            </li>
          ))}
        </ol>
      )}
      {locked && (
        <div className="mt-4 rounded-xl bg-gold-wash p-4">
          <p className="font-medium">Want the full report? It&apos;s free.</p>
          <p className="text-sm">{scan.brief ? "Enter your details" : "Answer 3 quick questions"} to see every problem, where it is, and the PDF.</p>
        </div>
      )}
      <div className="mt-5 flex flex-wrap gap-2">
        {locked && (
          <button type="button" onClick={() => openView("fixes")} className="btn-gold">
            Open my full report <span aria-hidden="true">→</span>
          </button>
        )}
        {all.length > 0 && (
          <button type="button" onClick={() => openView("fixes")} className="btn-gold">
            {all.length > 3 ? `See all ${all.length} problems` : "See the problems"} <span aria-hidden="true">→</span>
          </button>
        )}
        <button type="button" onClick={() => openView("repair")} className="btn-ghost">
          Get these fixed
        </button>
        {locked ? (
          <button type="button" onClick={() => openView("pdf")} className="btn-ghost">
            Save as PDF
          </button>
        ) : (
          <SavePdfButton scanId={scan.id} />
        )}
      </div>

      </div>
      </div>


      <h3 className="mt-7 text-lg font-medium">More tools</h3>
      <ul className="mt-3 grid grid-cols-2 gap-2 @xl:grid-cols-4">
        <Tile title="Speed" note={cwv === true ? "Passes Google's test" : cwv === false ? "Fails Google's test" : "How fast it loads"} onClick={() => openView("speed")} />
        <Tile title="Competitors" note={insights?.competitors.length ? `${insights.competitors.length} added` : "Compare scores"} onClick={() => openView("compare")} />
        <Tile title="Pages" note="What we read" onClick={() => openView("pages")} />
        <Tile title="Your analytics" note="Add real visits" onClick={() => openView("data")} />
        <Tile title="Checklist" note="Tick off fixes" onClick={() => openView("checklist")} />
        <Tile title="Email report" note="Send it to me" onClick={() => openView("email")} />
        {locked ? <Tile title="Save as PDF" note="To share or print" onClick={() => openView("pdf")} /> : <PdfTile scanId={scan.id} />}
        <RescanTile scan={scan} onScan={onScan} />
      </ul>

      <p className="mt-5 text-xs text-muted">
        Automated checks can&apos;t find everything. Some items still need a person to check.{" "}
        <a href={`/scans/${scan.id}`} target="_blank" rel="noopener" className="text-gold-text underline">
          Detailed report for developers<span className="sr-only"> (opens in a new tab)</span>
        </a>
      </p>
    </div>
  );
}

function Tile({ title, note, onClick, disabled, alert }: { title: string; note: string; onClick: () => void; disabled?: boolean; alert?: boolean }) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        className="h-full w-full rounded-xl border border-[#e4e6ea] bg-white p-3.5 text-left transition-colors hover:border-ink/40 hover:bg-[#fafafb]"
      >
        <span className="flex items-center justify-between gap-2 text-sm font-medium">
          {title} <span aria-hidden="true">→</span>
        </span>
        <span role={alert ? "alert" : undefined} className={`block text-xs ${alert ? "text-[#9a1c1c]" : "text-muted"}`}>
          {note}
        </span>
      </button>
    </li>
  );
}

function PdfTile({ scanId }: { scanId: string }) {
  const { save, busy, error, saved } = useSavePdf(scanId);
  return <Tile title="Save as PDF" note={error || (busy ? "Making your PDF…" : saved ? "✓ Saved to downloads" : "To share or print")} alert={Boolean(error)} onClick={save} disabled={busy} />;
}

function RescanTile({ scan, onScan }: { scan: PublicScan; onScan: (id: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function rescan() {
    setBusy(true);
    setError("");
    try {
      onScan(await startScan({ url: scan.url, mode: scan.mode, maxPages: scan.maxPages, viewports: scan.viewports, brief: scan.brief }));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }
  return <Tile title="Scan again" note={error || (busy ? "Starting…" : "See what changed")} alert={Boolean(error)} onClick={rescan} disabled={busy} />;
}
