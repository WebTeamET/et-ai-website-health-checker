"use client";

// The result page, styled like encircle-ai.vercel.app: warm cream panels holding white cards,
// heavy tight headings with a highlighter accent, small pill labels with a gold dot, mono "01 / 06" tags.
// The report is built around time to fix: the hero shows the score next to the hours of work, a
// "score climb" chart shows how the score rises with each fix, and the action plan shows each category
// as "today → the fix → after" (design 7B, warm cream).
// Top to bottom: 1 Summary panel (headline, score + time, score climb, category ledger) · 2 Action plan
// · 3 Speed in detail (measured load times, plus real-visitor data when available) · 4 Categories as one list that opens to its problems · 5 Broken links ·
// 6 How we tested · 7 Get help.
// Content follows the spec comparison: severity is Critical / Warning / Info, and anything the
// scan doesn't check yet is said plainly instead of being scored.
// Colour rule (this is an accessibility tool): gold #eda800 is only used for fills, lines and dots.
// Text uses ink, muted, gold-text or the darker score colours below, all 4.5:1 or better on white and cream.
import { useId, useMemo, useState } from "react";
import Link from "next/link";
import type { GroupedIssue } from "@/lib/group";
import { groupIssues, sortGrouped, isCritical } from "@/lib/group";
import { guidanceFor, plainTitle } from "@/lib/guidance";
import { buildRoadmap, hoursFor, timeLabel, type Effort } from "@/lib/roadmap";
import { byUrgency, roleOf, STATUS_NOTE, upgradeEffort, whyOf } from "@/lib/tech-advice";
import { effortTime, scoreClimb, shortTime, type Climb } from "@/lib/fix-climb";
import { scoreBand, speedMeasured, verdict } from "@/lib/scoring";
import { placeOf, SECTIONS, subLabel, type SectionId } from "@/lib/sections";
import type { PublicScan, RealSpeedMetric, TechInfo } from "@/lib/types";
import { median, overallHealth, VITALS } from "./HealthPanels";
import type { Insights } from "./Insights";
import { sectionsFor } from "./ReportTabs";
import type { View } from "./ReportViews";
import { OrbitButton, useCountUp, useReveal } from "./ResultLook";
import { SavePdfButton } from "./SavePdf";
import { LeadGate } from "./LeadGate";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const pad = (n: number) => String(n).padStart(2, "0");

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
  Info: "border border-line bg-white text-muted",
};

/** Score text colours by band. Darker than the old ring colours so small numbers pass 4.5:1 on white and cream. */
const TONE_TEXT = { good: "#15803d", fair: "#9a5b00", poor: "#b4380c" };
/** Bar fills (not text, so the brighter brand colours are fine here). */
const TONE_BAR = { good: "bg-[#2fbf71]", fair: "bg-gold", poor: "bg-[#e8613c]" };

/** Headline split so the last words get the highlighter stroke. Same words as before. */
const HEADLINE = {
  good: ["Your website is in", "good shape"],
  fair: ["Good foundations,", "a few fixes to make"],
  poor: ["Your website needs", "attention soon"],
} as const;

/** Ring gradients by band, light to full colour around the ring (fills, not text). */
const TONE_RING = { good: ["#9be7bd", "#15a35a"], fair: ["#fbdc8a", "#d49600"], poor: ["#f8b79c", "#d9480f"] };

/** Health score as a ring: the arc fills as the number counts up. Decorative; the score is also in sr-only text. */
export function HealthRing({ value, tone }: { value: number; tone: keyof typeof TONE_RING }) {
  const r = 44;
  const c = 2 * Math.PI * r;
  const id = useId();
  const [from, to] = TONE_RING[tone];
  // Fluid: shrinks with its card on narrow phones (was a fixed 124px that overflowed). The text is sized in
  // container units (cqw) so "93/100" keeps the same proportion inside the ring at any size.
  return (
    <div aria-hidden="true" className="@container relative mx-auto mt-3 aspect-square w-full max-w-[124px] sm:max-w-[140px]">
      <svg viewBox="0 0 100 100" className="size-full -rotate-90">
        {/* The drawing is turned a quarter, so this runs light at the start of the arc to full colour at its end. */}
        <defs>
          <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="90" y1="90" x2="10" y2="10">
            <stop stopColor={from} />
            <stop offset="1" stopColor={to} />
          </linearGradient>
        </defs>
        <circle cx="50" cy="50" r={r} fill="none" stroke="#efe9db" strokeWidth="8" />
        <circle cx="50" cy="50" r={r} fill="none" stroke={`url(#${id})`} strokeWidth="8" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - value / 100)} />
      </svg>
      {/* "79/100" on one line: big for two digits, a little smaller for 100 so it still fits inside the ring. */}
      <span className={`absolute inset-0 flex items-baseline justify-center leading-none ${value >= 100 ? "pt-[38%]" : "pt-[34%]"}`}>
        <span className={`font-extrabold tracking-[-0.05em] tabular-nums ${value >= 100 ? "text-[25cqw]" : "text-[31cqw]"}`}>{value}</span>
        <span className="ml-px text-[10cqw] font-bold text-gold-text">/100</span>
      </span>
    </div>
  );
}

function Meter({ value, tone, className = "" }: { value: number; tone: keyof typeof TONE_BAR; className?: string }) {
  return (
    <span aria-hidden="true" className={`block h-1.5 overflow-hidden rounded-full bg-[#efe9db] ${className}`}>
      <span className={`block h-full rounded-full ${TONE_BAR[tone]}`} style={{ width: `${value}%` }} />
    </span>
  );
}

