"use client";

// Results by category: one tab per section of Encircle's checklist (src/lib/sections.ts).
// Inside a tab the sub-categories are listed down the side; the picked one opens
// on the right. Every problem is labelled Error / Warning / Check by hand.
// One layout for every platform; the Platform tab only appears when one is detected.
import { useMemo, useRef, useState } from "react";
import type { PublicScan } from "@/lib/types";
import type { GroupedIssue } from "@/lib/group";
import { scoreBand } from "@/lib/scoring";
import { placeOf, PLATFORMS, SECTIONS, type ReportSection, type SectionId } from "@/lib/sections";
import { ElementReport, SHOWN } from "./ElementReport";
import { buildElementReport } from "@/lib/element-report";
import Link from "next/link";
import { FixList } from "./FixList";
import { hoursFor, timeLabel } from "@/lib/roadmap";
import { ICONS } from "./icons";

/** Icon for each category card (names from the shared icon set). */
const SECTION_ICON: Record<string, string> = {
  performance: "speed",
  links: "link",
  accessibility: "people",
  seo: "search",
  security: "shield",
  mobile: "phone",
  platform: "layers",
};
import { median, VITALS } from "./HealthPanels";
import { techOf } from "./SiteInfo";
import { TabPanel } from "./Tabs";

type Kind = "all" | "error" | "warning" | "review";
const KINDS: { id: Kind; label: string }[] = [
  { id: "all", label: "All" },
  { id: "error", label: "Errors" },
  { id: "warning", label: "Warnings" },
  { id: "review", label: "Check by hand" },
];
// Journey concerns ("observed") are never scored, so they filter with warnings.
const kindOf = (i: GroupedIssue): Exclude<Kind, "all"> => (i.source === "automated" ? "error" : i.source === "needs-review" ? "review" : "warning");

/** Score ring colours: green, gold, orange by score band; red when a category has errors. */
const RING = { good: "#1f7a4d", fair: "#e9a100", poor: "#c2410c", bad: "#c4161c" };

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Sections shown for this scan: no SEO on scans made before SEO checks; Platform only when one is detected. */
export function sectionsFor(scan: PublicScan) {
  const platform = techOf(scan.publicData).find((t) => PLATFORMS.includes(t.name));
  // The preview has no page details, so the SEO score also counts.
  const hasSeo = scan.summary?.scores?.seo !== undefined || scan.pages.some((p) => p.seo);
  return { platform, sections: SECTIONS.filter((s) => (s.id !== "seo" || hasSeo) && (s.id !== "platform" || platform)) };
}

/** Problems per category, as the category tabs count them. Also used by the orbit chips in "Your result". */
export function useSectionCounts(scan: PublicScan, issues: GroupedIssue[]) {
  const { sections, platform } = sectionsFor(scan);
  const bySection = useMemo(() => {
    const out = {} as Record<SectionId, GroupedIssue[]>;
    for (const s of SECTIONS) out[s.id] = [];
    for (const i of issues) out[placeOf(i).section]?.push(i);
    return out;
  }, [issues]);
  // Accessibility shows the element report, so its counts come from there (one per problem
  // shown), not from the issue list; otherwise the tab and the panel would disagree.
  const a11yCount = useMemo(() => {
    const ids = new Set<string>(SHOWN.map((g) => g.id));
    return buildElementReport(scan.pages.filter((p) => !p.error)).rows.filter((r) => ids.has(r.category)).length;
  }, [scan.pages]);
  /** Errors and total problems for a category, as its panel shows them. */
  const countsOf = (id: SectionId) => {
    if (id === "accessibility") return { errs: a11yCount, total: a11yCount };
    const mine = bySection[id];
    return { errs: mine.filter((x) => x.source === "automated").length, total: mine.length };
  };
  const nameOf = (sec: ReportSection) => (sec.id === "platform" && platform ? platform.name : sec.id === "links" ? "Broken links" : sec.label);
  return { sections, platform, bySection, countsOf, nameOf };
}

/** Category icon path for a section (shared icon set). */
export const sectionIconOf = (id: string) => ICONS[SECTION_ICON[id] ?? "list"];

