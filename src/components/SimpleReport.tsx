"use client";

// The result page, laid out like the reference report: one column, top to bottom.
// 1 Summary card · 2 Scores by category · 3 Your action plan · 4 Speed in detail ·
// 5 One card per category (opens to its problems) · 6 Broken links · 7 How we tested · 8 Get help.
// Content follows the spec comparison: severity is Critical / Warning / Info, and anything the
// scan doesn't check yet is said plainly instead of being scored.
import { useMemo, useState } from "react";
import Link from "next/link";
import type { GroupedIssue } from "@/lib/group";
import { groupIssues, sortGrouped } from "@/lib/group";
import { guidanceFor, plainTitle } from "@/lib/guidance";
import { buildRoadmap, hoursFor, timeLabel } from "@/lib/roadmap";
import { scoreBand } from "@/lib/scoring";
import { placeOf, SECTIONS, subLabel, type SectionId } from "@/lib/sections";
import type { PublicScan, RealSpeedMetric } from "@/lib/types";
import { overallHealth } from "./HealthPanels";
import type { Insights } from "./Insights";
import { sectionsFor } from "./ReportTabs";
import type { View } from "./ReportViews";
import { SavePdfButton } from "./SavePdf";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Spec severity names. Confirmed serious problems are Critical; other confirmed problems and
 *  likely problems are Warnings; things a person has to check are Info. */
type Severity = "Critical" | "Warning" | "Info";
function severityOf(i: GroupedIssue): Severity {
  if (i.source === "needs-review") return "Info";
  if (i.source === "automated" && (i.impact === "critical" || i.impact === "serious")) return "Critical";
  return "Warning";
}
const SEVERITY_STYLE: Record<Severity, string> = {
  Critical: "bg-[#c4161c] text-white",
  Warning: "bg-[#b45309] text-white",
  Info: "border border-[#d9cfb8] bg-white text-muted",
};

/** Ring colour by score band (green good, amber needs work, orange-red poor). */
const RING = { good: "#15803d", fair: "#c2780a", poor: "#c2410c" };

