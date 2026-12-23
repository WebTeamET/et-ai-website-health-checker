"use client";

// Main report on the home page (beside the scan form), styled like the encircle-ai.vercel.app service page:
//   hero panel (Your result) · Results by category · About this site · More tools · Get help
// The section ids are used by the "On this page" list under the form (ReportNav).
import { createContext, useContext, useMemo, useState } from "react";
import type { PublicScan } from "@/lib/types";
import {
  countBy,
  groupIssues,
  sortGrouped,
} from "@/lib/group";
import { buildRoadmap, hoursFor, timeLabel } from "@/lib/roadmap";
import { scoreBand } from "@/lib/scoring";
import type { SectionId } from "@/lib/sections";
import { overallHealth } from "./HealthPanels";
import type { Insights } from "./Insights";
import { ICONS } from "./icons";
import { ReportTabs, sectionIconOf, useSectionCounts } from "./ReportTabs";
import { HeroGrid, OrbitButton, useCountUp, useReveal } from "./ResultLook";
import type { GroupedIssue } from "@/lib/group";
import Link from "next/link";
import { SavePdfButton, useSavePdf } from "./SavePdf";
import { ageOf, techOf } from "./SiteInfo";
import { startScan } from "./ScanForm";
import type { View } from "./ReportViews";
import { visitorMessage } from "@/lib/messages";

// Shorter notes for the tiles (the screens' headers say more).
const TILE_NOTE: Partial<Record<View, string>> = {
  speed: "How fast it loads",
  compare: "Compare your scores",
  pages: "What we checked",
  data: "Add real visits",
  checklist: "Tick off fixes",
  email: "Send it to me",
};

// Page order, as listed in "On this page". "Get help" is only there when there's something to fix
// (ReportNav lists only the sections on the page).
export const REPORT_ANCHORS: readonly { id: string; label: string; sub?: boolean }[] = [
  { id: "r-result", label: "Your result" },
  { id: "r-areas", label: "Results by category" },
  { id: "r-site", label: "About this site" },
  { id: "r-tools", label: "More tools" },
  { id: "r-help", label: "Get help" },
];

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
// Headline in two parts: the second part gets the drawn gold highlight.
const HEADLINE = {
  good: ["Your website is in", "good shape."],
  fair: ["Your website is in good shape, with", "room to grow."],
  poor: ["Your website", "needs attention soon."],
} as const;

/** True when the page shows the "Problems found" card beside the form (main workspace,
 *  wide screens), so the report leaves it out there. The guided version keeps it inline. */
export const ProblemsInSidebar = createContext(false);

/** Problems, warnings and manual checks for a scan, as "Your result" counts them. */
function useProblems(scan: PublicScan, insights: Insights | null) {
  const issues = useMemo(
    () => sortGrouped(groupIssues(scan.pages.flatMap((p) => p.issues))),
    [scan.pages],
  );
  const roadmap = useMemo(
    () => buildRoadmap(issues, insights?.site?.imports ?? {}, scan.brief),
    [issues, insights, scan.brief],
  );
  // "Problems" = what the roadmap counts (errors and journey concerns); warnings and checks are counted apart.
  const problems = [...roadmap.now, ...roadmap.next, ...roadmap.later].map((r) => r.issue);
  const ids = new Set(problems.map((i) => i.id));
  const warnings = issues.filter((i) => !ids.has(i.id) && i.source === "warning").length;
  const checks = issues.filter((i) => !ids.has(i.id) && i.source === "needs-review").length;
  const urgency = { blocker: 0, "fix-soon": 0, "can-wait": 0, ...countBy(problems, (i) => i.releaseGroup) };
  return { issues, problems, warnings, checks, urgency };
}