export function SimpleReport({ scan, insights, openView, onUnlock }: { scan: PublicScan; insights: Insights | null; openView: (v: View | null) => void; onUnlock: () => Promise<void> }) {
  // Before the details form the server sends counts only: same layout, problem details held back.
  const locked = scan.locked;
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
  const shownHealth = useCountUp(health);
  // Counts use the same list as the category rows (every item to improve), so the numbers agree.
  const critical = locked?.critical ?? issues.filter(isCritical).length;
  const total = locked?.total ?? issues.length;
  const hasProblems = (locked?.total ?? problems.length) > 0;
  const countOf = (id: SectionId) => (locked ? (locked.sections[id] ?? 0) : bySection[id].length);
  const band = verdict(health, critical);
  // The critical problems themselves, shown at the top. The preview's list is already critical-first.
  const criticalList = locked
    ? locked.top.slice(0, Math.min(critical, 3))
    : issues.filter(isCritical).slice(0, 3).map((i) => ({ title: plainTitle(i.ruleId, i.title), why: guidanceFor(i.ruleId, i.category).consequence }));
  const speedKnown = scan.publicData?.realSpeed?.status === "ok";
  // Areas we could not read get "Not measured", never a tick. The preview has no pages, so the server says.
  const measured = (id: SectionId) =>
    id === "performance" ? (locked?.speedMeasured ?? speedMeasured(scan)) : id !== "seo" || !s.scores || s.scores.seo !== undefined;
  // "No problems found" only where we really measured: not Performance without real-visitor speed data.
  const clean = sections.filter((sec) => countOf(sec.id) === 0 && measured(sec.id) && (sec.id !== "performance" || speedKnown));
  const date = new Date(scan.finishedAt ?? scan.createdAt).toLocaleString("en-GB", { day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit" });
  const [lead, accent] = critical ? ["Fix this first:", `${critical} critical ${critical === 1 ? "problem" : "problems"}`] : HEADLINE[band.tone];
  // Same list and hours as "Our team can fix these in approx. N hours", so every time on the page agrees.
  const climb = useMemo(() => scoreClimb(scan.pages, problems, health), [scan.pages, problems, health]);
  const fixTime = locked?.fixHours ?? hoursFor(problems);

  // "Start here": the lowest-scoring scored category that has problems (ties: the earlier one).
  const startHere = sections
    .map((sec) => ({ id: sec.id, score: scoreOf(sec.id), n: countOf(sec.id) }))
    .filter((x) => x.score !== null && x.n > 0)
    .sort((a, b) => a.score! - b.score!)[0]?.id;

  const [open, setOpen] = useState<SectionId | null>(null);
  function goTo(id: SectionId) {
    if (locked) return document.getElementById("r-unlock")?.scrollIntoView({ behavior: "smooth", block: "start" });
    setOpen(id);
    // Wait for the row to open, then bring it into view.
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

  // Sections below the first screen fade up as they scroll in (always visible in print and with reduced motion).
  const revealRef = useReveal<HTMLDivElement>();

  return (
    <div ref={revealRef} className="ec-report mx-auto max-w-[1280px] space-y-8 pb-10 sm:space-y-10">
      {/* Top bar: which report this is, and the two actions. */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 font-mono text-xs text-muted wrap-anywhere">
          Report <span aria-hidden="true">/</span> <span className="text-ink">{scan.site}</span>
        </p>
        <div className="flex flex-wrap gap-2.5">
          <Link href="/" className="btn rounded-full border border-line bg-white px-5 font-btn hover:border-ink">
            Test another site
          </Link>
          {locked ? (
            <button type="button" onClick={() => openView("pdf")} className="btn-gold rounded-full px-5 font-btn">
              Save as PDF
            </button>
          ) : (
            <SavePdfButton scanId={scan.id} className="btn-gold rounded-full px-5 font-btn" />
          )}
        </div>
      </div>

      {/* 1 Summary: headline, then the two numbers clients ask about (score and time to fix), then the climb. */}
      <section aria-labelledby="r-result-title" className="ec-rise ec-panel relative isolate overflow-hidden rounded-[24px] p-4 min-[380px]:p-5 sm:rounded-[28px] sm:p-8 lg:p-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="ec-eyebrow">Website health report</p>
          <p className="font-mono text-xs text-muted">{date}</p>
        </div>

        <div className="mt-6 grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_auto]">
          <div className="max-w-[640px] min-w-0">
            <h2 id="r-result-title" className="text-[clamp(2.1rem,1.3rem+2.6vw,3.4rem)] leading-[1.02] font-extrabold tracking-[-0.05em] text-balance">
              {lead} <span className={critical ? "ec-hl block w-fit" : "ec-hl"}>{accent}</span>
            </h2>
            <p className="mt-4 text-[16.5px] leading-[1.6] text-muted">
              We checked {plural(s.pagesScanned, "page")} on {scan.viewports.join(" and ")} and found {plural(total, "thing")} to improve
              {critical > 0 ? `, ${critical} of them critical` : ""}.
            </p>
            {/* Checks that didn't finish in time: say what is missing. */}
            {scan.notChecked && <p className="mt-3 rounded-xl bg-gold-wash p-4 text-sm font-medium">{scan.notChecked.join(" ")}</p>}
            {clean.length > 0 && (
              <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                {clean.slice(0, 4).map((sec) => (
                  <li key={sec.id} className="flex items-center gap-1.5">
                    <span aria-hidden="true" className="grid size-4 place-items-center rounded-full bg-[#2fbf71] text-[10px] font-bold text-white">
                      ✓
                    </span>
                    {nameOf(sec.id, sec.label)}: no problems found
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Score and time side by side. The time block is the one gold fill on the page. */}
          {/* Two equal columns, so the score and time cards are always the same width. */}
          <div className={`grid gap-3 ${hasProblems ? "grid-cols-2 sm:w-[480px]" : "sm:w-[204px]"}`}>
            <div className="ec-stat min-w-0 rounded-[22px] bg-white px-3 py-4 min-[380px]:px-4 sm:px-6 sm:py-5">
              <p className="font-mono text-[11px] tracking-[0.1em] text-muted uppercase">Health score</p>
              <HealthRing value={shownHealth} tone={band.tone} />
              <p className="sr-only">{health} out of 100</p>
              <p className="mt-2 text-center text-sm font-semibold" style={{ color: TONE_TEXT[band.tone] }}>
                {band.label}
              </p>
            </div>
            {hasProblems && (
              <div className="ec-time relative flex min-w-0 flex-col overflow-hidden rounded-[22px] bg-gold/80 px-3 py-4 text-ink min-[380px]:px-4 sm:px-6 sm:py-5">
                <p className="flex items-center gap-1.5 font-mono text-[11px] font-semibold tracking-[0.1em] uppercase">
                  <ClockIcon /> Time to fix
                </p>
                {/* Left-aligned, centred top to bottom in the card so it sits level with the score ring. */}
                <div className="flex flex-1 flex-col justify-center">
                  <p className="flex items-baseline leading-none">
                    <span className="text-[clamp(3rem,2.4rem+2vw,4.5rem)] font-extrabold tracking-[-0.06em] tabular-nums">{bigTime(fixTime[0])[0]}</span>
                    <span className="ml-1 text-lg font-bold">{bigTime(fixTime[0])[1]}</span>
                  </p>
                  <p className="mt-3 text-sm font-medium">{timeLabel(fixTime)} of work</p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* The critical problems side by side, across the full width, so none is squeezed beside the score. */}
        {criticalList.length > 0 && (
          <div className="mt-8">
            <ul aria-label="Critical problems" className={`grid gap-3 ${criticalList.length === 3 ? "md:grid-cols-3" : criticalList.length === 2 ? "md:grid-cols-2" : ""}`}>
              {criticalList.map((c) => (
                <li key={c.title} className="rounded-[18px] border border-[#f6c9bb] border-t-4 border-t-[#c4161c] bg-white p-4 sm:p-5">
                  <p className="font-mono text-[11px] font-semibold tracking-[0.1em] text-[#c4161c] uppercase">Critical</p>
                  <p className="mt-2 text-[17px] leading-snug font-bold wrap-anywhere">{c.title}</p>
                  <p className="mt-2 text-sm leading-[1.55] text-muted">{c.why}</p>
                </li>
              ))}
            </ul>
            {critical > criticalList.length && <p className="mt-3 text-sm font-medium text-muted">+ {critical - criticalList.length} more in the report below</p>}
          </div>
        )}

        <div className="mt-8 grid gap-4 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
          {!locked && problems.length > 0 && <ScoreClimb climb={climb} />}

          {/* Category ledger: numbered rows, the weakest one marked with a gold edge. Each row jumps to its details. */}
          <div className={`ec-card rounded-[20px] bg-white p-2 sm:p-3 ${!locked && problems.length ? "" : "lg:col-span-2"}`}>
            <h3 id="r-areas-title" className="px-3 pt-3 pb-2 font-mono text-[11px] tracking-[0.1em] text-muted uppercase sm:px-4">
              Scores by category
            </h3>
            <ul aria-labelledby="r-areas-title">
              {sections.map((sec, n) => {
                const count = countOf(sec.id);
                const score = scoreOf(sec.id);
                const first = sec.id === startHere;
                return (
                  <li key={sec.id} className="border-t border-[#f1ece1] first:border-t-0">
                    <button
                      type="button"
                      onClick={() => goTo(sec.id)}
                      className={`ec-ledger group relative grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-[14px] px-3 py-3 text-left sm:px-4 ${first ? "is-first" : ""}`}
                    >
                      <span aria-hidden="true" className="font-mono text-[11px] text-muted">
                        {pad(n + 1)}
                      </span>
                      <span className="min-w-0">
                        <span className="flex flex-wrap items-center gap-x-2 font-semibold">
                          {nameOf(sec.id, sec.label)}
                          {first && <span className="font-mono text-[10.5px] font-semibold tracking-[0.1em] text-gold-text uppercase">Start here</span>}
                        </span>
                        <span className="block text-[13px] text-muted">
                          {count ? `${count} to improve` : measured(sec.id) ? "Nothing to fix" : "Not measured"}
                          {score === null && count ? " · not scored" : ""}
                        </span>
                      </span>
                      <span className="flex items-center gap-2.5">
                        {score !== null ? (
                          <span className="w-9 text-right text-xl font-extrabold tracking-[-0.03em] tabular-nums" style={{ color: TONE_TEXT[scoreBand(score).tone] }}>
                            {score}
                            <span className="sr-only"> out of 100</span>
                          </span>
                        ) : (
                          <span className="w-9 text-right text-xl font-extrabold tabular-nums" style={{ color: count || !measured(sec.id) ? undefined : TONE_TEXT.good }}>
                            {count ? count : <span aria-hidden="true">{measured(sec.id) ? "✓" : "–"}</span>}
                          </span>
                        )}
                        <span aria-hidden="true" className="ec-arrow text-muted">→</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </section>

      {locked && (
        <div id="r-unlock" className="scroll-mt-6 space-y-4">
          {locked.top.length > 0 && (
            <section aria-labelledby="r-top-title" className="rounded-[24px] border border-line bg-white p-6 sm:p-8">
              <p className="ec-eyebrow">Action plan</p>
              <h2 id="r-top-title" className="mt-4 text-[clamp(1.7rem,1.35rem+1.1vw,2.3rem)] leading-[1.1] font-extrabold tracking-[-0.04em]">
                Fix these <span className="ec-hl">first</span>
              </h2>
              <ol className="mt-6 space-y-3">
                {locked.top.map((t, n) => (
                  <li key={t.title} className="flex gap-4 rounded-[18px] border border-[#ece4d2] bg-[#fffdf8] p-4 sm:p-5">
                    <span aria-hidden="true" className="grid size-9 flex-none place-items-center rounded-full bg-gold text-[15px] font-bold text-ink">
                      {n + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <h3 className="text-[18px] leading-snug font-bold wrap-anywhere">{t.title}</h3>
                        {/* The list is critical-first, so the first `critical` rows are the critical ones. */}
                        {n < critical && <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${SEVERITY_STYLE.Critical}`}>Critical</span>}
                      </div>
                      <p className="mt-1.5 text-[15px] leading-[1.6] text-muted">{t.why}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          )}
          <LeadGate scanId={scan.id} onOpen={onUnlock} brief={scan.brief} nameKnown={locked.nameKnown} />
        </div>
      )}

      {/* 2 Action plan (design 7B, warm cream): one row per category, "today" → the fix → "after". */}
      {!locked && problems.length > 0 && (
        <OutcomePlan
          rows={sections
            // Same fix list as "Time to fix" (not the "to check" items), so the row times add up to that total.
            .map((sec) => ({ id: sec.id, name: nameOf(sec.id, sec.label), items: problems.filter((i) => placeOf(i).section === sec.id) }))
            .filter((r) => r.items.length > 0)}
          total={timeLabel(fixTime)}
          onOpen={goTo}
          onHelp={() => openView("repair")}
        />
      )}

      {/* 3 Speed in detail: our own measured load (always there), plus Google's real-visitor data when we have it. */}
      {!locked && <SpeedSection scan={scan} />}

      {/* 4 Categories: one list. Each row opens to its problems; the open row gets a gold edge and a cream tint. */}
      {!locked && (
      <section aria-labelledby="r-cats-title" className="ec-reveal">
        <p data-r="label" className="ec-eyebrow">
          <span id="r-cats-title">Details by category</span>
        </p>
        <div className="mt-5 overflow-hidden rounded-[24px] border border-line bg-white">
          {sections.map((sec, n) => {
            const list = bySection[sec.id];
            const score = scoreOf(sec.id);
            const isOpen = open === sec.id;
            const passed = !measured(sec.id) ? [] : sec.subs.filter((sub) => !list.some((i) => placeOf(i).sub === sub));
            const name = nameOf(sec.id, sec.label);
            return (
              <section
                key={sec.id}
                id={`cat-${sec.id}`}
                aria-labelledby={`cat-${sec.id}-title`}
                className={`ec-cat relative scroll-mt-24 border-t border-line first:border-t-0 ${isOpen ? "is-open" : ""}`}
              >
                {/* The whole row toggles: the button's ::after covers it (heading > button keeps both meanings). */}
                <div className="relative grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 p-5 sm:gap-5 sm:p-6">
                  <span aria-hidden="true" className="font-mono text-xs text-muted">
                    {pad(n + 1)}
                  </span>
                  <div className="min-w-0">
                    <h2 id={`cat-${sec.id}-title`} className="text-lg font-bold tracking-[-0.02em] sm:text-xl">
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        aria-controls={`cat-${sec.id}-body`}
                        onClick={() => setOpen(isOpen ? null : sec.id)}
                        className="text-left after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:rounded-[inherit] focus-visible:after:shadow-[inset_0_0_0_2px_var(--color-ink)]"
                      >
                        {name}
                      </button>
                    </h2>
                    <p className="mt-0.5 text-[15px] text-muted">{sec.intro}</p>
                  </div>
                  <div className="flex items-center gap-3 sm:gap-4">
                    <span className="hidden rounded-full border border-line px-3 py-1 text-xs sm:inline">{list.length ? `${list.length} to improve` : measured(sec.id) ? "All clear" : "Not measured"}</span>
                    {score !== null ? (
                      <span className="text-2xl font-extrabold tracking-[-0.03em] tabular-nums" style={{ color: TONE_TEXT[scoreBand(score).tone] }}>
                        {score}
                        <span className="sr-only"> out of 100</span>
                      </span>
                    ) : (
                      <span aria-hidden="true" className="text-2xl font-extrabold tabular-nums" style={{ color: list.length || !measured(sec.id) ? undefined : TONE_TEXT.good }}>
                        {list.length || (measured(sec.id) ? "✓" : "–")}
                      </span>
                    )}
                    <span aria-hidden="true" className="grid size-9 flex-none place-items-center rounded-full border border-line bg-white">
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className={`transition-transform ${isOpen ? "rotate-180" : ""}`}>
                        <path d="m6 9 6 6 6-6" />
                      </svg>
                    </span>
                  </div>
                </div>
                {isOpen && (
                  <div id={`cat-${sec.id}-body`} className="space-y-3 px-5 pb-6 sm:px-6 sm:pl-[3.75rem]">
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
        </div>
      </section>

      )}

      {/* 5 Broken links: one card per link, with what the error means and where it was found. */}
      {broken.length > 0 && <BrokenLinks links={broken} site={scan.site} />}

      {/* 6 Your site's technology: what it's built with, versions, upgrades and why, and how big the site is. */}
      {!locked && <TechSection scan={scan} />}

      {/* 7 Get help: dark card with a soft gold glow, like the Encircle site's closing call to action.
          Text on #111: white headings, #c9c6cf body (10:1), gold label text (8:1). */}
      {hasProblems && (
        <section
          aria-labelledby="r-help-title"
          className="ec-reveal relative isolate overflow-hidden rounded-[28px] bg-[#111111] p-7 text-white shadow-[0_30px_60px_-30px_rgb(0_0_0/0.55)] sm:p-10 lg:px-12 lg:py-11"
        >
          {/* Gold glow top right and a faint dot grid fading in from the right. */}
          <span aria-hidden="true" className="pointer-events-none absolute -top-24 -right-24 -z-10 size-[380px] rounded-full bg-[radial-gradient(circle,rgb(237_168_0/0.28),transparent_68%)]" />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 -z-10 [mask-image:linear-gradient(to_left,#000,transparent_60%)] bg-[radial-gradient(circle,rgb(255_255_255/0.07)_1px,transparent_1.3px)] bg-[length:18px_18px]"
          />
          <div className="grid items-center gap-7 md:grid-cols-[minmax(0,1fr)_auto] md:gap-12">
            <div className="max-w-[620px]">
              <p className="inline-flex items-center gap-2 rounded-full border border-gold/45 bg-gold/10 px-3 py-1 text-[13px] font-medium text-gold">
                <span aria-hidden="true" className="size-1.5 rounded-full bg-gold" />
                Encircle website repair service
              </p>
              <h2 id="r-help-title" data-r="title" className="mt-4 text-[clamp(1.7rem,1.25rem+1.3vw,2.4rem)] leading-[1.1] font-extrabold tracking-[-0.035em] text-balance">
                Ready to turn this report into a faster, safer website?
              </h2>
              <p className="mt-3.5 text-[16px] leading-[1.65] text-[#c9c6cf]">
                Tell us about your site and we&apos;ll send a clear fix plan. Our team can fix the issues in this report, most important first, in about{" "}
                <strong className="font-semibold text-white">{timeLabel(fixTime).replace(/^approx\. /, "")}</strong> of work.
              </p>
            </div>
            <OrbitButton gold onClick={() => openView("repair")}>
              <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="4" width="18" height="17" rx="2" />
                <path d="M3 9h18M8 2v4M16 2v4" />
              </svg>
              Get a fix plan <span aria-hidden="true">→</span>
            </OrbitButton>
          </div>
        </section>
      )}
    </div>
  );
}

const SPEED_LABEL = { lcp: "Largest Contentful Paint", inp: "Interaction to Next Paint", cls: "Cumulative Layout Shift", fcp: "First Contentful Paint", ttfb: "Time to First Byte" };
const RATING = {
  good: ["Good", "#15803d", "good"],
  "needs-improvement": ["Needs improvement", "#9a5b00", "fair"],
  poor: ["Poor", "#c4161c", "poor"],
} as const;

function SpeedBox({ k, m }: { k: keyof typeof SPEED_LABEL; m: RealSpeedMetric }) {
  const value = k === "cls" ? m.p75.toFixed(2) : m.p75 >= 1000 ? `${(m.p75 / 1000).toFixed(1)} s` : `${Math.round(m.p75)} ms`;
  const [label, color, tone] = RATING[m.rating];
  return (
    <li className="rounded-[16px] border border-line bg-[#fffdf8] p-4">
      <p className="text-xs text-muted">{SPEED_LABEL[k]}</p>
      <p className="mt-2 text-2xl font-extrabold tracking-[-0.03em] tabular-nums">{value}</p>
      <Meter value={tone === "good" ? 100 : tone === "fair" ? 60 : 25} tone={tone} className="mt-3" />
      <p className="mt-2 text-xs font-semibold" style={{ color }}>
        {label}
      </p>
    </li>
  );
}

/** Lab tile: one value rated with Google's good / poor limits. */
type LabMetric = { key: string; hint: string; good: number; poor: number; fmt: (v: number) => string };

/** Google's Lighthouse metrics (mobile) with Lighthouse's own good / poor limits. */
const GOOGLE_LAB: (LabMetric & { key: "lcp" | "fcp" | "tbt" | "cls" | "si" })[] = [
  { key: "lcp", hint: "When the main content appears", good: 2500, poor: 4000, fmt: (v) => `${(v / 1000).toFixed(1)} s` },
  { key: "fcp", hint: "When anything first appears", good: 1800, poor: 3000, fmt: (v) => `${(v / 1000).toFixed(1)} s` },
  { key: "tbt", hint: "How long the page is frozen", good: 200, poor: 600, fmt: (v) => `${Math.round(v)} ms` },
  { key: "si", hint: "How fast the page fills in", good: 3400, poor: 5800, fmt: (v) => `${(v / 1000).toFixed(1)} s` },
  { key: "cls", hint: "How much the page jumps", good: 0.1, poor: 0.25, fmt: (v) => v.toFixed(2) },
];

function LabBox({ v, value }: { v: LabMetric; value: number }) {
  const rating = value <= v.good ? "good" : value <= v.poor ? "needs-improvement" : "poor";
  const [label, color, tone] = RATING[rating];
  return (
    <li className="rounded-[16px] border border-line bg-[#fffdf8] p-4">
      <p className="text-xs text-muted">{v.hint}</p>
      <p className="mt-2 text-2xl font-extrabold tracking-[-0.03em] tabular-nums">{v.fmt(value)}</p>
      <Meter value={tone === "good" ? 100 : tone === "fair" ? 60 : 25} tone={tone} className="mt-3" />
      <p className="mt-2 flex justify-between gap-2 text-xs">
        <span className="font-semibold" style={{ color }}>
          {label}
        </span>
        <span className="font-mono text-muted">{v.key.toUpperCase()}</span>
      </p>
    </li>
  );
}

/**
 * Speed: what we measured loading each page in our own browser (median across pages), which every
 * scan has. Google's real-visitor data (Chrome UX Report) is added on top only when it came back:
 * without GOOGLE_API_KEY the keyless PageSpeed quota usually runs out, so we don't show an
 * "unavailable" box on every report.
 */
function SpeedSection({ scan }: { scan: PublicScan }) {
  const speed = scan.publicData?.realSpeed;
  const pages = scan.pages.filter((p) => p.vitals);
  const lab = VITALS.map((v) => ({ v, value: median(pages.map((p) => p.vitals?.[v.key]).filter((x): x is number => typeof x === "number")) })).filter(
    (x): x is { v: (typeof VITALS)[number]; value: number } => x.value !== undefined,
  );
  const real = speed?.status === "ok" && speed.metrics ? speed : null;
  const g = scan.publicData?.lab;
  const google = g?.status === "ok" && g.metrics ? GOOGLE_LAB.flatMap((v) => (typeof g.metrics?.[v.key] === "number" ? [{ v, value: g.metrics[v.key]! }] : [])) : [];
  if (!lab.length && !real && !google.length) return null;
  const scoreTone = g?.score === undefined ? null : g.score >= 90 ? TONE_TEXT.good : g.score >= 50 ? TONE_TEXT.fair : TONE_TEXT.poor;

  return (
    <section aria-labelledby="r-speed-title" className="ec-reveal rounded-[24px] border border-line bg-white p-6 sm:p-8">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="r-speed-title" data-r="title" className="text-[clamp(1.4rem,1.2rem+0.6vw,1.75rem)] font-extrabold tracking-[-0.03em]">
          Speed in detail
        </h2>
        {real?.passesCoreWebVitals !== undefined && (
          <p className="text-sm">
            Core Web Vitals assessment:{" "}
            <strong className={`rounded-full px-2.5 py-0.5 text-xs font-semibold text-white ${real.passesCoreWebVitals ? "bg-[#15803d]" : "bg-[#c4161c]"}`}>
              {real.passesCoreWebVitals ? "Passed" : "Failed"}
            </strong>
          </p>
        )}
      </div>

      {real && (
        <>
          <h3 className="mt-4 font-semibold">What real visitors experience</h3>
          <p className="mt-1 text-sm text-muted">
            Google&apos;s Chrome User Experience Report: real Chrome users on phones over the last 28 days
            {real.scope === "site" ? ", whole website" : ", this page"}. Google uses these in search rankings.
          </p>
          <ul className="mt-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {(["lcp", "inp", "cls", "fcp", "ttfb"] as const).map((k) => {
              const m = real.metrics?.[k];
              return m ? <SpeedBox key={k} k={k} m={m} /> : null;
            })}
          </ul>
        </>
      )}

      {/* Google PageSpeed Insights (Lighthouse): the same numbers as pagespeed.web.dev, mobile. */}
      {google.length > 0 && (
        <>
          <div className={`flex flex-wrap items-baseline justify-between gap-3 ${real ? "mt-8" : "mt-4"}`}>
            <h3 className="font-semibold">Google PageSpeed test (mobile)</h3>
            {g?.score !== undefined && (
              <p className="text-sm">
                Performance score{" "}
                <strong className="text-lg font-extrabold tabular-nums" style={{ color: scoreTone ?? undefined }}>
                  {g.score}
                </strong>
                <span className="text-muted">/100</span>
              </p>
            )}
          </div>
          <p className="mt-1 text-sm text-muted">
            Google Lighthouse loading {shortUrl(scan.url, scan.site).text === "/" ? "your home page" : "the page you entered"} on a mid-range phone over a slow 4G connection, the same test as PageSpeed Insights{g?.lighthouseVersion ? ` (Lighthouse ${g.lighthouseVersion})` : ""}.
          </p>
          {/* Two per row on phones; an odd last tile takes the full row. */}
          <ul className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-5 [&>li:last-child:nth-child(odd)]:col-span-2 lg:[&>li:last-child:nth-child(odd)]:col-span-1">
            {google.map(({ v, value }) => (
              <LabBox key={v.key} v={v} value={value} />
            ))}
          </ul>
        </>
      )}

      {/* Only when Google's test isn't available (no GOOGLE_API_KEY, or Google's quota ran out). */}
      {!google.length && lab.length > 0 && (
        <>
          <h3 className={`font-semibold ${real ? "mt-8" : "mt-4"}`}>How fast your pages loaded during the scan</h3>
          <p className="mt-1 text-sm text-muted">
            Middle value across the {plural(pages.length, "page")} we checked, on a fast connection. Visitors on slower phones and networks will usually wait longer.
          </p>
          <ul className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {lab.map(({ v, value }) => (
              <LabBox key={v.key} v={v} value={value} />
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/** What a link's HTTP status means to a site owner, and how serious it looks. */
function statusInfo(status: string): { label: string; cls: string } {
  const n = Number(status);
  if (n === 404 || n === 410) return { label: "Page not found", cls: "bg-[#fde6df] text-[#a2391d]" };
  if (n >= 500) return { label: "Server error", cls: "bg-[#fde6df] text-[#a2391d]" };
  if (n === 401 || n === 403) return { label: "Access blocked", cls: "bg-[#fff1cc] text-[#8d6500]" };
  return { label: "Didn't load", cls: "bg-[#fff1cc] text-[#8d6500]" };
}

/** A URL shown short: the path for this site's own pages, host + path for other sites. */
function shortUrl(raw: string, site: string): { text: string; external: boolean } {
  try {
    const u = new URL(raw);
    const host = u.hostname.replace(/^www\./, "");
    const own = host === site.replace(/^www\./, "");
    const path = decodeURI(u.pathname + u.search) || "/";
    return { text: own ? path : `${host}${path === "/" ? "" : path}`, external: !own };
  } catch {
    return { text: raw, external: false };
  }
}

const BROKEN_SHOWN = 6;

/**
 * Broken links, in the warm cream style of the action plan: each link is a card with its status in
 * plain words, the short path (full address on hover and for screen readers), and the pages it is on.
 * Long lists show the first few with a button for the rest.
 */
function BrokenLinks({ links, site }: { links: { url: string; status: string; foundOn: string[] }[]; site: string }) {
  const [all, setAll] = useState(false);
  const list = all ? links.slice(0, 50) : links.slice(0, BROKEN_SHOWN);
  return (
    <section aria-labelledby="r-links-title" className="ec-reveal rounded-[28px] border border-[#ebe6da] bg-white p-5 sm:p-8 lg:p-10">
      <p className="ec-eyebrow">Broken links</p>
      <div className="mt-4 flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
        <h2 id="r-links-title" data-r="title" className="text-[clamp(1.6rem,1.3rem+1vw,2.25rem)] leading-[1.05] font-extrabold tracking-[-0.04em]">
          {links.length === 1 ? (
            <>
              1 link leads <span className="ec-hl">nowhere</span>
            </>
          ) : (
            <>
              {links.length} links lead <span className="ec-hl">nowhere</span>
            </>
          )}
        </h2>
        <p className="max-w-[460px] text-[15px] text-muted">
          {links.length === 1 ? "Visitors who click this land on an error page, and search engines see a less cared-for site. It is usually a quick fix: update the link or add a redirect." : "Visitors who click these land on an error page, and search engines see a less cared-for site. Each one is usually a quick fix: update the link or add a redirect."}
        </p>
      </div>

      <ul className="mt-7 space-y-3">
        {list.map((b) => {
          const info = statusInfo(b.status);
          const link = shortUrl(b.url, site);
          const pages = [...new Set(b.foundOn)];
          return (
            <li key={b.url} className="grid gap-4 rounded-[18px] border border-[#ebe6da] bg-[#fffaf0] p-5 md:grid-cols-[minmax(0,1fr)_minmax(0,300px)] md:items-center md:gap-8">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${info.cls}`}>{info.label}</span>
                  <span className="font-mono text-[11px] font-semibold tracking-[0.08em] text-muted">
                    {/^\d+$/.test(b.status) ? `HTTP ${b.status}` : "NO RESPONSE"}
                  </span>
                  {link.external && <span className="font-mono text-[11px] tracking-[0.08em] text-muted uppercase">Other site</span>}
                </p>
                <a
                  href={b.url}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  title={b.url}
                  className="mt-2.5 block text-[16px] leading-snug font-semibold wrap-anywhere text-ink underline decoration-[#e6d7ad] decoration-2 underline-offset-4 hover:decoration-gold"
                >
                  <span className="sr-only">Broken link: {b.url}. Shown as </span>
                  {link.text}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              </div>
              <div className="min-w-0 border-t border-[#ebe6da] pt-3 md:border-t-0 md:border-l md:pt-0 md:pl-6">
                <p className="font-mono text-[11px] font-semibold tracking-[0.1em] text-muted uppercase">Found on {plural(pages.length, "page")}</p>
                <ul className="mt-1.5 space-y-1">
                  {pages.slice(0, 3).map((pg) => (
                    <li key={pg} className="truncate text-sm" title={pg}>
                      {shortUrl(pg, site).text === "/" ? "Home page" : shortUrl(pg, site).text}
                    </li>
                  ))}
                  {pages.length > 3 && <li className="text-sm text-muted">+ {pages.length - 3} more</li>}
                </ul>
              </div>
            </li>
          );
        })}
      </ul>

      {links.length > BROKEN_SHOWN && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted">
            {all ? `Showing ${Math.min(links.length, 50)} of ${links.length}.` : `Showing ${BROKEN_SHOWN} of ${links.length}.`}
          </p>
          <button type="button" onClick={() => setAll((v) => !v)} aria-expanded={all} className="btn rounded-full border border-line bg-white px-5 font-btn hover:border-ink">
            {all ? "Show fewer" : `Show all ${links.length}`}
          </button>
        </div>
      )}
    </section>
  );
}

/** One problem: title and severity; opens to why it matters, how to fix (team only), detail and pages. */
function IssueRow({ issue, fix }: { issue: GroupedIssue; fix?: string }) {
  const sev = severityOf(issue);
  return (
    <details className="group rounded-[14px] border border-line bg-white open:shadow-[0_14px_30px_-24px_rgb(60_40_0/0.5)]">
      <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3.5 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1 font-semibold">{plainTitle(issue.ruleId, issue.title)}</span>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${SEVERITY_STYLE[sev]}`}>{sev}</span>
        <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="text-muted transition-transform group-open:rotate-180">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </summary>
      <div className="space-y-3 border-t border-[#f1ece1] px-4 py-4 text-sm">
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

/** The total time as one big number and its unit, rounded like timeLabel(): "20 min", "4 h", "3 days". */
function bigTime(lo: number): [string, string] {
  if (lo < 1) {
    const m = Math.max(10, Math.round((lo * 60) / 5) * 5);
    return m >= 60 ? ["1", "h"] : [String(m), "min"];
  }
  if (lo < 18) return [String(Math.max(1, Math.round(lo))), "h"];
  return [String(Math.round(lo / 9)), "days"];
}

function ClockIcon({ className = "" }: { className?: string }) {
  return (
    <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" className={className}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}

/** Highlighted time for one fix ("15 min", "1 h"): one number, like the main total. Ink on pale gold: 13:1. */
function TimeChip({ effort, className = "" }: { effort: Effort; className?: string }) {
  return (
    <span className={`inline-flex flex-none items-center gap-1 rounded-full bg-[#fde7a6] px-2.5 py-0.5 font-mono text-[11.5px] font-semibold whitespace-nowrap text-ink ${className}`}>
      <ClockIcon />
      <span className="sr-only">Time to fix: </span>
      {effortTime(effort)}
    </span>
  );
}

/** From here up we don't promise an exact score: some checks depend on the site's hosting, plugins
 *  or content, so a re-scan after the fixes may land anywhere between 95 and 100. */
const TOP_SCORE = 95;
const upTo = (n: number) => (n >= TOP_SCORE ? `${TOP_SCORE}–100` : String(n));

/**
 * Score climb: hours of work along the bottom, health score up the side. The line steps up as each
 * fix is done (best points-per-hour first). Below it, the "runway": one block per fix, as wide as its time,
 * gold when it raises the score. The chart is decorative; the caption says the same thing in words.
 */
function ScoreClimb({ climb }: { climb: Climb }) {
  const { steps, start, best, bestAt, totalHours } = climb;
  if (!steps.length || totalHours <= 0) return null;
  const lift = best > start;
  // Score axis from just below the start to 100, so small gains are still visible.
  const yMin = Math.max(0, Math.floor((start - Math.max(4, (100 - start) * 0.4)) / 2) * 2);
  const W = 100;
  const H = 100;
  const x = (h: number) => (h / totalHours) * W;
  const y = (v: number) => H - ((v - yMin) / (100 - yMin)) * H;
  let line = `M0 ${y(start)}`;
  let prev = start;
  const dots: { left: number; top: number; gain: number }[] = [];
  for (const st of steps) {
    line += ` H${x(st.at)} V${y(st.score)}`;
    if (st.score > prev) dots.push({ left: x(st.at), top: y(st.score), gain: st.score - prev });
    prev = st.score;
  }
  const area = `${line} H${W} V${H} H0 Z`;
  const firstHour = [...steps].reverse().find((st) => st.at <= 1)?.score ?? start;

  return (
    <figure className="ec-card ec-climb flex flex-col rounded-[20px] bg-white p-5 sm:p-6">
      <figcaption>
        <p className="font-mono text-[11px] tracking-[0.1em] text-muted uppercase">Score climb</p>
        <p className="mt-2 text-[clamp(1.15rem,1rem+0.5vw,1.4rem)] leading-snug font-bold tracking-[-0.02em]">
          {lift ? (
            <>
              <span className="rounded-md bg-[#fde7a6] px-1.5">{shortTime(bestAt)} of work</span> takes you from {start} to {upTo(best)}.
            </>
          ) : (
            <>Your health score is already at its best. These fixes improve search and the visitor journey.</>
          )}
        </p>
        {lift && (
          <p className="mt-1 text-sm text-muted">
            {/* Only when the first hour stops short of the 95–100 range, so it doesn't repeat the total. */}
            {firstHour > start && firstHour < TOP_SCORE && bestAt > 1 ? `The first hour alone gets you to ${firstHour}. ` : ""}
            {/* Explains why this time is shorter than "Time to fix": the rest don't change the health score. */}
            {totalHours - bestAt > 0.05 && `The other ${shortTime(totalHours - bestAt)} of fixes improve search and the visitor journey, which the health score doesn't count.`}
          </p>
        )}
      </figcaption>

      {lift && (
        <div aria-hidden="true" className="relative mt-10 ml-8 min-h-[150px] flex-1 sm:min-h-[170px]">
          {/* Score labels: where you are, and where you can get to. */}
          <span className="absolute -left-8 font-mono text-[11px] text-muted" style={{ top: `calc(${y(best)}% - 8px)` }}>
            {best >= TOP_SCORE ? `${TOP_SCORE}+` : best}
          </span>
          <span className="absolute -left-8 font-mono text-[11px] text-muted" style={{ top: `calc(${y(start)}% - 8px)` }}>
            {start}
          </span>
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="ec-climb-svg absolute inset-0 size-full overflow-visible">
            <defs>
              <linearGradient id="ec-climb-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#eda800" stopOpacity="0.32" />
                <stop offset="1" stopColor="#eda800" stopOpacity="0" />
              </linearGradient>
            </defs>
            {[0.25, 0.5, 0.75].map((f) => (
              <line key={f} x1="0" x2={W} y1={H * f} y2={H * f} stroke="#f1ece1" strokeWidth="1" vectorEffect="non-scaling-stroke" />
            ))}
            <path d={area} fill="url(#ec-climb-fill)" />
            <path d={line} fill="none" stroke="#1f1d26" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            <line x1={x(bestAt)} x2={x(bestAt)} y1={y(best)} y2={H} stroke="#b88400" strokeWidth="1" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
          </svg>
          {/* Dots are HTML so they stay round when the chart stretches. */}
          {dots.map((d, n) => (
            <span
              key={n}
              className="ec-climb-dot absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-gold shadow-[0_0_0_1px_#b88400]"
              style={{ left: `${d.left}%`, top: `${d.top}%`, animationDelay: `${0.6 + n * 0.08}s` }}
            />
          ))}
          <span
            className="absolute -translate-x-1/2 rounded-full bg-ink px-2 py-0.5 font-mono text-[10.5px] whitespace-nowrap text-white"
            style={{ left: `clamp(40px, ${x(bestAt)}%, calc(100% - 40px))`, top: `calc(${y(best)}% - 30px)` }}
          >
            {best >= TOP_SCORE ? `${TOP_SCORE}+` : best} at {shortTime(bestAt)}
          </span>
        </div>
      )}

      {/* Runway: one block per fix, width = its time. Gold blocks raise the score. */}
      <div aria-hidden="true" className={`flex h-2.5 gap-[3px] ${lift ? "mt-4 ml-8" : "mt-6"}`}>
        {steps.map((st, n) => (
          <span key={n} className={`rounded-full ${climb.gain.get(st.issue.id) ? "bg-gold" : "bg-[#e9e2d2]"}`} style={{ flexGrow: st.hours, flexBasis: 0 }} />
        ))}
      </div>
      <div aria-hidden="true" className={`mt-1.5 flex justify-between font-mono text-[11px] text-muted ${lift ? "ml-8" : ""}`}>
        <span>0 h</span>
        <span>{shortTime(totalHours)}</span>
      </div>
      <p className="mt-auto pt-4 text-xs text-muted">
        Fixes in order of score gained per hour. Gold fixes raise the health score; the rest improve search and the visitor journey. Times are estimates.
      </p>
    </figure>
  );
}

/** What each category's fixes achieve, in the visitor's words: the fix card title and the "after" box. */
const OUTCOME: Record<SectionId, { title: string; after: string }> = {
  performance: { title: "Stop visitors leaving", after: "Pages load faster, so visitors stay and act instead of giving up and going elsewhere." },
  links: { title: "Fix the dead ends", after: "Every link and file loads, so visitors and Google never hit a missing page." },
  accessibility: { title: "Work for everyone", after: "Keyboard, screen reader and voice users can use every page, in line with WCAG 2.2 AA." },
  seo: { title: "Get found on Google", after: "Search engines read every page clearly and show it well in results." },
  security: { title: "Keep customer data safe", after: "Logins and form details are protected, and browsers block scripts you didn't approve." },
  mobile: { title: "Easy to use", after: "Text is easy to read, buttons are easy to tap, and no script errors break the journey." },
  platform: { title: "Stay up to date", after: "Your platform is current and supported, with its known problems closed." },
};

/** "2 h 50 min", "40 min", "3 h": the plan shows exact-looking times, rounded to 5 minutes. */
function hm(hours: number): string {
  const total = Math.max(5, Math.round((hours * 60) / 5) * 5);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h ? (m ? `${h} h ${m} min` : `${h} h`) : `${m} min`;
}

/** Arrow between the boxes: points right on wide screens, down when the row stacks. */
function FlowArrow() {
  return (
    <span aria-hidden="true" className="grid place-items-center py-1 text-ink lg:py-0">
      <svg width="22" height="12" viewBox="0 0 22 12" className="rotate-90 lg:rotate-0">
        <path d="M0 6h19M14 1l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.8" />
      </svg>
    </span>
  );
}

const PLAN_GRID = "lg:grid-cols-[minmax(0,1fr)_30px_250px_30px_minmax(0,1fr)]";
const MAX_PLAN_ROWS = 4;

/**
 * Action plan, design 7B "Today vs after" in the warm cream colours. Rows: the categories with
 * problems, most critical first. "Today" is what the top problems cost the visitor (from guidance),
 * the gold card is the fix (jumps to its category), "after" is the outcome. Ends with the repair-plan button.
 */
function OutcomePlan({
  rows,
  total,
  onOpen,
  onHelp,
}: {
  rows: { id: SectionId; name: string; items: GroupedIssue[] }[];
  /** The same words as the hero's "Time to fix", so the page shows one total. */
  total: string;
  onOpen: (id: SectionId) => void;
  onHelp: () => void;
}) {
  const ranked = rows
    .map((r) => ({ ...r, critical: r.items.filter((i) => severityOf(i) === "Critical").length, hours: hoursFor(r.items)[0] }))
    .sort((a, b) => b.critical - a.critical || b.hours - a.hours);
  const shown = ranked.slice(0, MAX_PLAN_ROWS);
  const rest = ranked.slice(MAX_PLAN_ROWS).reduce((n, r) => n + r.items.length, 0);
  // "Today": what the most serious problem costs the visitor.
  const today = (items: GroupedIssue[]) => guidanceFor(items[0].ruleId, items[0].category).consequence;

  return (
    <section aria-labelledby="r-plan-title" className="ec-reveal rounded-[28px] border border-[#ebe6da] bg-white p-5 sm:p-8 lg:p-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-[680px]">
          <p data-r="label" className="ec-eyebrow">
            Action plan
          </p>
          <h2 id="r-plan-title" data-r="title" className="mt-4 text-[clamp(1.8rem,1.3rem+1.6vw,2.75rem)] leading-[1.03] font-extrabold tracking-[-0.045em] text-balance">
            Where you are, and where you <span className="ec-hl">could be</span>
          </h2>
          <p className="mt-3 text-[16px] text-muted">
            {plural(shown.length, "change")}, {total} of work in all.
          </p>
        </div>
      </div>

      {/* Column labels (wide screens only; on phones each box carries its own label). */}
      <div aria-hidden="true" className={`mt-8 hidden pb-3 font-mono text-[11px] font-semibold tracking-[0.12em] lg:grid ${PLAN_GRID}`}>
        <span className="text-[#a2391d]">TODAY</span>
        <span />
        <span className="text-center text-muted">THE FIX</span>
        <span />
        <span className="text-[#116632]">AFTER</span>
      </div>

      <ol data-stagger className="mt-6 space-y-6 lg:mt-0 lg:space-y-3.5">
        {shown.map((r, n) => (
          <li key={r.id} className={`grid items-stretch ${PLAN_GRID}`}>
            <div className="rounded-[18px] border border-[#ebe6da] bg-[#fffaf0] px-6 py-5">
              <p className="font-mono text-[11px] font-semibold tracking-[0.12em] text-[#a2391d] lg:sr-only">TODAY</p>
              <p className="mt-2 text-[15px] leading-[1.6] lg:mt-0">{today(r.items)}</p>
            </div>
            <FlowArrow />
            <button
              type="button"
              onClick={() => onOpen(r.id)}
              className="ec-lift flex flex-col justify-between gap-3.5 rounded-[18px] bg-[#f1e2b8] px-[22px] py-5 text-left text-[#0f0f10]"
            >
              <span>
                <span className="block font-mono text-[11px] font-semibold tracking-[0.12em] text-[#1f1d26] uppercase">
                  {pad(n + 1)} · {r.name}
                </span>
                <span className="mt-2 block text-[22px] leading-[1.1] font-extrabold tracking-[-0.03em]">{OUTCOME[r.id].title}</span>
              </span>
              <span className="flex items-baseline justify-between gap-3">
                <span className="text-[22px] font-extrabold tracking-[-0.03em] text-gold-text">
                  <span className="sr-only">Time to fix: </span>
                  {hm(r.hours)}
                </span>
                <span className="text-xs text-[#1f1d26]">
                  {plural(r.items.length, "fix", "fixes")} <span aria-hidden="true">→</span>
                </span>
              </span>
            </button>
            <FlowArrow />
            <div className="rounded-[18px] border border-[#ebe6da] bg-[#fff6dc] px-6 py-5">
              <p className="font-mono text-[11px] font-semibold tracking-[0.12em] text-[#116632] lg:sr-only">AFTER</p>
              <p className="mt-2 text-[15px] leading-[1.6] lg:mt-0">{OUTCOME[r.id].after}</p>
            </div>
          </li>
        ))}
      </ol>

      <div className="mt-7 flex flex-wrap items-center justify-between gap-4 border-t border-[#f1ece1] pt-6">
        <p className="text-sm text-muted">
          {rest > 0 ? `Plus ${plural(rest, "smaller fix", "smaller fixes")} in the categories below. ` : ""}Times are estimates.
        </p>
        <OrbitButton gold onClick={onHelp}>
          Get to &ldquo;after&rdquo; <span aria-hidden="true">→</span>
        </OrbitButton>
      </div>
    </section>
  );
}

const TECH_BADGE: Record<TechInfo["status"], { label: string; cls: string }> = {
  unsupported: { label: "Upgrade needed", cls: "bg-[#c4161c] text-white" },
  update: { label: "Update available", cls: "bg-[#fde7a6] text-ink" },
  current: { label: "Up to date", cls: "bg-[#e3f6ea] text-[#116632]" },
  hidden: { label: "Version hidden", cls: "border border-line bg-white text-muted" },
  unknown: { label: "Not checked", cls: "border border-line bg-white text-muted" },
  managed: { label: "Managed for you", cls: "bg-[#e3f6ea] text-[#116632]" },
};

/** Technology, versions and upgrades, next to the site's size. Replaces the old "How we tested" box
 *  (its key facts stay as one line at the bottom). */
function TechSection({ scan }: { scan: PublicScan }) {
  const data = scan.publicData;
  const tech = (data?.techInfo ?? (data?.tech ?? []).map((name): TechInfo => ({ name, status: "unknown" }))).slice().sort(byUrgency);
  const toUpgrade = tech.filter((t) => t.status === "update" || t.status === "unsupported");
  const total = data?.sitemap?.found ? data.sitemap.pages : undefined;
  const checked = scan.summary?.pagesScanned ?? 0;
  const updated = data?.sitemap?.lastModified ? new Date(data.sitemap.lastModified).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : null;

  return (
    <section aria-labelledby="r-tech-title" className="ec-reveal ec-sec-light rounded-[28px] p-5 sm:p-8 lg:p-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p data-r="label" className="ec-eyebrow">
            Under the hood
          </p>
          <h2 id="r-tech-title" data-r="title" className="mt-4 text-[clamp(1.8rem,1.3rem+1.4vw,2.5rem)] leading-[1.05] font-extrabold tracking-[-0.04em]">
            What your site is <span className="ec-hl">built with</span>
          </h2>
          <p className="mt-2 text-muted">
            {tech.length === 0
              ? "We couldn't recognise the technology. It may be custom-built."
              : toUpgrade.length
                ? `${plural(tech.length, "technology", "technologies")} found. ${plural(toUpgrade.length, "needs", "need")} an upgrade.`
                : `${plural(tech.length, "technology", "technologies")} found. Nothing needs an upgrade.`}
          </p>
        </div>
      </div>

      <div className="mt-7 grid gap-4 lg:grid-cols-[minmax(0,4fr)_minmax(0,9fr)]">
        {/* Site size: total pages from the sitemap, and how many this scan read. */}
        <div className="ec-card flex flex-col gap-5 self-start rounded-[20px] bg-white p-6">
          <div>
            <p className="font-mono text-[11px] tracking-[0.1em] text-muted uppercase">Pages on the site</p>
            <p className="mt-1 text-[56px] leading-none font-extrabold tracking-[-0.05em] tabular-nums">{total !== undefined ? total.toLocaleString("en-US") : "?"}</p>
            <p className="mt-2 text-sm text-muted">
              {total !== undefined ? `Listed in the sitemap${updated ? `, last updated ${updated}` : ""}.` : data?.sitemap ? "No sitemap found, so search engines find new pages more slowly." : "We couldn't check the sitemap."}
            </p>
          </div>
          <div className="border-t border-dashed border-line pt-5">
            <p className="font-mono text-[11px] tracking-[0.1em] text-muted uppercase">Checked in this scan</p>
            <p className="mt-1 flex items-baseline gap-1.5">
              <span className="text-[34px] leading-none font-extrabold tracking-[-0.04em] tabular-nums">{checked}</span>
              {total !== undefined && total > 0 && <span className="text-sm text-muted">of {total.toLocaleString("en-US")}</span>}
            </p>
            {total !== undefined && total > checked && (
              <Meter value={Math.max(2, Math.round((checked / total) * 100))} tone="fair" className="mt-3" />
            )}
          </div>
        </div>

        {/* Technology list: needs-attention first. Each row says what it is, the version move, and why. */}
        {tech.length > 0 && (
          <ul aria-label="Technology used on the site" className="ec-card divide-y divide-[#f1ece1] rounded-[20px] bg-white">
            {tech.map((t) => {
              const effort = upgradeEffort(t);
              const attention = t.status === "update" || t.status === "unsupported";
              return (
                <li key={t.name} className={`relative grid gap-x-5 gap-y-2 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:p-5 ${attention ? "ec-tech-alert" : ""}`}>
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <span className="font-bold">{t.name}</span>
                      <span className="font-mono text-[10.5px] tracking-[0.08em] text-muted uppercase">{roleOf(t.name)}</span>
                    </p>
                    <p className="mt-1 text-sm leading-relaxed text-muted">{whyOf(t)}</p>
                    {t.status !== "current" && t.status !== "managed" && <p className="mt-1 text-sm leading-relaxed">{STATUS_NOTE[t.status]}</p>}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 sm:flex-col sm:items-end sm:justify-center">
                    {/* Version move: "6.4.2 → 6.7.1". */}
                    {t.version ? (
                      <p className="font-mono text-sm whitespace-nowrap">
                        <span className={attention ? "text-muted line-through decoration-1" : ""}>{t.version}</span>
                        {t.better && (
                          <>
                            <span aria-hidden="true" className="mx-1.5 text-muted">→</span>
                            <span className="sr-only"> upgrade to </span>
                            <strong className="font-semibold">{t.better}</strong>
                          </>
                        )}
                      </p>
                    ) : (
                      t.status !== "managed" && <p className="font-mono text-sm text-muted">Version not shown</p>
                    )}
                    <span className="flex flex-wrap items-center gap-1.5">
                      {effort && <TimeChip effort={effort} />}
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${TECH_BADGE[t.status].cls}`}>{TECH_BADGE[t.status].label}</span>
                    </span>
                    {t.newest && t.newest !== t.better && t.newest !== t.version && <p className="font-mono text-[11px] text-muted">Newest: {t.newest}</p>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* What used to be "How we tested", in one line. */}
      <p className="mt-6 text-xs leading-relaxed text-muted">
        <strong className="text-ink">How we tested:</strong> accessibility with axe-core (the engine inside Google Lighthouse) against WCAG 2.2 AA in a real browser on{" "}
        {scan.viewports.join(" and ")}; SEO with Lighthouse&apos;s checks; real-visitor speed from Google&apos;s Chrome User Experience Report; security with passive checks only.
        Versions are compared with the public release lists at endoflife.date. Upgrade times are estimates.
      </p>
    </section>
  );
}
