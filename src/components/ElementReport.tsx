"use client";

// Element report: accessibility results from the scan in five groups
// (Errors, Contrast, Good practice, Structure, ARIA). Groups down the side;
// each item links to its own detail page (src/app/scans/[id]/elements/[key]).
// All numbers come from the real scan (src/lib/element-report.ts).
import { useMemo, useState } from "react";
import type { Scan } from "@/lib/types";
import { DetailFacts, FixTimePromo, PROBLEM_ICON, ProblemLink, WhereFound, WhyItMatters } from "./FixList";
import { EFFORT_INFO } from "@/lib/roadmap";
import type { ElementRow } from "@/lib/element-report";
import {
  buildElementReport,
  ELEMENT_GROUPS,
  type ElementGroup,
} from "@/lib/element-report";

/** Groups that are problems (count shown in red/orange) versus information (neutral). */
const TONE: Record<ElementGroup, "bad" | "check" | "info"> = {
  error: "bad",
  contrast: "bad",
  alert: "check",
  feature: "info",
  structure: "info",
  aria: "info",
};
const COUNT_CLASS = {
  bad: "text-[#b42318]",
  check: "text-[#9a3412]",
  info: "text-ink",
};
/** Card look per tone: problems red, warnings orange, facts (good practice, structure, ARIA) green. */
const ELEMENT_LOOK = {
  bad: {
    stripe: "bg-[#e5484d]",
    tint: "bg-[#fdecec] text-[#c4161c]",
    icon: "error",
  },
  check: {
    stripe: "bg-[#f08c3a]",
    tint: "bg-[#fff1e6] text-[#c2410c]",
    icon: "warning",
  },
  info: {
    stripe: "bg-[#30a46c]",
    tint: "bg-[#e9f6ef] text-[#1f7a4d]",
    icon: "good",
  },
} as const;

const shortUrl = (u: string) => {
  try {
    const x = new URL(u);
    return x.pathname === "/" ? x.hostname : x.pathname;
  } catch {
    return u;
  }
};

// Shown groups: failures only (Errors, Contrast). Warnings ("alert") and the fact counts
// (Good practice, Structure, ARIA) are left out by product decision.
const HIDDEN = new Set(["alert", "feature", "structure", "aria"]);
export const SHOWN = ELEMENT_GROUPS.filter((g) => !HIDDEN.has(g.id));