/** open: start on this section and sub-category (e.g. from "Show me where" or an orbit chip). */
export function ReportTabs({
  scan,
  issues,
  open,
}: {
  scan: PublicScan;
  issues: GroupedIssue[];
  open?: { section: SectionId; sub: string };
}) {
  const { sections, platform, bySection, countsOf, nameOf } = useSectionCounts(scan, issues);

  // Open on the section with the most errors.
  const errors = (id: SectionId) => bySection[id].filter((i) => i.source === "automated").length;
  const [tab, setTab] = useState<string>(() => open?.section ?? [...sections].sort((a, b) => errors(b.id) - errors(a.id))[0]?.id ?? "accessibility");
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});

  // WAI-ARIA tabs: arrow keys move between categories, Home/End jump to the ends.
  function onKey(e: React.KeyboardEvent, i: number) {
    const n = sections.length;
    const next = e.key === "ArrowRight" || e.key === "ArrowDown" ? (i + 1) % n : e.key === "ArrowLeft" || e.key === "ArrowUp" ? (i - 1 + n) % n : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : -1;
    if (next < 0) return;
    e.preventDefault();
    setTab(sections[next].id);
    refs.current[sections[next].id]?.focus();
  }

  return (
    <div className="space-y-3">
      {/* Slim pill tabs: name plus a count bubble (red = errors, orange = warnings only, green tick = clear). */}
      <div role="tablist" aria-label="Report categories" className="flex flex-wrap gap-2">
        {sections.map((sec, i) => {
          const { errs, total } = countsOf(sec.id);
          const on = tab === sec.id;
          const name = nameOf(sec);
          const bubble = on
            ? "bg-gold-2 text-ink"
            : errs
              ? "bg-[#c4161c] text-white"
              : total
                ? "bg-[#fff1e6] text-[#9a3412]"
                : "bg-[#e9f6ef] text-[#1f6b45]";
          return (
            <button
              key={sec.id}
              ref={(el) => {
                refs.current[sec.id] = el;
              }}
              id={`tab-${sec.id}`}
              role="tab"
              type="button"
              aria-selected={on}
              aria-controls={`panel-${sec.id}`}
              tabIndex={on ? 0 : -1}
              onClick={() => setTab(sec.id)}
              onKeyDown={(e) => onKey(e, i)}
              className={`inline-flex min-h-11 items-center gap-2 rounded-full border py-1.5 pr-2 pl-3 text-[15px] font-semibold transition-[transform,background-color,border-color,box-shadow] duration-300 ${
                on
                  ? "border-gold bg-gold text-ink shadow-[0_12px_24px_-14px_rgb(180_120_0/0.7)]"
                  : "border-[#f0e4c6] bg-white hover:-translate-y-0.5 hover:border-gold hover:shadow-[0_12px_22px_-16px_rgb(60_40_0/0.5)]"
              }`}
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" className={`size-4 ${on ? "text-gold-2" : "text-gold-text"}`} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                {sectionIconOf(sec.id)}
              </svg>
              {name}
              <span className={`grid h-[22px] min-w-[22px] place-items-center rounded-full px-1.5 text-xs font-semibold tabular-nums ${bubble}`}>
                {total ? total : <span aria-hidden="true">✓</span>}
              </span>
              <span className="sr-only">{total ? `: ${plural(errs, "error")}, ${plural(total - errs, "warning")}` : ": no problems"}</span>
            </button>
          );
        })}
      </div>

      <div className="relative overflow-hidden rounded-3xl border border-[#ebe6da] bg-white">
        {sections.map((s) => (
          <TabPanel key={s.id} id={s.id} active={tab}>
            <SectionTab section={s} scan={scan} issues={bySection[s.id]} counts={countsOf(s.id)} platformName={platform?.name} startSub={open?.section === s.id ? open.sub : undefined} />
          </TabPanel>
        ))}
      </div>

    </div>
  );
}