export function MainReport({
  scan,
  insights,
  openView,
  onScan,
}: {
  scan: PublicScan;
  insights: Insights | null;
  openView: (v: View) => void;
  onScan: (id: string) => void;
}) {
  const { issues, problems, urgency } = useProblems(scan, insights);
  const inSidebar = useContext(ProblemsInSidebar);
  // Sections fade up as they scroll into view, like the reference site.
  const revealRef = useReveal<HTMLDivElement>();
  const categoryCount = useSectionCounts(scan, issues).sections.length;
  // "Check by hand" items aren't timed.
  const fixable = issues.filter((i) => i.source !== "needs-review");
  const kinds = {
    automated: 0,
    warning: 0,
    "needs-review": 0,
    observed: 0,
    ai: 0,
    ...countBy(issues, (i) => i.source),
  };
  const s = scan.summary!;
  const health = overallHealth(scan);
  const band = scoreBand(health);
  // Which category tab 02 opens with: set by the orbit chips around the score.
  const [open, setOpen] = useState<{ section: SectionId; sub: string; n: number }>();
  function pickCategory(id: SectionId) {
    setOpen({ section: id, sub: "", n: Date.now() });
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById("r-areas")?.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" });
    // The tabs remount on the picked category; put keyboard focus on its tab.
    requestAnimationFrame(() => document.getElementById(`tab-${id}`)?.focus({ preventScroll: true }));
  }


  return (
    <div ref={revealRef} className="@container space-y-24">
      {/* ---------- 01 Your result: hero panel (reference service-page banner) ---------- */}
      <section
        id="r-result"
        aria-labelledby="r-result-title"
        className="ec-hero-bg relative isolate scroll-mt-6 overflow-hidden rounded-[32px] border border-[#ebe6da] px-6 pt-8 pb-28 @xl:px-10 @xl:pt-11"
      >
        <HeroGrid />
        <div aria-hidden="true" className="ec-hero-dots pointer-events-none absolute inset-0 print:hidden" />
        <div className="relative grid items-center gap-8 @4xl:grid-cols-[minmax(0,1fr)_minmax(0,500px)] @4xl:gap-14">
          <div className="min-w-0">
            <nav aria-label="Breadcrumb" className="r-label ec-rise">
              <ol className="mb-5 flex flex-wrap text-[13px] text-[#6b6778]">
                <li>
                  <Link href="/" className="text-muted hover:text-ink hover:underline">
                    Website Health Check
                  </Link>
                </li>
                <li aria-current="page" className="font-semibold text-ink">
                  <span aria-hidden="true" className="mx-2 font-normal text-[#c9c4b8]">/</span>
                  {scan.site}
                </li>
              </ol>
            </nav>
            <span className="ec-badge ec-rise">Your result · {plural(s.pagesScanned, "page")} checked</span>
            <h2
              id="r-result-title"
              className="ec-rise mt-5 max-w-[640px] text-[clamp(2.2rem,1.5rem+2.2vw,3.25rem)] leading-[1.03] font-extrabold tracking-[-0.045em] text-balance [animation-delay:.12s]"
            >
              {HEADLINE[band.tone][0]} <span className="ec-hl">{HEADLINE[band.tone][1]}</span>
            </h2>
            <p className="ec-rise mt-5 max-w-[560px] text-[17px] leading-[1.6] text-muted [animation-delay:.24s]">
              We checked {plural(s.pagesScanned, "page")} on {scan.viewports.join(" and ")}.
              {urgency.blocker > 0
                ? ` ${plural(urgency.blocker, "problem needs", "problems need")} fixing now.`
                : " Nothing has to be fixed today."}
              {urgency["fix-soon"] > 0 && ` ${plural(urgency["fix-soon"], "problem is", "problems are")} worth fixing this month.`}
            </p>
            <div className="ec-rise mt-7 flex flex-wrap items-center gap-4 [animation-delay:.36s]">
              <OrbitButton href="#r-areas">
                See results by category <span aria-hidden="true">↓</span>
              </OrbitButton>
              <SavePdfButton scanId={scan.id} className="ec-btn ec-btn-outline" />
            </div>
            {/* Every finding by type, as numbered chips: errors are confirmed; the rest are never scored. */}
            <ul className="ec-rise mt-7 flex flex-wrap items-center gap-y-2.5 text-[14.5px] font-semibold [animation-delay:.48s]">
              {[
                { n: kinds.automated, label: "Errors", one: "Error", cls: "bg-[#fdecec] text-[#9a1c1c]" },
                { n: kinds.warning, label: "Warnings", one: "Warning", cls: "bg-[#fff1e6] text-[#9a3412]" },
                { n: kinds["needs-review"], label: "Checks by hand", one: "Check by hand", cls: "bg-[#fff4dc] text-gold-text" },
                { n: kinds.observed, label: "Journey concerns", one: "Journey concern", cls: "bg-[#e8f0fe] text-[#1b4fa0]" },
              ]
                .filter((c) => c.n)
                .map((c, i) => (
                  <li key={c.label} className="flex items-center">
                    {i > 0 && <span aria-hidden="true" className="h-px w-3 bg-[#e0d3b0]" />}
                    <span className="ec-chip flex items-center gap-2.5 rounded-full border border-[#f0e4c6] bg-white py-1.5 pr-4 pl-1.5">
                      <span className={`grid size-[26px] place-items-center rounded-full font-mono text-xs ${c.cls}`}>{c.n}</span>
                      {c.n === 1 ? c.one : c.label}
                    </span>
                  </li>
                ))}
            </ul>
          </div>

          {/* Score card, styled like the reference's "Code audit" card. */}
          <div className="ec-rise ec-card-hover mx-auto w-full max-w-[500px] overflow-hidden rounded-3xl border border-[#ebe6da] bg-white shadow-[0_30px_60px_-30px_rgb(80_55_10/0.35)] [animation-delay:.24s]">
            <div className="flex items-center gap-3.5 border-b border-[#f0ece2] px-5 py-4">
              <span aria-hidden="true" className="grid size-10 flex-none place-items-center rounded-xl bg-linear-to-br from-[#f9b233] to-[#e8521c] text-lg text-white">
                ✦
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-bold">Overall score</p>
                <p className="flex items-center gap-1.5 text-[13px] text-muted">
                  <span aria-hidden="true" className="size-[7px] rounded-full bg-[#22c55e]" />
                  Click a category to open it
                </p>
              </div>
              <span className="rounded-full bg-[#f3f1ea] px-2.5 py-1 font-mono text-[11px] tracking-[0.08em] text-[#6b6778] uppercase">
                {categoryCount} categories
              </span>
            </div>
            <div className="grid place-items-center bg-[radial-gradient(circle,rgb(237_168_0/0.12)_1px,transparent_1.3px)] bg-size-[16px_16px] pt-12 pb-16">
              <OrbitScore scan={scan} issues={issues} health={health} onPick={pickCategory} />
            </div>
            <p className="flex flex-wrap justify-between gap-2 border-t border-[#f0ece2] px-5 py-3.5 text-sm text-muted">
              <span>
                Problems found: <strong className="text-ink">{problems.length}</strong> across {plural(s.pagesScanned, "page")}
              </span>
              <span className="font-mono text-xs">
                {urgency.blocker} now · {urgency["fix-soon"]} soon · {urgency["can-wait"]} later
              </span>
            </p>
          </div>
        </div>
        <div aria-hidden="true" className="ec-stripes" />
      </section>

      {/* Problem totals: beside the form on wide screens (see ScanWorkspace); here on phones and in the guided version. */}
      <ProblemsCard scan={scan} className={inSidebar ? "lg:hidden" : ""} />

      {/* Dashed divider with a dark pill, as on the reference page. */}
      <div className="ec-dash">
        <span className="rounded-full border border-gold/60 bg-[#fffaf0] px-4 py-2 text-sm font-semibold text-gold-text shadow-[0_0_0_8px_#fff]">
          ✦ Checked on {plural(s.pagesScanned, "page")} · {scan.viewports.join(" and ")}
        </span>
      </div>

      {/* ---------- 02 Results by category ---------- */}
      <section
        id="r-areas"
        aria-labelledby="r-areas-title"
        className="ec-reveal relative isolate scroll-mt-6"
      >
        {/* Decorative concentric rings behind the heading (reference shape). */}
        <svg aria-hidden="true" viewBox="0 0 400 400" fill="none" stroke="currentColor" className="ec-rings pointer-events-none absolute -top-16 -right-20 -z-10 size-[420px] text-gold/20 print:hidden">
          {[40, 70, 100, 130, 160, 190].map((r) => (
            <circle key={r} cx="200" cy="200" r={r} />
          ))}
        </svg>
        <div className="mb-10 flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
          <SectionHead label="Results by category" id="r-areas-title" title="Every check," gold="by category." sub="Pick a category to see its score, what we found and how long our team needs to fix it." />
          {fixable.length > 0 && (
            <OrbitButton gold onClick={() => openView("repair")}>
              Get a fix plan <span aria-hidden="true">↗</span>
            </OrbitButton>
          )}
        </div>
        <ReportTabs
          key={open?.n ?? 0}
          scan={scan}
          issues={issues}
          open={open}
        />
      </section>

      {/* ---------- 03 About this site ---------- */}
      <SiteSection scan={scan} openView={openView} />

      {/* ---------- 04 More tools ---------- */}
      <section
        id="r-tools"
        aria-labelledby="r-tools-title"
        className="ec-reveal relative isolate scroll-mt-6"
      >
        <div className="mb-10">
          <SectionHead label="More tools" id="r-tools-title" title="Keep improving" gold="your site." />
        </div>
        <ul data-stagger className="grid grid-cols-1 gap-3.5 @md:grid-cols-2 @4xl:grid-cols-3">
          {TOOL_VIEWS.map((v) => (
            <Tool
              key={v}
              icon={VIEW_META[v].icon}
              title={VIEW_META[v].title}
              note={
                v === "compare" && insights?.competitors.length
                  ? `${insights.competitors.length} added`
                  : (TILE_NOTE[v] ?? VIEW_META[v].note)
              }
              onClick={() => openView(v)}
            />
          ))}
          <PdfTool scanId={scan.id} />
          <RescanTool scan={scan} onScan={onScan} />
        </ul>
      </section>

      {fixable.length > 0 && (
        <section
          id="r-help"
          aria-labelledby="r-help-title"
          className="ec-reveal ec-cta relative isolate scroll-mt-6 overflow-hidden rounded-[32px] border border-[#f1dfb5] px-6 pt-20 pb-16 text-center @xl:px-12 @xl:pt-24 @xl:pb-20"
        >
          {/* Warm gold panel with its own pattern (dots + rings), stripes on top: the reference's light CTA, centred. */}
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[15px] bg-[linear-gradient(180deg,#e8521c_0_33.3%,#f28c1e_33.3%_66.6%,#f9b233_66.6%)]" />
          <svg aria-hidden="true" viewBox="0 0 400 400" fill="none" stroke="currentColor" className="ec-rings pointer-events-none absolute top-1/2 left-1/2 -z-10 size-[760px] -translate-x-1/2 -translate-y-1/2 text-gold/25">
            {[60, 100, 140, 180].map((r) => (
              <circle key={r} cx="200" cy="200" r={r} strokeDasharray={r % 80 ? "3 7" : undefined} />
            ))}
          </svg>
          <div className="mx-auto flex max-w-[760px] flex-col items-center">
            <p data-r="label" className="ec-eyebrow">Get help</p>
            <h2 id="r-help-title" data-r="title" className="ec-h2 mt-3.5 text-balance">
              Our team fixes all {fixable.length} in <span className="ec-gold">{timeLabel(hoursFor(fixable))}.</span>
            </h2>
            <p className="ec-sub mx-auto mt-4">
              Tell us a little about your site and we&apos;ll send a fix plan: what we&apos;d change, in what order, and how long it takes.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <OrbitButton gold onClick={() => openView("repair")}>
                Get a fix plan <span aria-hidden="true">→</span>
              </OrbitButton>
            </div>
            {/* What a fix plan includes. Facts, not settings, so ticks not switches. */}
            <ul data-stagger className="mt-12 grid w-full gap-3 text-left @2xl:grid-cols-3">
              {[
                ["Fixes ranked by impact", "What hurts visitors most comes first"],
                ["A clear time and price", "Before any work starts"],
                ["Your choice of who fixes", "Our team, or your own developers"],
              ].map(([t, d]) => (
                <li key={t} className="ec-lift flex items-start gap-3 rounded-2xl border border-[#ebe6da] bg-white/90 px-4 py-4 shadow-[0_14px_30px_-24px_rgb(80_55_10/0.4)]">
                  <span aria-hidden="true" className="ec-tick grid size-7 flex-none place-items-center rounded-full bg-gold text-[13px] font-bold text-ink">✓</span>
                  <span>
                    <strong className="block text-[15px] font-bold">{t}</strong>
                    <span className="text-[13.5px] text-muted">{d}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      <p className="border-t border-line pt-5 text-xs text-muted">
        Automated checks can&apos;t find everything, so some items still need a
        person to check.{" "}
        <a
          href={`/scans/${scan.id}`}
          target="_blank"
          rel="noopener"
          className="text-gold-text underline"
        >
          Detailed report for developers
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      </p>
    </div>
  );
}

// Short names for the orbit chips (the tabs below use the full names).
const ORBIT_SHORT: Partial<Record<SectionId, string>> = {
  performance: "Speed",
  links: "Links",
  accessibility: "Accessibility",
  seo: "SEO",
  security: "Security",
  mobile: "Mobile",
};

/** Score in an orange ring, with the categories orbiting round it. Each chip shows the
 *  category's problem count and opens that category below. The orbit stops on hover, on
 *  keyboard focus and with the pause button, and doesn't move with reduced motion. */
function OrbitScore({
  scan,
  issues,
  health,
  onPick,
}: {
  scan: PublicScan;
  issues: GroupedIssue[];
  health: number;
  onPick: (id: SectionId) => void;
}) {
  const { sections, countsOf, nameOf } = useSectionCounts(scan, issues);
  const shown = useCountUp(health);
  const [paused, setPaused] = useState(false);
  const R = 150;
  // On phones the orbit is drawn at 76% (max-sm:scale) so the chips stay inside the card.
  return (
    <div className="ec-orbit-wrap relative size-[300px] flex-none max-sm:-my-6 max-sm:scale-[0.76]" data-paused={paused || undefined}>
      <div aria-hidden="true" className="absolute inset-0 rounded-full border border-gold/30" />
      <div aria-hidden="true" className="ec-spin-slow absolute inset-[34px] rounded-full border border-dashed border-gold/50 [animation-direction:reverse]">
        <span className="absolute -top-[5px] left-1/2 size-2.5 rounded-full bg-gold shadow-[0_0_0_5px_rgb(237_168_0/0.2)]" />
      </div>
      {/* Score: a conic ring from gold to orange, filled to the score. */}
      <div
        className="absolute inset-[78px] grid place-items-center rounded-full shadow-[0_20px_44px_-18px_rgb(232_82_28/0.5)]"
        style={{ background: `conic-gradient(#f9b233, #e8521c ${health}%, #efe7d4 0)` }}
      >
        <div className="grid size-[118px] place-items-center rounded-full bg-white text-center">
          <p>
            <span aria-hidden="true" className="block text-[46px] leading-none font-extrabold tracking-[-0.05em] tabular-nums">{shown}</span>
            <span className="sr-only">Overall score {health} out of 100</span>
            <span aria-hidden="true" className="text-xs text-muted">of 100</span>
          </p>
        </div>
      </div>
      <ul aria-label="Categories" className="ec-orbit absolute inset-0">
        {sections.map((sec, i) => {
          const a = (i * 360) / sections.length;
          const { errs, total } = countsOf(sec.id);
          const name = nameOf(sec);
          return (
            <li key={sec.id} className="absolute top-1/2 left-1/2" style={{ transform: `rotate(${a}deg) translateX(${R}px) rotate(${-a}deg)` }}>
              <span className="absolute top-0 left-0 block -translate-x-1/2 -translate-y-1/2">
                <button
                  type="button"
                  onClick={() => onPick(sec.id)}
                  aria-label={`${name}: ${total ? `${total} ${total === 1 ? "problem" : "problems"}` : "no problems"}. Open this category.`}
                  className="ec-upright flex items-center gap-1 rounded-full border border-[#f0e4c6] bg-white py-1 pr-2.5 pl-1 text-xs font-semibold whitespace-nowrap shadow-[0_8px_18px_-12px_rgb(60_40_0/0.5)] transition-colors hover:border-gold"
                >
                  <span
                    aria-hidden="true"
                    className={`grid size-5 place-items-center rounded-full text-[11px] tabular-nums ${errs ? "bg-[#c4161c] text-white" : total ? "bg-[#fff1e6] text-[#9a3412]" : "bg-[#e9f6ef] text-[#1f6b45]"}`}
                  >
                    {total || "✓"}
                  </span>
                  <svg aria-hidden="true" viewBox="0 0 24 24" className="size-3.5 text-gold-text" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    {sectionIconOf(sec.id)}
                  </svg>
                  <span aria-hidden="true">{ORBIT_SHORT[sec.id] ?? name}</span>
                </button>
              </span>
            </li>
          );
        })}
      </ul>
      {/* WCAG 2.2.2: moving content can be paused. */}
      <button
        type="button"
        onClick={() => setPaused((p) => !p)}
        aria-pressed={paused}
        className="absolute top-full left-1/2 mt-4 -translate-x-1/2 rounded-full border border-[#f0e4c6] bg-white px-2.5 py-0.5 text-xs text-muted hover:text-ink motion-reduce:hidden print:hidden"
      >
        {paused ? "Play motion" : "Pause motion"}
      </button>
    </div>
  );
}

/** Problem totals by urgency, with warnings counted apart so they never inflate the total.
 *  Shown beside the form on wide screens, and inside "Your result" otherwise. */
export function ProblemsCard({ scan, insights = null, className = "" }: { scan: PublicScan; insights?: Insights | null; className?: string }) {
  const { problems, warnings, checks, urgency } = useProblems(scan, insights);
  const pages = scan.summary?.pagesScanned ?? scan.pages.length;
  return (
    <div className={`ec-sweep relative isolate flex flex-col rounded-[20px] border border-[#f1dfb5] bg-[#fffaf0] bg-[radial-gradient(120%_80%_at_100%_0%,rgb(249_178_51/0.22),transparent_60%)] px-6 py-6 text-ink shadow-[0_24px_50px_-30px_rgb(80_55_10/0.35)] ${className}`}>
      {/* Like the reference's highlighted step card: big gold mono number, title, note. */}
      <p aria-hidden="true" className="font-mono text-[38px] leading-none font-semibold tracking-[-0.04em] text-gold-text">
        {String(problems.length).padStart(2, "0")}
      </p>
      <p className="mt-3.5 text-lg font-bold">
        <span className="sr-only">{problems.length} </span>Problems found
      </p>
      <p className="mt-1 text-[14.5px] text-muted">across {plural(pages, "page")}</p>
      {problems.length > 0 && (
        <div aria-hidden="true" className="mt-3 flex h-1.5 gap-1 overflow-hidden rounded-full">
          <span className="rounded-full bg-[#c4161c]" style={{ flex: urgency.blocker }} />
          <span className="rounded-full bg-gold" style={{ flex: urgency["fix-soon"] }} />
          <span className="rounded-full bg-[#d9d4c7]" style={{ flex: urgency["can-wait"] }} />
        </div>
      )}
      <ul className="mt-2 divide-y divide-[#f1e6cc]">
        {[
          { label: "Fix now", note: "Hurts visitors today", n: urgency.blocker, dot: "bg-[#c4161c]" },
          { label: "Fix soon", note: "Within a month", n: urgency["fix-soon"], dot: "bg-gold" },
          { label: "Can wait", note: "When you have time", n: urgency["can-wait"], dot: "bg-[#b9b3a4]" },
        ].map((r) => (
          <li key={r.label} className="ec-row flex items-center gap-3 py-2.5">
            <span aria-hidden="true" className={`size-2 flex-none rounded-full ${r.dot}`} />
            <span className="min-w-0 flex-1 text-sm">
              <span className="font-semibold">{r.label}</span> <span className="text-xs text-muted">· {r.note}</span>
            </span>
            <span className="text-lg font-bold tabular-nums">{r.n}</span>
          </li>
        ))}
      </ul>
      {warnings + checks > 0 && (
        <p className="mt-auto pt-2 text-xs text-muted">
          Not counted: {plural(warnings, "warning")}, {plural(checks, "check")} by hand.
        </p>
      )}
    </div>
  );
}

function SiteSection({
  scan,
  openView,
}: {
  scan: PublicScan;
  openView: (v: View) => void;
}) {
  const tech = techOf(scan.publicData);
  const outdated = tech.filter(
    (t) => t.status === "update" || t.status === "unsupported",
  ).length;
  const age = ageOf(scan.publicData);
  const total = scan.publicData?.sitemap?.found
    ? scan.publicData.sitemap.pages
    : undefined;
  // Ones that need an update first, so they're seen.
  const ORDER = [
    "unsupported",
    "update",
    "current",
    "managed",
    "hidden",
    "unknown",
  ];
  const shown = [...tech]
    .sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status))
    .slice(0, 6);

  return (
    <section
      id="r-site"
      aria-labelledby="r-site-title"
      className="ec-reveal ec-sec-light relative isolate scroll-mt-6 overflow-hidden rounded-[32px] px-6 py-14 @xl:px-12 @xl:py-16"
    >
      {/* Orange dot pattern fading out from the bottom-right corner (reference shape). */}
      <span aria-hidden="true" className="pointer-events-none absolute right-0 bottom-0 -z-10 h-[200px] w-[260px] bg-[radial-gradient(#f28c1e_1.2px,transparent_1.6px)] bg-size-[9px_9px] opacity-35 [mask-image:radial-gradient(circle_at_100%_100%,#000,transparent_70%)]" />
      <div className="mb-10">
        <SectionHead label="About this site" id="r-site-title" title="What we" gold="found out." />
      </div>
      <div>
        {/* The numbers, then what the site is built with, close together. */}
        <dl data-stagger className="grid gap-3.5 @3xl:grid-cols-[1fr_1fr_2fr]">
          <div className="ec-lift rounded-[20px] border border-[#ebe6da] bg-white p-5">
            <dt className="flex items-center gap-1.5 text-sm text-muted">
              <FactIcon name="calendar" />
              Domain age
            </dt>
            <dd className="text-3xl font-extrabold tracking-[-0.04em]">
              {age ?? "—"}
            </dd>
          </div>
          <div className="ec-lift rounded-[20px] border border-[#ebe6da] bg-white p-5">
            <dt className="flex items-center gap-1.5 text-sm text-muted">
              <FactIcon name="page" />
              Pages in total
            </dt>
            <dd className="text-3xl font-extrabold tracking-[-0.04em] tabular-nums">
              {total !== undefined ? total.toLocaleString("en-US") : "—"}
            </dd>
          </div>
          <div className="ec-lift min-w-0 rounded-[20px] border border-[#ebe6da] bg-white p-5">
            <dt className="flex items-center gap-1.5 text-sm text-muted">
              <FactIcon name="layers" />
              Built with
            </dt>
            <dd className="mt-1.5 flex flex-wrap gap-1.5">
              {shown.length ? (
                shown.map((t) => {
                  const needs =
                    t.status === "update" || t.status === "unsupported";
                  return (
                    <span
                      key={t.name}
                      className={`inline-flex items-center gap-1.5 rounded-full border bg-white px-3 py-1 font-mono text-xs ${needs ? "border-[#f5c7a9]" : "border-ink/10"}`}
                    >
                      {t.name}
                      {t.version ? ` ${t.version}` : ""}
                      {/* The newer version, right on the chip. */}
                      {needs && t.better && (
                        <span className="font-sans font-medium text-[#9a3412]">
                          → {t.better}
                        </span>
                      )}
                    </span>
                  );
                })
              ) : (
                <span className="text-sm text-muted">Not detected</span>
              )}
              {tech.length > shown.length && (
                <span className="rounded-full border border-ink/10 bg-white px-3 py-1 font-mono text-xs">
                  +{tech.length - shown.length} more
                </span>
              )}
            </dd>
          </div>
        </dl>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          {outdated > 0 && (
            <p className="rounded-xl bg-gold-wash px-4 py-2 text-sm font-medium text-gold-text">
              ↑ {plural(outdated, "technology", "technologies")} can be updated
            </p>
          )}
          <button
            type="button"
            onClick={() => openView("site")}
            className="text-sm font-semibold text-gold-text underline underline-offset-2"
          >
            See site details
          </button>
        </div>
      </div>
    </section>
  );
}

// Simple line icons for the tool tiles and the inner screens' headers.

export function ToolIcon({
  name,
  className = "size-11",
  gradient,
}: {
  name: string;
  className?: string;
  /** Orange gradient tile with a white icon (reference look), instead of the light gold circle. */
  gradient?: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      className={`ec-icon grid flex-none place-items-center ${gradient ? "rounded-xl bg-linear-to-br from-[#f9b233] to-[#e8521c] text-white" : "rounded-full bg-gold-wash text-gold-text"} ${className}`}
    >
      <svg
        viewBox="0 0 24 24"
        className="size-[45%]"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {ICONS[name]}
      </svg>
    </span>
  );
}

/** Name, short note and icon for every screen that opens inside the report. */
export const VIEW_META: Record<
  View,
  { group: string; title: string; note: string; icon: string }
> = {
  speed: {
    group: "More tools",
    title: "Speed",
    note: "How fast it loads, for real visitors and in our test",
    icon: "speed",
  },
  compare: {
    group: "More tools",
    title: "Competitors",
    note: "Compare your scores side by side",
    icon: "people",
  },
  pages: {
    group: "More tools",
    title: "Pages",
    note: "Every page we checked, and the tags on it",
    icon: "page",
  },
  data: {
    group: "More tools",
    title: "Your analytics",
    note: "Add real visits to rank fixes by traffic",
    icon: "chart",
  },
  checklist: {
    group: "More tools",
    title: "Checklist",
    note: "Tick off fixes as your team does them",
    icon: "list",
  },
  email: {
    group: "More tools",
    title: "Email report",
    note: "Send the report, and get monthly updates",
    icon: "mail",
  },
  pdf: {
    group: "More tools",
    title: "Save as PDF",
    note: "A short report to share or print",
    icon: "download",
  },
  site: {
    group: "About this site",
    title: "Site details",
    note: "Domain, pages and technology, from public information",
    icon: "globe",
  },
  repair: {
    group: "Get help",
    title: "Fix plan",
    note: "Our team tells you what it takes to fix these",
    icon: "wrench",
  },
  fixes: {
    group: "Fix these first",
    title: "All problems",
    note: "Every problem, in the order to fix them",
    icon: "list",
  },
  accessibility: {
    group: "Results by category",
    title: "Accessibility",
    note: "Can everyone use the site",
    icon: "people",
  },
  security: {
    group: "Results by category",
    title: "Security",
    note: "Passive checks only",
    icon: "shield",
  },
  errors: {
    group: "Results by category",
    title: "Critical errors",
    note: "Crashes, broken files and links",
    icon: "alert",
  },
  seo: {
    group: "Results by category",
    title: "SEO & technical",
    note: "Can people find you on Google",
    icon: "globe",
  },
  journey: {
    group: "Results by category",
    title: "Business journey",
    note: "Where visitors may get stuck",
    icon: "chart",
  },
};

/** The tiles in "More tools", in order. PDF and Scan again are handled separately. */
export const TOOL_VIEWS: View[] = [
  "speed",
  "compare",
  "pages",
  "data",
  "checklist",
  "email",
];

function Tool({
  icon,
  title,
  note,
  onClick,
  disabled,
  alert,
}: {
  icon: string;
  title: string;
  note: string;
  onClick: () => void;
  disabled?: boolean;
  alert?: boolean;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        className="ec-lift group flex h-full w-full items-center gap-4 rounded-[20px] border border-[#ebe6da] bg-[#fcfbf8] px-5 py-4 text-left disabled:opacity-60"
      >
        <ToolIcon name={icon} gradient />
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{title}</span>
          <span
            role={alert ? "alert" : undefined}
            className={`block text-xs ${alert ? "text-[#9a1c1c]" : "text-muted"}`}
          >
            {note}
          </span>
        </span>
        <span aria-hidden="true" className="ec-arrow text-muted">→</span>
      </button>
    </li>
  );
}

function PdfTool({ scanId }: { scanId: string }) {
  const { save, busy, error, saved } = useSavePdf(scanId);
  return (
    <Tool
      icon="download"
      title="Save as PDF"
      note={
        error ||
        (busy
          ? "Making your PDF…"
          : saved
            ? "✓ Saved to downloads"
            : "To share or print")
      }
      alert={Boolean(error)}
      onClick={save}
      disabled={busy}
    />
  );
}

function RescanTool({
  scan,
  onScan,
}: {
  scan: PublicScan;
  onScan: (id: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function rescan() {
    setBusy(true);
    setError("");
    try {
      onScan(
        await startScan({
          url: scan.url,
          mode: scan.mode,
          maxPages: scan.maxPages,
          viewports: scan.viewports,
          brief: scan.brief,
        }),
      );
    } catch (err) {
      setError(visitorMessage(err));
      setBusy(false);
    }
  }
  return (
    <Tool
      icon="refresh"
      title="Scan again"
      note={error || (busy ? "Starting…" : "See what changed")}
      alert={Boolean(error)}
      onClick={rescan}
      disabled={busy}
    />
  );
}

/** Section heading, as on the reference page: label with a short gold line, a 42px ink title
 *  with its key words in brand gold, and an optional subtitle. */
function SectionHead({ label, id, title, gold, sub }: { label: string; id: string; title: string; gold: string; sub?: string }) {
  return (
    <div>
      <p data-r="label" className="ec-eyebrow">
        {label}
      </p>
      <h2 id={id} data-r="title" className="ec-h2 mt-3.5">
        {title} <span className="ec-gold">{gold}</span>
      </h2>
      {sub && <p className="ec-sub mt-3">{sub}</p>}
    </div>
  );
}

/** Small icon in front of a fact label in "About this site". */
function FactIcon({ name }: { name: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="size-4 flex-none"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {ICONS[name]}
    </svg>
  );
}