/** flat: drawn inside another card (the report tabs), so a plain border instead of a second card. */
export function ElementReport({
  scan,
  flat = false,
}: {
  scan: Scan;
  flat?: boolean;
}) {
  const pages = useMemo(() => scan.pages.filter((p) => !p.error), [scan.pages]);
  const [pageUrl, setPageUrl] = useState("all");
  const report = useMemo(
    () =>
      buildElementReport(
        pageUrl === "all" ? pages : pages.filter((p) => p.url === pageUrl),
      ),
    [pages, pageUrl],
  );
  // Open the first group that has something in it.
  const [picked, setPicked] = useState<ElementGroup | null>(null);
  const active =
    picked ?? SHOWN.find((g) => report.rows.some((r) => r.category === g.id))?.id ?? "error";
  const group = SHOWN.find((g) => g.id === active)!;
  const rows = report.rows.filter((r) => r.category === active);

  if (!pages.length) return null;
  // Counts are problems (one row each), the same unit as the category tab and summary;
  // how many places each problem appears in is shown on its row.
  const t = Object.fromEntries(SHOWN.map((g) => [g.id, report.rows.filter((r) => r.category === g.id).length])) as Record<ElementGroup, number>;

  return (
    <section
      aria-label="Element report"
      className={`@container overflow-hidden ${flat ? "rounded-xl border border-line bg-white" : "card"}`}
    >
      <div className="grid @2xl:grid-cols-[220px_1fr]">
        {/* ---------- Groups ---------- */}
        <div
          role="group"
          aria-label="Result groups"
          className="flex gap-1 overflow-x-auto border-b border-line p-2 @2xl:flex-col @2xl:border-r @2xl:border-b-0"
        >
          {SHOWN.map((g) => {
            const on = g.id === active;
            return (
              <button
                key={g.id}
                type="button"
                aria-pressed={on}
                onClick={() => setPicked(g.id)}
                className={`flex flex-none items-center justify-between gap-4 rounded-lg border-l-[3px] px-3 py-2 text-left text-sm ${
                  on
                    ? "border-ink bg-[#f1f2f4] font-medium text-ink"
                    : "border-transparent text-muted hover:bg-[#f6f7f8] hover:text-ink"
                }`}
              >
                {g.label}
                <span
                  className={`font-semibold tabular-nums ${t[g.id] ? COUNT_CLASS[TONE[g.id]] : "text-muted"}`}
                >
                  {t[g.id]}
                </span>
              </button>
            );
          })}
        </div>

        {/* ---------- Details ---------- */}
        <div className="min-w-0 p-5">
          {/* Group meaning and the page picker share one line: no empty bar above the report. */}
          <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <p className="text-sm text-muted">{group.hint}</p>
            {pages.length > 1 && (
              <label className="flex items-center gap-2 text-sm">
                <span className="text-muted">Pages</span>
                <select
                  value={pageUrl}
                  onChange={(e) => setPageUrl(e.target.value)}
                  className="h-9 max-w-[16rem] min-w-[10rem] text-sm rounded-full border border-[#dfe2e6] bg-white pl-4 font-medium transition-colors hover:border-ink/40 focus-visible:border-ink focus-visible:shadow-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                >
                  <option value="all">All {pages.length} pages</option>
                  {pages.map((p) => (
                    <option key={p.url} value={p.url}>
                      {shortUrl(p.url)}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {rows.length ? (
            <ul className="space-y-2.5">
              {rows.map((r) => {
                // Same card as the other tabs: stripe and icon by group, the count as "N places".
                const look = ELEMENT_LOOK[TONE[r.category]];
                return (
                  <li
                    key={r.key}
                    className="relative overflow-hidden rounded-xl border border-line bg-white transition-shadow hover:shadow-[0_4px_16px_rgb(20_24_32/0.06)]"
                  >
                    <span
                      aria-hidden="true"
                      className={`absolute inset-y-0 left-0 w-1 ${look.stripe}`}
                    />
                    {/* "View more" opens the item's own detail page. */}
                    <ProblemLink
                      href={`/scans/${scan.id}/elements/${encodeURIComponent(r.key)}`}
                      icon={look.icon}
                      tint={look.tint}
                      title={r.label}
                      meta={[
                        `${r.count} ${TONE[r.category] === "info" ? "found" : r.count === 1 ? "place" : "places"}`,
                        r.pages.length > 1 ? `${r.pages.length} pages` : "",
                      ]}
                    />
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="rounded-xl bg-page p-4 text-sm text-muted">
              Nothing in this group{pageUrl === "all" ? "" : " on this page"}.
            </p>
          )}
          {!report.hasFacts && (
            <p className="mt-3 text-xs text-muted">
              This scan is from before element counts were added, so only some
              errors are shown. Scan again for the full report.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

/**
 * One Element report item on its own page ("View more"): what it is, why it matters,
 * the time our team needs, and every page it was found on.
 */
export function ElementDetail({ row, scanId, helpHref }: { row: ElementRow; scanId: string; helpHref: string }) {
  const tone = TONE[row.category];
  const look = ELEMENT_LOOK[tone];
  // Same effort rule as the fix plan: a quick fix, or a short job once it is widespread.
  const hours = EFFORT_INFO[row.count > 20 ? "M" : "S"].hours;
  return (
    <div className="space-y-5">
      <header className="card relative overflow-hidden p-5 sm:p-6">
        <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-1 ${look.stripe}`} />
        <div className="flex items-start gap-3">
          <span aria-hidden="true" className={`grid size-10 flex-none place-items-center rounded-full ${look.tint}`}>
            <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              {PROBLEM_ICON[look.icon]}
            </svg>
          </span>
          <div className="min-w-0">
            <h1 className="text-[clamp(1.4rem,1.1rem+1vw,2rem)] leading-tight font-medium tracking-[-0.02em] break-words">{row.label}</h1>
            <DetailFacts
              category="Accessibility"
              kind={tone === "bad" ? { label: "Error", cls: "bg-[#fdecec] text-[#9a1c1c]" } : tone === "check" ? { label: "Warning", cls: "bg-[#fff1e6] text-[#9a3412]" } : undefined}
              places={row.count}
              pages={row.pages.length}
            />
          </div>
        </div>
        {row.help && (
          <div className="mt-4">
            <WhyItMatters text={row.help} />
          </div>
        )}
      </header>

      {tone !== "info" && <FixTimePromo issues={[]} hours={hours} href={helpHref} />}

      <section aria-label="Where it was found" className="card p-5 text-sm sm:p-6">
        <WhereFound full scanId={scanId} pages={row.pages.map((p) => ({ url: p.url, count: p.count, nodes: p.nodes }))} />
      </section>
    </div>
  );
}