function Ring({ value, label, size = 56, stroke = 5 }: { value: number | null; label?: string; size?: number; stroke?: number }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const tone = value === null ? null : scoreBand(value).tone;
  const color = tone ? RING[tone] : "#15803d";
  return (
    <span className="relative grid flex-none place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} aria-hidden="true" className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#efe9db" strokeWidth={stroke} />
        {value !== null && (
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${(value / 100) * c} ${c}`} />
        )}
      </svg>
      <span className="absolute font-bold tabular-nums" style={{ color, fontSize: size * 0.32 }}>
        {label ?? value}
      </span>
    </span>
  );
}

export function SimpleReport({ scan, insights, openView }: { scan: PublicScan; insights: Insights | null; openView: (v: View | null) => void }) {
  const s = scan.summary!;
  const issues = useMemo(() => sortGrouped(groupIssues(scan.pages.flatMap((p) => p.issues))), [scan.pages]);
  const roadmap = useMemo(() => buildRoadmap(issues, insights?.site?.imports ?? {}, scan.brief), [issues, insights, scan.brief]);
  const problems = [...roadmap.now, ...roadmap.next, ...roadmap.later].map((r) => r.issue);
  const { sections, platform } = sectionsFor(scan);
  const bySection = useMemo(() => {
    const out = {} as Record<SectionId, GroupedIssue[]>;
    for (const sec of SECTIONS) out[sec.id] = [];
    for (const i of issues) out[placeOf(i).section]?.push(i);
    return out;
  }, [issues]);
  const nameOf = (id: SectionId, label: string) => (id === "platform" && platform ? platform.name : id === "links" ? "Broken links" : label);
  const scoreOf = (id: SectionId): number | null => {
    const sec = SECTIONS.find((x) => x.id === id);
    return sec?.score ? (s.scores?.[sec.score] ?? null) : null;
  };

  const health = overallHealth(scan);
  const band = scoreBand(health);
  // Counts use the same list as the category cards (every item to improve), so the numbers agree.
  const critical = issues.filter((i) => severityOf(i) === "Critical").length;
  const speedKnown = scan.publicData?.realSpeed?.status === "ok";
  // "No problems found" only where we really measured: not Performance without real-visitor speed data.
  const clean = sections.filter((sec) => bySection[sec.id].length === 0 && (sec.id !== "performance" || speedKnown));
  const date = new Date(scan.finishedAt ?? scan.createdAt).toLocaleString("en-GB", { day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit" });
  const headline = band.tone === "good" ? "Your website is in good shape" : band.tone === "fair" ? "Good foundations, a few fixes to make" : "Your website needs attention soon";

  const [open, setOpen] = useState<SectionId | null>(null);
  function goTo(id: SectionId) {
    setOpen(id);
    // Wait for the card to open, then bring it into view.
    setTimeout(() => document.getElementById(`cat-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  }

  const brokenRows = bySection.links
    .filter((i) => i.category === "broken-links")
    .flatMap((i) =>
      i.pages.flatMap((p) =>
        p.nodes.map((n) => {
          const m = /HTTP (\d+)\s+(\S+)/.exec(`${n.html} ${n.failureSummary ?? ""}`);
          return { url: m?.[2] ?? n.target, status: m?.[1] ?? "error", foundOn: p.url };
        }),
      ),
    );
  // One row per broken link, with every page it was found on.
  const broken = Object.values(
    brokenRows.reduce<Record<string, { url: string; status: string; foundOn: string[] }>>((acc, r) => {
      (acc[r.url] ??= { url: r.url, status: r.status, foundOn: [] }).foundOn.push(r.foundOn);
      return acc;
    }, {}),
  );

  const speed = scan.publicData?.realSpeed;

  return (
    <div className="mx-auto max-w-[980px] space-y-6 pb-10">
      {/* Actions, like the reference header buttons. */}
      <div className="flex flex-wrap justify-end gap-2.5">
        <Link href="/" className="btn rounded-full border border-[#e6e0d2] bg-white px-5 hover:border-ink">
          Test another site
        </Link>
        <SavePdfButton scanId={scan.id} className="btn-gold rounded-full px-5" />
      </div>

      {/* 1 Summary */}
      <section aria-labelledby="r-result-title" className="ec-rise rounded-[20px] border border-[#f1dfb5] bg-linear-to-b from-[#fffaf0] to-white p-6 sm:p-8">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
          <div className="flex flex-col items-center">
            <Ring value={health} size={124} stroke={10} />
            <p className="mt-2 text-sm font-semibold" style={{ color: RING[band.tone] }}>
              {band.label}
            </p>
            <span className="sr-only">Overall score {health} out of 100</span>
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold tracking-[0.14em] text-muted uppercase">Website health report</p>
            <p className="mt-1 font-mono text-xs text-gold-text">
              {scan.site} · {date}
            </p>
            <h2 id="r-result-title" className="mt-2 text-[clamp(1.6rem,1.2rem+1.2vw,2.1rem)] leading-tight font-extrabold tracking-[-0.03em]">
              {headline}
            </h2>
            <p className="mt-2 text-[15.5px] leading-relaxed text-muted">
              We checked {plural(s.pagesScanned, "page")} on {scan.viewports.join(" and ")} and found {plural(issues.length, "thing")} to improve
              {critical > 0 ? `, ${critical} of them critical` : ""}.
            </p>
            {clean.length > 0 && (
              <ul className="mt-3 space-y-1 text-sm">
                {clean.slice(0, 4).map((sec) => (
                  <li key={sec.id} className="flex items-center gap-2">
                    <span aria-hidden="true" className="font-bold text-[#15803d]">✔</span>
                    {nameOf(sec.id, sec.label)}: no problems found
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>

      {/* 2 Scores by category */}
      <section aria-labelledby="r-areas-title" className="ec-rise [animation-delay:.08s]">
        <h2 id="r-areas-title" className="text-xl font-bold tracking-[-0.02em]">
          Scores by category
        </h2>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {sections.map((sec) => {
            const list = bySection[sec.id];
            const score = scoreOf(sec.id);
            return (
              <li key={sec.id}>
                <button
                  type="button"
                  onClick={() => goTo(sec.id)}
                  className="ec-lift flex w-full items-center gap-4 rounded-[18px] border border-[#ebe6da] bg-white p-4 text-left"
                >
                  <Ring value={score} label={score === null ? (list.length ? String(list.length) : "✓") : undefined} />
                  <span>
                    <span className="block font-semibold">{nameOf(sec.id, sec.label)}</span>
                    <span className="text-xs text-muted">
                      {list.length ? `${list.length} to improve` : "Nothing to fix"}
                      {score === null && list.length ? " · not scored" : ""}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      {/* 3 Action plan */}
      {problems.length > 0 && (
        <section aria-labelledby="r-plan-title" className="rounded-[20px] border border-[#ebe6da] bg-white p-6 sm:p-7">
          <h2 id="r-plan-title" className="text-xl font-bold tracking-[-0.02em]">
            Your action plan
          </h2>
          <p className="mt-1 text-sm text-muted">The changes that will make the biggest difference, in order.</p>
          <ol className="mt-4 space-y-3.5">
            {problems.slice(0, 5).map((i, n) => (
              <li key={i.id} className="flex gap-3">
                <span aria-hidden="true" className="grid size-6 flex-none place-items-center rounded-full bg-gold text-xs font-bold text-ink">
                  {n + 1}
                </span>
                <span>
                  <span className="block font-semibold">{plainTitle(i.ruleId, i.title)}</span>
                  <span className="text-sm text-muted">{guidanceFor(i.ruleId, i.category).consequence}</span>
                </span>
              </li>
            ))}
          </ol>
          {problems.length > 5 && <p className="mt-4 text-sm text-muted">Plus {plural(problems.length - 5, "more problem")} in the categories below.</p>}
        </section>
      )}

      {/* 4 Speed in detail: real-visitor data only (no lab test yet). */}
      <section aria-labelledby="r-speed-title" className="rounded-[20px] border border-[#ebe6da] bg-white p-6 sm:p-7">
        <h2 id="r-speed-title" className="text-xl font-bold tracking-[-0.02em]">
          Speed in detail
        </h2>
        <h3 className="mt-4 font-semibold">What real visitors experience</h3>
        {speed?.status === "ok" && speed.metrics ? (
          <>
            <p className="mt-1 text-sm text-muted">
              Core Web Vitals from Google&apos;s Chrome User Experience Report: real Chrome users on phones over the last 28 days
              {speed.scope === "site" ? ", whole website" : ", this page"}. Google uses these in search rankings.
            </p>
            {speed.passesCoreWebVitals !== undefined && (
              <p className="mt-3">
                Core Web Vitals assessment:{" "}
                <strong className={speed.passesCoreWebVitals ? "text-[#15803d]" : "text-[#c4161c]"}>{speed.passesCoreWebVitals ? "Passed" : "Failed"}</strong>
              </p>
            )}
            <ul className="mt-3 grid gap-3 sm:grid-cols-3">
              {(["lcp", "inp", "cls", "fcp", "ttfb"] as const).map((k) => {
                const m = speed.metrics?.[k];
                return m ? <SpeedBox key={k} k={k} m={m} /> : null;
              })}
            </ul>
          </>
        ) : (
          <p className="mt-1 text-sm text-muted">
            {speed?.status === "no-data"
              ? "Google doesn't have enough real-visitor data for this site yet (common for smaller sites)."
              : "Real-visitor speed data wasn't available for this scan."}
          </p>
        )}
        <p className="mt-4 text-xs text-muted">A lab speed test (simulated visit) isn&apos;t part of this scan yet.</p>
      </section>

      {/* 5 One card per category */}
      {sections.map((sec) => {
        const list = bySection[sec.id];
        const score = scoreOf(sec.id);
        const isOpen = open === sec.id;
        const passed = sec.subs.filter((sub) => !list.some((i) => placeOf(i).sub === sub));
        return (
          <section key={sec.id} id={`cat-${sec.id}`} aria-labelledby={`cat-${sec.id}-title`} className="scroll-mt-6 rounded-[20px] border border-[#ebe6da] bg-white">
            <div className="flex items-center gap-4 p-6 sm:p-7">
              <Ring value={score} label={score === null ? (list.length ? String(list.length) : "✓") : undefined} size={52} />
              <div className="min-w-0 flex-1">
                <h2 id={`cat-${sec.id}-title`} className="text-xl font-bold tracking-[-0.02em]">
                  {nameOf(sec.id, sec.label)}
                </h2>
                <p className="text-[15px] text-muted">{sec.intro}</p>
              </div>
              <span className="hidden rounded-full border border-[#e6e0d2] px-3 py-1 text-xs sm:inline">{list.length ? `${list.length} to improve` : "All clear"}</span>
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={`cat-${sec.id}-body`}
                onClick={() => setOpen(isOpen ? null : sec.id)}
                className="grid size-10 flex-none place-items-center rounded-full border border-[#e6e0d2] hover:border-ink"
              >
                <span className="sr-only">{isOpen ? "Hide" : "Show"} {nameOf(sec.id, sec.label)} details</span>
                <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className={isOpen ? "rotate-180" : ""}>
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>
            </div>
            {isOpen && (
              <div id={`cat-${sec.id}-body`} className="space-y-3 border-t border-[#f0ece2] p-6 sm:p-7">
                {list.map((i) => (
                  <IssueRow key={i.id} issue={i} fix={scan.fixes?.[i.ruleId]?.action} />
                ))}
                {passed.length > 0 && (
                  <details className="text-sm">
                    <summary className="cursor-pointer font-medium text-[#15803d]">✔ {plural(passed.length, "check")} passed</summary>
                    <ul className="mt-2 ml-5 list-disc text-muted">
                      {passed.map((sub) => (
                        <li key={sub}>{subLabel(sub)}</li>
                      ))}
                    </ul>
                  </details>
                )}
                {sec.notYet && <p className="text-xs text-muted">Not checked yet: {sec.notYet}</p>}
              </div>
            )}
          </section>
        );
      })}

      {/* 6 Broken links */}
      {broken.length > 0 && (
        <section aria-labelledby="r-links-title" className="rounded-[20px] border border-[#ebe6da] bg-white p-6 sm:p-7">
          <h2 id="r-links-title" className="text-xl font-bold tracking-[-0.02em]">
            Broken links found
          </h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-[11px] tracking-[0.08em] text-muted uppercase">
                <tr className="border-b border-[#f0ece2]">
                  <th className="py-2 pr-4 font-semibold">Broken link</th>
                  <th className="py-2 pr-4 font-semibold">Error</th>
                  <th className="py-2 font-semibold">Found on</th>
                </tr>
              </thead>
              <tbody>
                {broken.slice(0, 50).map((b) => (
                  <tr key={b.url} className="border-b border-[#f6f2e8] align-top">
                    <td className="py-2.5 pr-4 break-all">{b.url}</td>
                    <td className="py-2.5 pr-4 font-mono">{b.status}</td>
                    <td className="py-2.5 break-all text-muted">{[...new Set(b.foundOn)].join(", ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* 7 How we tested (true for this scanner, see the spec comparison). */}
      <section aria-labelledby="r-how-title" className="rounded-[20px] border border-[#f1dfb5] bg-[#fffaf0] p-6 sm:p-7">
        <h2 id="r-how-title" className="text-xl font-bold tracking-[-0.02em]">
          How we tested
        </h2>
        <ul className="mt-3 ml-5 list-disc space-y-1.5 text-sm text-muted">
          <li>
            <strong className="text-ink">Accessibility</strong> uses axe-core, the engine inside Google Lighthouse, against WCAG 2.2 AA, plus our own checks, in a real browser on {scan.viewports.join(" and ")}.
          </li>
          <li>
            <strong className="text-ink">SEO</strong> follows Google Lighthouse&apos;s SEO checks and weights.
          </li>
          <li>
            <strong className="text-ink">Real-visitor speed</strong> comes from Google&apos;s Chrome User Experience Report, the data in PageSpeed Insights and Search Console.
          </li>
          <li>
            <strong className="text-ink">Security</strong> reads the certificate, HTTPS and security headers. Passive checks only: nothing is attacked.
          </li>
          <li>
            <strong className="text-ink">Broken links</strong>: we checked {plural(s.pagesScanned, "page")} and every link on them.
          </li>
          <li>Categories without a score show how many problems were found instead.</li>
        </ul>
      </section>

      {/* 8 Get help (light, no black). */}
      {problems.length > 0 && (
        <section aria-labelledby="r-help-title" className="ec-cta rounded-[24px] border border-[#f1dfb5] px-6 py-12 text-center">
          <h2 id="r-help-title" className="text-[clamp(1.6rem,1.2rem+1.2vw,2.2rem)] font-extrabold tracking-[-0.03em]">
            Want these issues <span className="ec-gold">fixed for you</span>?
          </h2>
          <p className="mx-auto mt-3 max-w-[520px] text-muted">
            Our team can fix these in {timeLabel(hoursFor(problems))}. Tell us about your site and we&apos;ll send a clear plan.
          </p>
          <button type="button" onClick={() => openView("repair")} className="btn-gold mt-6 rounded-full px-6">
            Get a fix plan
          </button>
        </section>
      )}
    </div>
  );
}

const SPEED_LABEL = { lcp: "Largest Contentful Paint", inp: "Interaction to Next Paint", cls: "Cumulative Layout Shift", fcp: "First Contentful Paint", ttfb: "Time to First Byte" };
const RATING = { good: ["Good", "text-[#15803d]"], "needs-improvement": ["Needs improvement", "text-[#b45309]"], poor: ["Poor", "text-[#c4161c]"] } as const;

function SpeedBox({ k, m }: { k: keyof typeof SPEED_LABEL; m: RealSpeedMetric }) {
  const value = k === "cls" ? m.p75.toFixed(2) : m.p75 >= 1000 ? `${(m.p75 / 1000).toFixed(1)} s` : `${Math.round(m.p75)} ms`;
  const [label, color] = RATING[m.rating];
  return (
    <li className="rounded-xl border border-[#f1e6cc] bg-[#fffdf7] p-3">
      <p className="text-xs text-muted">{SPEED_LABEL[k]}</p>
      <p className="mt-1 font-mono text-lg">{value}</p>
      <p className={`text-xs font-medium ${color}`}>{label}</p>
    </li>
  );
}

/** One problem: title and severity; opens to why it matters, how to fix (team only), detail and pages. */
function IssueRow({ issue, fix }: { issue: GroupedIssue; fix?: string }) {
  const sev = severityOf(issue);
  return (
    <details className="group rounded-[14px] border border-[#ebe6da] bg-white">
      <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3.5 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1 font-semibold">{plainTitle(issue.ruleId, issue.title)}</span>
        <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${SEVERITY_STYLE[sev]}`}>{sev}</span>
        <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="text-muted group-open:rotate-180">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </summary>
      <div className="space-y-3 border-t border-[#f3efe4] px-4 py-4 text-sm">
        <p>
          <strong>Why it matters.</strong> <span className="text-muted">{guidanceFor(issue.ruleId, issue.category).consequence}</span>
        </p>
        <p>
          <strong>How to fix.</strong> <span className="text-muted">{fix ?? "Our team can fix this for you: ask for a fix plan below."}</span>
        </p>
        <p>
          <strong>Technical detail:</strong> <span className="text-muted">{issue.description}</span>
          {issue.wcag.length > 0 && <span className="text-muted"> (WCAG {issue.wcag.join(", ")})</span>}
        </p>
        <p className="text-muted">
          Found on {plural(issue.pages.length, "page")}: {issue.pages.slice(0, 3).map((p) => p.url).join(", ")}
          {issue.pages.length > 3 ? "…" : ""}
        </p>
      </div>
    </details>
  );
}