/** Summary side backdrop: cream with a dot pattern, a slowly turning dashed ring (shapes from the approved prototype). Decorative only. */
function SummaryPattern() {
  return (
    <span aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[#f6f4ee] print:hidden">
      <svg className="ec-spin-slow absolute -top-20 -right-20 size-60 text-gold/40" viewBox="0 0 200 200" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="4 7">
        <circle cx="100" cy="100" r="96" />
        <circle cx="100" cy="100" r="64" strokeDasharray="none" className="text-gold/20" stroke="currentColor" />
      </svg>
    </span>
  );
}

/** Category icon, tinted by result: red = errors, orange = warnings only, green = clear. Never gold here. */
export function SectionIcon({ id, errs, warns, size = "sm" }: { id: string; errs: number; warns: number; size?: "sm" | "lg" }) {
  // White circle with a thin ring, so the icon stands out on any card colour; the icon keeps
  // its result colour (red = errors, orange = warnings only, green = clear).
  const tone = `bg-white shadow-[0_1px_2px_rgb(16_24_40/0.12),0_0_0_1px_rgb(16_24_40/0.06)] ${errs ? "text-[#b42318]" : warns ? "text-[#c2410c]" : "text-[#1f7a4d]"}`;
  return (
    <span aria-hidden="true" className={`grid flex-none place-items-center rounded-full ${tone} ${size === "lg" ? "mr-1 size-10" : "size-8"}`}>
      <svg viewBox="0 0 24 24" className={size === "lg" ? "size-5" : "size-4"} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        {ICONS[SECTION_ICON[id] ?? "list"]}
      </svg>
    </span>
  );
}

function SectionTab({ section, scan, issues, counts, platformName }: { section: ReportSection; scan: PublicScan; issues: GroupedIssue[]; counts: { errs: number; total: number }; platformName?: string; startSub?: string }) {
  // Topic chips were removed, so the list always shows every topic.
  const pick: string = "all";
  const [kind, setKind] = useState<Kind>("all");

  const inPick = pick === "all" || pick === "elements" ? issues : issues.filter((i) => placeOf(i).sub === pick);
  const list = kind === "all" ? inPick : inPick.filter((i) => kindOf(i) === kind);
  const kindCount = (k: Kind) => (k === "all" ? inPick.length : inPick.filter((i) => kindOf(i) === k).length);
  // Only the types this category actually has (plus "All").
  const kinds = KINDS.filter((k) => k.id === "all" || kindCount(k.id) > 0);
  const title = section.id === "platform" && platformName ? platformName : section.label;

  const score = section.score ? scan.summary?.scores?.[section.score] : undefined;
  const fixable = issues.filter((i) => i.source !== "needs-review"); // "check by hand" items aren't timed

  // Same numbers as the category tab (for Accessibility: the problems its panel lists).
  const errs = counts.errs;
  const warns = counts.total - counts.errs;
  const ring = score !== undefined
    ? { pct: score, color: RING[scoreBand(score).tone], label: scoreBand(score).label }
    : { pct: 100, color: errs ? RING.bad : warns ? RING.poor : RING.good, label: issues.length ? "Needs fixing" : "All good" };

  return (
    // Two columns: a summary side (score ring, counts, fix time, help button) and the problem list.
    <div className="grid @3xl:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
      <aside className="relative isolate flex flex-col gap-5 overflow-hidden border-b border-[#ebe6da] p-6 pt-7 @3xl:border-r @3xl:border-b-0">
        <SummaryPattern />
        <div className="flex items-center gap-4">
          <span aria-hidden="true" className="grid size-24 flex-none place-items-center rounded-full" style={{ background: `conic-gradient(${ring.color} ${ring.pct}%, #eceef1 0)` }}>
            <span className="grid size-[76px] place-items-center rounded-full bg-white text-center leading-none">
              <span className="text-[26px] font-semibold tabular-nums">
                {score ?? (issues.length || "✓")}
                <span className="mt-1 block text-xs font-normal text-muted">{score !== undefined ? "of 100" : issues.length ? (issues.length === 1 ? "problem" : "problems") : "clear"}</span>
              </span>
            </span>
          </span>
          <div className="min-w-0">
            <h3 className="text-2xl font-extrabold tracking-[-0.03em]">{title}</h3>
            <p className="mt-1 text-sm text-muted">
              {score !== undefined && <span className="sr-only">Score {score} out of 100: </span>}
              {ring.label}
            </p>
          </div>
        </div>
        <p className="text-[15px] leading-relaxed text-[#3b424b]">{section.intro}</p>
        {issues.length > 0 && (
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-[14px] border border-[#ebe6da] bg-white px-3.5 py-3">
              <div className="font-mono text-[26px] leading-tight font-semibold text-[#c4161c]">{errs}</div>
              <div className="text-sm text-muted">{errs === 1 ? "error" : "errors"}</div>
            </div>
            <div className="rounded-[14px] border border-[#ebe6da] bg-white px-3.5 py-3">
              <div className="font-mono text-[26px] leading-tight font-semibold text-[#c2410c]">{warns}</div>
              <div className="text-sm text-muted">{warns === 1 ? "warning" : "warnings"}</div>
            </div>
          </div>
        )}
        {fixable.length > 0 && (
          <div className="mt-auto space-y-3 border-t border-line pt-4">
            <p className="text-sm text-muted">
              Our fix time: <strong className="font-semibold text-ink">{timeLabel(hoursFor(fixable))}</strong>
            </p>
            <Link href={`/scans/${scan.id}/repair`} className="btn-dark w-full justify-center rounded-full">
              Fix {title} for me <span aria-hidden="true" className="ec-arrow">→</span>
            </Link>
          </div>
        )}
      </aside>

      <div className="min-w-0 space-y-4 p-5 pt-7 sm:p-6 sm:pt-7">
      {issues.length > 0 && section.id !== "accessibility" && <h4 className="text-base font-semibold">Problems to fix</h4>}
      {/* Accessibility: the Element report is the main view, nothing else. */}
      {section.id === "accessibility" ? (
        <ElementReport scan={scan} flat />
      ) : (
        <>
      {pick === "elements" ? (
        <ElementReport scan={scan} />
      ) : (
        <div className="space-y-3">
          {/* Segmented switch: All / Errors / Warnings, with counts. */}
          {issues.length > 0 && (
            <div role="group" aria-label="Type of problem" className="inline-flex flex-wrap rounded-xl bg-[#f1f2f4] p-1 text-sm">
              {kinds.map((k) => (
                <button
                  key={k.id}
                  type="button"
                  aria-pressed={kind === k.id}
                  onClick={() => setKind(k.id)}
                  className={`rounded-lg px-3 py-1 ${kind === k.id ? "bg-white font-medium text-ink shadow-[0_1px_2px_rgb(0_0_0/0.1)]" : "text-muted hover:text-ink"}`}
                >
                  {k.label} {kindCount(k.id)}
                </button>
              ))}
            </div>
          )}
          {list.length ? (
            <FixList key={`${pick}-${kind}`} issues={list} scanId={scan.id} showKind />
          ) : (
            <p className="rounded-xl border border-[#cfe8d9] bg-[#f0faf4] p-4 text-[#1f6b45]">✓ We checked {title.toLowerCase()} and found no problems.</p>
          )}
        </div>
      )}

      {/* Real measurements, after the problems: what to fix comes first. */}
      {(section.id === "performance" || section.id === "platform") && (
        <div className="space-y-2">
          <h4 className="text-sm font-medium text-muted">{section.id === "performance" ? "Speed measurements" : "About the platform"}</h4>
          {section.id === "performance" ? <SpeedFacts scan={scan} /> : <PlatformFacts scan={scan} name={platformName} />}
        </div>
      )}
        </>
      )}
      </div>
    </div>
  );
}

/** Speed from this scan (median of pages, our test load) and, when Google has it, from real Chrome visitors. */
function SpeedFacts({ scan }: { scan: PublicScan }) {
  const pages = scan.pages.filter((p) => p.vitals);
  const real = scan.publicData?.realSpeed;
  const RATING = { good: "Good", "needs-improvement": "Needs work", poor: "Poor" } as const;
  const DOT = { Good: "bg-[#1f7a4d]", "Needs work": "bg-gold", Poor: "bg-[#c2410c]" } as const;
  const rows = VITALS.map((v) => {
    const value = median(pages.map((p) => p.vitals?.[v.key]).filter((x): x is number => typeof x === "number"));
    const realMetric = real?.status === "ok" ? real.metrics?.[v.key] : undefined;
    return {
      label: v.label,
      test: value === undefined ? undefined : { text: v.fmt(value), rating: (value <= v.good ? "Good" : value <= v.poor ? "Needs work" : "Poor") as keyof typeof DOT },
      real: realMetric && { text: v.fmt(realMetric.p75), rating: RATING[realMetric.rating] },
    };
  });
  if (!pages.length && real?.status !== "ok") return <p className="text-sm text-muted">No speed measurements were recorded for this scan.</p>;
  const cell = (x?: { text: string; rating: keyof typeof DOT }) =>
    x ? (
      <span className="inline-flex items-center gap-2">
        <span aria-hidden="true" className={`size-2 rounded-full ${DOT[x.rating]}`} />
        <span className="font-medium tabular-nums">{x.text}</span>
        <span className="text-xs text-muted">{x.rating}</span>
      </span>
    ) : (
      <span className="text-muted">—</span>
    );
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-white">
      <table className="w-full text-sm">
        <thead className="bg-[#fafafb] text-left text-xs text-muted">
          <tr>
            <th scope="col" className="px-4 py-2 font-medium">Measure</th>
            <th scope="col" className="px-4 py-2 font-medium">Our test ({plural(pages.length, "page")})</th>
            {real?.status === "ok" && <th scope="col" className="px-4 py-2 font-medium">Real visitors{real.device === "phone" ? " (phones)" : ""}</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r) => (
            <tr key={r.label}>
              <th scope="row" className="px-4 py-2.5 text-left font-normal">{r.label}</th>
              <td className="px-4 py-2.5">{cell(r.test)}</td>
              {real?.status === "ok" && <td className="px-4 py-2.5">{cell(r.real)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The platform's version and whether it needs updating, from what the site shows publicly. */
function PlatformFacts({ scan, name }: { scan: PublicScan; name?: string }) {
  const t = techOf(scan.publicData).find((x) => x.name === name);
  if (!t) return null;
  const STATUS: Record<string, string> = {
    current: "Up to date",
    update: t.better ? `Update available: ${t.better}` : "Update available",
    unsupported: "No longer supported: plan an update",
    hidden: "Version hidden (good for security)",
    managed: `Run by ${t.name}: no version to update`,
    unknown: "Version not detected",
  };
  return (
    <p className="rounded-xl border border-line bg-white px-4 py-3 text-sm">
      <span className="font-medium">
        {t.name}
        {t.version ? ` ${t.version}` : ""}
      </span>
      <span className="text-muted"> · {STATUS[t.status] ?? t.status}</span>
    </p>
  );
}
