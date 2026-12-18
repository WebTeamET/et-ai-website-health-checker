"use client";

// Short, foldable list of findings for the side panel. One plain-language line
// each; why and where only appear when opened (and how to fix it, for staff).
import { useState } from "react";
import Link from "next/link";
import type { GroupedIssue } from "@/lib/group";
import { describeNode } from "@/lib/describe-node";
import { guidanceFor, plainTitle } from "@/lib/guidance";
import { hoursFor, timeLabel } from "@/lib/roadmap";
import { placeOf, SECTIONS } from "@/lib/sections";
import { AiExplain } from "./AiExplain";
import { useFix } from "./Team";
import { markReportReturn } from "./BackToReport";

const FIRST = 5;
const MAX_PLACES = 5;

/** Plain label for what kind of finding it is, so warnings never read as errors. */
const KIND: Record<string, { label: string; cls: string }> = {
  automated: { label: "Error", cls: "bg-[#fdecec] text-[#9a1c1c]" },
  warning: { label: "Warning", cls: "bg-[#fff1e6] text-[#9a3412]" },
  "needs-review": { label: "Check by hand", cls: "bg-[#eef0f3] text-muted" },
  observed: { label: "Concern", cls: "bg-[#e8f0fe] text-[#1b4fa0]" },
};

export function FixList({
  issues,
  scanId,
  start = 1,
  showKind = false,
}: {
  issues: GroupedIssue[];
  scanId: string;
  start?: number;
  /** Label each item Error / Warning / Check by hand. */
  showKind?: boolean;
}) {
  const [all, setAll] = useState(false);
  const shown = all ? issues : issues.slice(0, FIRST);
  return (
    <div>
      <ol start={start} className="space-y-2.5">
        {shown.map((issue, i) => (
          <FixItem key={issue.id} issue={issue} n={start + i} scanId={scanId} showKind={showKind} />
        ))}
      </ol>
      {issues.length > FIRST && (
        <button type="button" onClick={() => setAll((v) => !v)} className="mt-2 py-1.5 text-sm font-medium text-gold-text underline-offset-4 hover:underline">
          {all ? "Show fewer" : `Show ${issues.length - FIRST} more`}
        </button>
      )}
    </div>
  );
}

// One problem as a compact row: coloured stripe and icon by type, title with its type label,
// a small "places · pages" line, and "View more", which opens the problem's own detail page.
function FixItem({ issue, n, scanId, showKind }: { issue: GroupedIssue; n: number; scanId: string; showKind: boolean }) {
  const kind = KIND[issue.source];
  const look = LOOK[issue.source] ?? LOOK.default;
  const places = issue.totalNodes || n;
  return (
    // White rows; errors are marked by their red edge, icon and "Error" label.
    <li className="relative overflow-hidden rounded-xl border border-line bg-white transition-shadow hover:shadow-[0_4px_16px_rgb(20_24_32/0.06)]">
      <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-1 ${look.stripe}`} />
      <ProblemLink
        href={issueHref(scanId, issue.id)}
        icon={look.icon}
        tint={look.tint}
        title={plainTitle(issue.ruleId, issue.title)}
        label={showKind && kind ? kind : undefined}
        meta={[`${places} place${places === 1 ? "" : "s"}`, issue.pages.length > 1 ? `${issue.pages.length} pages` : ""]}
      />
    </li>
  );
}

/** A problem row that links to its own detail page (used by the Element report too). */
export function ProblemLink({ href, ...head }: { href: string } & Parameters<typeof ProblemHead>[0]) {
  return (
    <Link href={href} onClick={markReportReturn} className="group flex items-center gap-3 py-2.5 pr-3 pl-4">
      <ProblemHead {...head} />
      <span aria-hidden="true" className="hidden flex-none items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1.5 text-xs font-medium text-ink transition-colors group-hover:border-ink/40 sm:inline-flex">
        View more <span>→</span>
      </span>
      <span aria-hidden="true" className="grid size-7 flex-none place-items-center rounded-full border border-line bg-white text-xs sm:hidden">
        →
      </span>
    </Link>
  );
}

/** Address of a problem's detail page. Group ids look like "vague-links:automated". */
export const issueHref = (scanId: string, issueId: string) => `/scans/${scanId}/issues/${encodeURIComponent(issueId)}`;

/** How each type of problem looks: stripe colour, icon tint and icon. */
export const LOOK: Record<string, { stripe: string; tint: string; icon: keyof typeof PROBLEM_ICON }> = {
  automated: { stripe: "bg-[#e5484d]", tint: "bg-[#fdecec] text-[#c4161c]", icon: "error" },
  warning: { stripe: "bg-[#f08c3a]", tint: "bg-[#fff1e6] text-[#c2410c]", icon: "warning" },
  "needs-review": { stripe: "bg-[#9aa3ad]", tint: "bg-[#eef0f3] text-[#4b535c]", icon: "review" },
  observed: { stripe: "bg-[#3e7bfa]", tint: "bg-[#e8f0fe] text-[#1b4fa0]", icon: "concern" },
  default: { stripe: "bg-[#9aa3ad]", tint: "bg-[#eef0f3] text-[#4b535c]", icon: "info" },
};

export const PROBLEM_ICON = {
  error: <path d="M12 4 3 20h18zM12 10v4M12 17h.01" />,
  warning: <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 8v5M12 16h.01" />,
  review: <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12ZM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z" />,
  concern: <path d="M4 4v16h16M8 15l3-4 3 2 4-6" />,
  info: <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 11v5M12 8h.01" />,
  good: <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM8 12l3 3 5-6" />,
};

/** Icon, title, type label and "places · pages" line of a problem; used by rows and summaries. */
function ProblemHead({
  icon,
  tint,
  title,
  label,
  meta,
}: {
  icon: keyof typeof PROBLEM_ICON;
  tint: string;
  title: string;
  label?: { label: string; cls: string };
  meta: string[];
}) {
  const facts = meta.filter(Boolean);
  return (
    <>
      <span aria-hidden="true" className={`grid size-8 flex-none place-items-center rounded-full ${tint}`}>
        <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          {PROBLEM_ICON[icon]}
        </svg>
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-medium break-words">{title}</span>
          {label && <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${label.cls}`}>{label.label}</span>}
        </span>
        {facts.length > 0 && (
          <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
            {facts.map((f) => (
              <span key={f} className="inline-flex items-center gap-1">
                <span aria-hidden="true" className="size-1 rounded-full bg-[#b6bcc4]" />
                {f}
              </span>
            ))}
          </span>
        )}
      </span>
    </>
  );
}

/** The clickable top of a foldable problem card (the Element report). */
export function ProblemSummary(props: Parameters<typeof ProblemHead>[0]) {
  return (
    <summary className="flex cursor-pointer list-none items-center gap-3 py-2.5 pr-3 pl-4 [&::-webkit-details-marker]:hidden">
      <ProblemHead {...props} />
      {/* A real-looking button, so it's clear the card opens. */}
      <span aria-hidden="true" className="hidden flex-none items-center gap-1.5 self-center rounded-full border border-line bg-white px-3 py-1.5 text-xs font-medium text-ink transition-colors group-hover:border-ink/40 sm:inline-flex">
        <span className="group-open:hidden">View more</span>
        <span className="hidden group-open:inline">View less</span>
        <Chevron className="group-open:rotate-180" />
      </span>
      <span aria-hidden="true" className="grid size-7 flex-none place-items-center self-center rounded-full border border-line bg-white sm:hidden">
        <Chevron className="group-open:rotate-180" />
      </span>
    </summary>
  );
}

/**
 * A problem's own detail page: what it is, why it matters, where it was found (with
 * where links go), the time our team needs, and, for our staff, how to fix it.
 */
export function IssueDetail({ issue, scanId, helpHref }: { issue: GroupedIssue; scanId: string; helpHref: string }) {
  const fix = useFix(issue.ruleId); // staff only
  const kind = KIND[issue.source];
  const look = LOOK[issue.source] ?? LOOK.default;
  const why = guidanceFor(issue.ruleId, issue.category).consequence;
  const places = issue.pages.flatMap((p) => p.nodes.map((node) => ({ url: p.url, node })));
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
            <h1 className="text-[clamp(1.4rem,1.1rem+1vw,2rem)] leading-tight font-medium tracking-[-0.02em] break-words">{plainTitle(issue.ruleId, issue.title)}</h1>
            <DetailFacts
              category={SECTIONS.find((x) => x.id === placeOf(issue).section)?.label ?? "Other"}
              kind={kind}
              places={issue.totalNodes}
              pages={issue.pages.length}
            />
          </div>
        </div>
        {why && (
          <p className="mt-4">
            <strong className="font-medium">Why it matters:</strong> <span className="text-muted">{why}</span>
          </p>
        )}
      </header>

      <FixTimePromo issues={[issue]} href={helpHref} />

      <section aria-label="Where it was found" className="card space-y-3 p-5 text-sm sm:p-6">
        <WhereFound full scanId={scanId} pages={issue.pages.map((p) => ({ url: p.url, count: issue.pages.length === 1 ? issue.totalNodes : p.nodes.length, nodes: p.nodes }))} />
      </section>

      {fix && (
        <section aria-label="How to fix it (staff)" className="card space-y-3 p-5 text-sm sm:p-6">
          <p>
            <strong className="font-medium">How to fix it:</strong> <span className="text-muted">{fix.action}</span>
          </p>
          <AiExplain scanId={scanId} issueKey={issue.id} />
          <details>
            <summary className="font-medium text-gold-text">Details for the developer</summary>
            <div className="mt-3 space-y-3">
              {fix.after && (
                <div>
                  <p className="font-medium">Example fix</p>
                  {fix.before && <Code label="Before" code={fix.before} />}
                  <Code label="After" code={fix.after} />
                </div>
              )}
              <ul className="space-y-2" aria-label="Code where it was found">
                {places.slice(0, MAX_PLACES).map(({ url, node }, i) => (
                  <li key={i} className="rounded-lg border border-line bg-white p-3">
                    <p className="text-xs break-all text-muted">{url}</p>
                    <Code label="" code={node.html} />
                  </li>
                ))}
              </ul>
              <p>
                <strong className="font-medium">Check the fix:</strong> <span className="text-muted">{fix.verify}</span>
              </p>
            </div>
          </details>
        </section>
      )}
    </div>
  );
}

/**
 * Promotion: how long our team would take to fix these problems, with a way to the
 * fix-plan form (a button inside the report, a link on the detail page). The time is a
 * rough estimate from each problem's typical effort.
 */
export function FixTimePromo({
  issues,
  hours,
  onGetHelp,
  href,
  breakdown,
}: {
  issues: GroupedIssue[];
  /** Use this time range instead of working it out from `issues` (then `issues` may be empty). */
  hours?: [number, number];
  onGetHelp?: () => void;
  href?: string;
  /** Optional time per category, shown as small chips under the total. */
  breakdown?: { label: string; issues: GroupedIssue[] }[];
}) {
  if (!issues.length && !hours) return null;
  const time = timeLabel(hours ?? hoursFor(issues));
  const what = hours || issues.length === 1 ? "this" : breakdown ? `all ${issues.length} problems across your site` : `all ${issues.length} problems`;
  const cta = (
    <>
      Get a fix plan <span aria-hidden="true">→</span>
    </>
  );
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#e4e6ea] bg-white px-4 py-3.5 text-ink shadow-[0_8px_24px_-14px_rgb(16_24_40/0.25)]">
      <p className="flex min-w-0 items-center gap-3">
        <span aria-hidden="true" className="grid size-9 flex-none place-items-center rounded-full bg-ink text-gold-2">
          <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5l3 2" />
          </svg>
        </span>
        <span>
          Our team can fix {what} in <strong className="font-semibold text-[#7a5500]">{time}</strong>.
          <span className="block text-xs text-muted">Rough estimate. We confirm it once we&apos;ve seen the site.</span>
        </span>
      </p>
      {breakdown && breakdown.length > 1 && (
        <ul aria-label="Time per category" className="order-last flex w-full flex-wrap gap-1.5 text-xs">
          {breakdown.map((b) => (
            <li key={b.label} className="rounded-full bg-[#f3f4f6] px-2.5 py-1">
              {b.label} <span className="text-muted">· {timeLabel(hoursFor(b.issues))}</span>
            </li>
          ))}
        </ul>
      )}
      {href ? (
        <Link href={href} className="btn-dark flex-none">
          {cta}
        </Link>
      ) : (
        <button type="button" onClick={onGetHelp} className="btn-dark flex-none">
          {cta}
        </button>
      )}
    </div>
  );
}

/** Detail-page fact chips: category, Error/Warning, and how many places and pages. */
export function DetailFacts({ category, kind, places, pages }: { category: string; kind?: { label: string; cls: string }; places: number; pages: number }) {
  return (
    <ul aria-label="About this problem" className="mt-2 flex flex-wrap gap-1.5 text-xs">
      <li className="rounded-full border border-line bg-white px-2.5 py-1">
        <span className="text-muted">Category:</span> <strong className="font-medium">{category}</strong>
      </li>
      {kind && <li className={`rounded-full px-2.5 py-1 font-medium ${kind.cls}`}>{kind.label}</li>}
      <li className="rounded-full border border-line bg-white px-2.5 py-1">
        <strong className="font-medium">{places}</strong> place{places === 1 ? "" : "s"}
      </li>
      <li className="rounded-full border border-line bg-white px-2.5 py-1">
        <strong className="font-medium">{pages}</strong> page{pages === 1 ? "" : "s"}
      </li>
    </ul>
  );
}

/**
 * Compact time card beside a section heading: total time for our team to fix every problem,
 * and a button to the fix-plan form. Rough estimate from each problem's typical effort.
 */
export function FixTimeCard({ issues, onGetHelp }: { issues: GroupedIssue[]; onGetHelp: () => void }) {
  if (!issues.length) return null;
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-[#e4e6ea] bg-white py-2 pr-2 pl-3 shadow-[0_6px_18px_-12px_rgb(16_24_40/0.3)]">
      <span aria-hidden="true" className="grid size-9 flex-none place-items-center rounded-full bg-ink text-gold-2">
        <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5l3 2" />
        </svg>
      </span>
      <p className="min-w-0 text-sm leading-tight">
        <span className="block text-xs text-muted">Our team fixes all {issues.length}</span>
        <strong className="font-semibold">in {timeLabel(hoursFor(issues))}</strong>
      </p>
      <button type="button" onClick={onGetHelp} className="btn-dark flex-none px-3 py-2 text-sm">
        Get a fix plan <span aria-hidden="true">→</span>
      </button>
    </div>
  );
}

/** One quiet line for a category's panel: how long our team needs for this category's problems. */
export function FixTimeLine({ issues }: { issues: GroupedIssue[] }) {
  if (!issues.length) return null;
  return (
    <p className="flex flex-none items-center gap-1.5 text-sm text-muted">
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4 text-gold-text" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5l3 2" />
      </svg>
      Our fix time: <strong className="font-semibold text-ink">{timeLabel(hoursFor(issues))}</strong>
    </p>
  );
}

/** The plain-language "why this matters" line, shown once a problem is opened. */
export function WhyItMatters({ text }: { text: string }) {
  return (
    <p>
      <strong className="font-medium">Why it matters:</strong> <span className="text-muted">{text}</span>
    </p>
  );
}

const SHOW_NODES = 3;

type WhereNode = { html?: string; target?: string; shot?: string; failureSummary?: string };

/** True when the element's own markup hides it from sight (hidden input, display:none…). */
function looksHidden(node: WhereNode): boolean {
  const open = (node.html ?? "").match(/^<[^>]*>/)?.[0] ?? "";
  return /type\s*=\s*["']hidden|display\s*:\s*none|visibility\s*:\s*hidden|\shidden(?=[\s>=/])|aria-hidden\s*=\s*["']true/i.test(open);
}

/** The scanner's note on what exactly fails, without its "Fix any of the following" headers. */
function whatsWrong(node: WhereNode): string {
  return (node.failureSummary ?? "")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !/^fix (any|all) of the following:?$/i.test(l))
    .join(" · ");
}

/** Link that opens the page scrolled to the element's words (browser text fragment), else just the page. */
function spotUrl(pageUrl: string, text: string): string {
  const t = text.replace(/[“”"…]/g, "").trim();
  return t && t.length <= 80 ? `${pageUrl}#:~:text=${encodeURIComponent(t)}` : pageUrl;
}

/**
 * Where a problem is: each page (opens in a new tab) with pictures of the elements,
 * outlined in red by the scanner. No code. Items without a picture (cookies, headers,
 * scans made before pictures existed) get a short description instead.
 */
export function WhereFound({
  scanId,
  pages,
  full = false,
}: {
  scanId: string;
  pages: { url: string; count: number; nodes?: WhereNode[] }[];
  /** Detail page: every place (no limit), each with visibility, what's wrong and a link to its spot. */
  full?: boolean;
}) {
  if (full) return <WhereFoundFull scanId={scanId} pages={pages} />;
  const limit = SHOW_NODES;
  return (
    <div>
      <p className="mb-1.5 text-sm text-muted">Found on</p>
      <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-white text-ink">
        {pages.map((p) => {
          const nodes = p.nodes ?? [];
          // One picture per element; the same picture is never shown twice.
          const shots = [...new Map(nodes.filter((n) => n.shot).map((n) => [n.shot!, n])).values()].slice(0, limit);
          // Text only for what has no picture. The same description repeated shows once with "×3".
          const items: (ReturnType<typeof describeNode> & { n: number; link: ReturnType<typeof linkOf>; node: WhereNode })[] = [];
          for (const node of nodes.filter((n) => !n.shot)) {
            const d = describeNode(node);
            const link = linkOf(node, p.url);
            if (!d.kind && !d.text && !link) continue;
            const same = items.find((x) => x.kind === d.kind && x.text === d.text && x.link?.url === link?.url);
            if (same) same.n++;
            else items.push({ ...d, n: 1, link, node });
          }
          const textShown = items.slice(0, Math.max(0, limit - shots.length));
          const listed = shots.length + textShown.reduce((n, x) => n + x.n, 0);
          const more = p.count - listed;
          return (
            <li key={p.url} className="px-3 py-2.5">
              <div className="flex items-center gap-2">
                <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4 flex-none text-muted" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M7 3h7l4 4v14H7zM14 3v4h4" />
                </svg>
                <a href={p.url} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 truncate font-medium hover:underline">
                  {pathOf(p.url)}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
                <span className="flex-none text-xs text-muted tabular-nums">
                  {p.count} place{p.count === 1 ? "" : "s"}
                </span>
              </div>
              {shots.length > 0 && (
                <ul className="mt-1.5 grid grid-cols-1 gap-x-2 gap-y-1.5 pl-6 @md:grid-cols-2 @3xl:grid-cols-3">
                  {groupByLabel(shots).map((g) => (
                    <ShotGroup key={g[0].shot} scanId={scanId} nodes={g} pageUrl={p.url} />
                  ))}
                </ul>
              )}
              {textShown.length > 0 && (
                <ul className="mt-1.5 space-y-1 pl-6">
                  {textShown.map((d, i) =>
                    // Broken links: the dead address itself, clickable, with its error code.
                    d.link?.status ? (
                      <li key={i} className="min-w-0">
                        <LinkTarget link={d.link} />
                      </li>
                    ) : (
                      <li key={i} className="min-w-0 text-sm">
                        <span className="flex min-w-0 items-baseline gap-2">
                          {d.kind && <span className="flex-none rounded bg-[#eef0f3] px-1.5 py-px text-xs font-medium text-ink">{d.kind}</span>}
                          {d.text && <span className="min-w-0 truncate text-muted">{d.kind ? `“${d.text}”` : d.text}</span>}
                          {d.n > 1 && <span className="flex-none text-xs text-muted tabular-nums">×{d.n}</span>}
                        </span>
                        {d.link && (
                          <span className="mt-0.5 block pl-1">
                            <LinkTarget link={d.link} />
                          </span>
                        )}
                      </li>
                    ),
                  )}
                </ul>
              )}
              {more > 0 && listed > 0 && <p className="mt-1.5 pl-6 text-xs text-muted">+ {more} more like this</p>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Relative brightness of a #rgb / #rrggbb colour (WCAG formula). */
function luminance(hex: string): number {
  let h = hex.replace("#", "");
  if (h.length === 3) h = [...h].map((c) => c + c).join("");
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const ratio = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};

/**
 * Nearest text colour that passes: moves the text colour towards white (on a dark
 * background) or black (on a light one) in small steps until it reaches the needed ratio.
 */
function passingColour(fg: string, bg: string, need: number): string | null {
  const h = fg.replace("#", "");
  const full = h.length === 3 ? [...h].map((c) => c + c).join("") : h.slice(0, 6);
  const rgb = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
  const toward = luminance(bg) < 0.18 ? 255 : 0;
  for (let t = 0.05; t <= 1.0001; t += 0.05) {
    const hex = "#" + rgb.map((c) => Math.round(c + (toward - c) * t).toString(16).padStart(2, "0")).join("");
    if (ratio(hex, bg) >= need) return hex;
  }
  return null;
}

/**
 * "What's wrong" in plain words. Contrast notes become "Text colour ■ #5f5f5f on ■ #1a1a1a:
 * contrast 2.72:1, needs at least 4.5:1", plus the nearest colour that passes. Other notes stay as written.
 */
function WrongText({ text }: { text: string }) {
  const m = text.match(/contrast of ([\d.]+) \(foreground color: (#[0-9a-f]{3,8}), background color: (#[0-9a-f]{3,8}).*?\)\.?\s*Expected contrast ratio of ([\d.]+):1/i);
  if (!m) return <>{text}</>;
  const swatch = (c: string) => <span aria-hidden="true" className="inline-block size-3 rounded-sm border border-line align-[-1px]" style={{ background: c }} />;
  const fix = passingColour(m[2], m[3], Number(m[4]));
  return (
    <>
      Text colour {swatch(m[2])} <code className="text-xs">{m[2]}</code> on {swatch(m[3])} <code className="text-xs">{m[3]}</code>: contrast{" "}
      <strong className="font-semibold text-[#9a1c1c]">{m[1]}:1</strong>, needs at least <strong className="font-semibold">{m[4]}:1</strong>.
      {fix && (
        <span className="mt-1 block">
          <strong className="font-medium">Suggested fix:</strong> change the text to {swatch(fix)} <code className="text-xs">{fix}</code> (contrast{" "}
          {ratio(fix, m[3]).toFixed(2)}:1), or use a lighter/darker background.
        </span>
      )}
    </>
  );
}

/** Which part of the page an element sits in, from its CSS selector (e.g. "#footer nav a" → "Footer"). */
function areaOf(target?: string): string {
  const t = (target ?? "").toLowerCase();
  if (!t || t.startsWith("<")) return "";
  if (/footer/.test(t)) return "Footer";
  if (/header|masthead|top-?bar/.test(t)) return "Header";
  if (/\bnav\b|menu|navbar/.test(t)) return "Menu";
  if (/aside|sidebar/.test(t)) return "Sidebar";
  if (/\bform\b|contact|newsletter/.test(t)) return "Form";
  if (/hero|banner/.test(t)) return "Top banner";
  if (/modal|popup|dialog/.test(t)) return "Pop-up";
  if (/\bmain\b|content/.test(t)) return "Main content";
  return "";
}

/**
 * Detail page "Found on": one block per page. A note says what's wrong once when every place
 * on the page has the same problem; then a grid of small cards, one per place.
 */
function WhereFoundFull({ scanId, pages }: { scanId: string; pages: { url: string; count: number; nodes?: WhereNode[] }[] }) {
  return (
    <div className="space-y-4">
      <h2 className="text-base font-medium">Found on {pages.length === 1 ? "1 page" : `${pages.length} pages`}</h2>
      {pages.map((p) => {
        const nodes = p.nodes ?? [];
        // One card per distinct element; repeats show "×N".
        const rows: PlaceInfo[] = [];
        for (const node of nodes) {
          const d = describeNode(node);
          const link = linkOf(node, p.url);
          if (!d.kind && !d.text && !link) continue;
          const wrong = whatsWrong(node);
          const same = rows.find((r) => r.d.kind === d.kind && r.d.text === d.text && r.link?.url === link?.url && r.wrong === wrong);
          if (same) same.n++;
          else rows.push({ d, node, link, n: 1, wrong });
        }
        const wrongs = [...new Set(rows.map((r) => r.wrong))];
        const common = wrongs.length === 1 ? wrongs[0] : "";
        const more = p.count - rows.reduce((n, r) => n + r.n, 0);
        return (
          <section key={p.url} className="overflow-hidden rounded-xl border border-line bg-white">
            <header className="flex items-center gap-2 border-b border-line bg-[#fafafb] px-4 py-2.5">
              <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4 flex-none text-muted" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M7 3h7l4 4v14H7zM14 3v4h4" />
              </svg>
              <a href={p.url} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 truncate font-medium hover:underline">
                {pathOf(p.url)}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
              <span className="flex-none rounded-full bg-white px-2 py-0.5 text-xs text-muted tabular-nums ring-1 ring-line">
                {p.count} place{p.count === 1 ? "" : "s"}
              </span>
            </header>

            {common && (
              <div className="border-b border-line bg-[#fff8f8] px-4 py-3 text-sm">
                <strong className="font-medium">What&apos;s wrong:</strong> <WrongText text={common} />
              </div>
            )}

            <ul className="grid grid-cols-1 gap-2.5 p-3 @lg:grid-cols-2 @4xl:grid-cols-3">
              {rows.map((r, i) => (
                <PlaceCard key={i} row={r} pageUrl={p.url} scanId={scanId} showWrong={!common} />
              ))}
            </ul>
            {more > 0 && <p className="border-t border-line px-4 py-2 text-xs text-muted">+ {more} more like this (the scanner keeps a sample of each problem)</p>}
          </section>
        );
      })}
    </div>
  );
}

type PlaceInfo = { d: ReturnType<typeof describeNode>; node: WhereNode; link: ReturnType<typeof linkOf>; n: number; wrong: string };

/** A real element on the page (as opposed to a cookie, header or scanner note). */
function isPageElement(node: WhereNode): boolean {
  const html = (node.html ?? "").trim();
  return html.startsWith("<") && !/^<(html|body|head|title|meta)\b/i.test(html);
}

/** What each missing cookie setting means, in plain words. */
const COOKIE_FLAG: Record<string, string> = {
  Secure: "can also be sent over an unencrypted (http) connection, where it could be read",
  HttpOnly: "can be read by scripts on the page, so a malicious script could steal it",
  SameSite: "is sent along when other sites link or post to yours, which helps cross-site attacks",
};

/**
 * A finding that isn't an element on the page (cookie, server header, scanner note): what it
 * is, what it means, and where it comes from. No "seen by visitors" or "show on page".
 */
function FindingCard({ row, pageUrl }: { row: PlaceInfo; pageUrl: string }) {
  const { d, node, n } = row;
  const html = (node.html ?? "").trim();
  const cookie = html.match(/^([^:\s]+):\s*Secure=(\w+),\s*HttpOnly=(\w+)(?:,\s*SameSite=(\w+))?/i);
  const header = html.match(/^([a-z][a-z0-9-]*):\s*(.+)$/i);
  let title = d.text;
  let meaning: string[] = [];
  let source = "";
  if (cookie) {
    const missing = [/^no$/i.test(cookie[2]) && "Secure", /^no$/i.test(cookie[3]) && "HttpOnly", (!cookie[4] || /^none$/i.test(cookie[4])) && "SameSite"].filter(Boolean) as string[];
    title = cookie[1];
    meaning = missing.map((f) => `Missing “${f}”: the cookie ${COOKIE_FLAG[f]}.`);
    source = "Set by your server (or a plugin or third-party script) when this page loads. Visitors don't see it.";
  } else if (d.kind === "Server header" && header) {
    title = `${header[1]}: ${header[2]}`;
    meaning = [`Your server tells every visitor it runs “${header[2]}”. Attackers use this to look for known weaknesses in that software.`];
    source = "Sent by your web server with every response. Visitors don't see it.";
  } else {
    source = "Found by the scanner while loading this page. It isn't something visitors see on screen.";
  }
  return (
    <li className="flex min-w-0 flex-col gap-2 rounded-lg border border-line bg-white p-3 text-sm">
      <div className="flex min-w-0 items-start gap-2">
        {d.kind && <span className="mt-px flex-none rounded bg-[#eef0f3] px-1.5 py-px text-xs font-medium text-ink">{d.kind}</span>}
        <span className="min-w-0 flex-1 font-medium break-words">{title}</span>
        {n > 1 && <span className="flex-none rounded-full bg-[#eef0f3] px-1.5 text-xs text-muted tabular-nums">×{n}</span>}
      </div>
      {meaning.length > 0 && (
        <ul className="space-y-1 text-xs">
          {meaning.map((m) => (
            <li key={m} className="flex gap-1.5">
              <span aria-hidden="true" className="mt-1.5 size-1 flex-none rounded-full bg-[#e5484d]" />
              {m}
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted">
        <strong className="font-medium text-ink">Where it comes from:</strong> {source}
      </p>
      <a href={pageUrl} target="_blank" rel="noopener noreferrer" className="mt-auto inline-flex w-fit items-center gap-1 rounded-full border border-line px-3 py-1 text-xs font-medium text-ink transition-colors hover:border-ink/40">
        Open the page that sets it <span aria-hidden="true">↗</span>
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
    </li>
  );
}

/** Small picture of the element; shows only once it has loaded, so no empty or broken box appears. */
function Thumb({ scanId, shot, alt }: { scanId: string; shot: string; alt: string }) {
  const [ok, setOk] = useState(false);
  const src = `/api/scans/${scanId}/shots/${shot}`;
  return (
    <a href={src} target="_blank" rel="noopener noreferrer" className={ok ? "block overflow-hidden rounded-md border border-line bg-page" : "hidden"}>
      {/* eslint-disable-next-line @next/next/no-img-element -- small private image from our own API */}
      <img src={src} alt={alt} onLoad={() => setOk(true)} onError={() => setOk(false)} className="h-24 w-full object-contain" />
      <span className="sr-only"> (opens the full picture in a new tab)</span>
    </a>
  );
}

/**
 * One place on the detail page, as a small card: what it is (and ×N), a picture when we have
 * one, which part of the page it's in, whether visitors see it, where a link goes, what's
 * wrong when it differs from the page note, and a button to that spot on the page.
 */
function PlaceCard({ row, pageUrl, scanId, showWrong }: { row: PlaceInfo; pageUrl: string; scanId: string; showWrong: boolean }) {
  const { d, node, link, n, wrong } = row;
  // Cookies, server headers, console messages and timings aren't on the page itself.
  if (!isPageElement(node)) return <FindingCard row={row} pageUrl={pageUrl} />;
  const hidden = !node.shot && looksHidden(node);
  const area = areaOf(node.target);
  const href = hidden ? pageUrl : spotUrl(pageUrl, d.text);
  return (
    <li className="flex min-w-0 flex-col gap-2 rounded-lg border border-line bg-white p-3 text-sm">
      <div className="flex min-w-0 items-start gap-2">
        {d.kind && <span className="mt-px flex-none rounded bg-[#eef0f3] px-1.5 py-px text-xs font-medium text-ink">{d.kind}</span>}
        <span className="min-w-0 flex-1 font-medium break-words">{d.text ? (d.kind ? `“${d.text}”` : d.text) : "No visible words"}</span>
        {n > 1 && <span className="flex-none rounded-full bg-[#eef0f3] px-1.5 text-xs text-muted tabular-nums">×{n}</span>}
      </div>

      {node.shot && <Thumb scanId={scanId} shot={node.shot} alt={d.text ? `The element “${d.text}”, outlined in red` : "The element, outlined in red"} />}

      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
        {area && (
          <>
            <dt className="text-muted">Where</dt>
            <dd>{area}</dd>
          </>
        )}
        <dt className="text-muted">Seen by visitors</dt>
        <dd>{node.shot ? <span className="text-[#1f6b45]">Yes, visible</span> : hidden ? "No, hidden (screen readers and search engines still read it)" : "Not checked: we only take pictures of a few places per problem"}</dd>
        {n > 1 && (
          <>
            <dt className="text-muted">Repeats</dt>
            <dd>{n} times on this page</dd>
          </>
        )}
      </dl>

      {link && <LinkTarget link={link} />}
      {showWrong && wrong && (
        <p className="text-xs text-muted">
          <strong className="font-medium text-ink">What&apos;s wrong:</strong> <WrongText text={wrong} />
        </p>
      )}

      {!link?.status && (
        <a href={href} target="_blank" rel="noopener noreferrer" className="mt-auto inline-flex w-fit items-center gap-1 rounded-full border border-line px-3 py-1 text-xs font-medium text-ink transition-colors hover:border-ink/40">
          {hidden ? "Open page" : "Show on page"} <span aria-hidden="true">↗</span>
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      )}
    </li>
  );
}

/** Plain name for an HTTP error code on a broken link. */
const STATUS_TEXT: Record<number, string> = { 404: "page not found", 410: "page removed", 403: "access blocked", 500: "server error", 502: "server error", 503: "site unavailable" };

/**
 * Where a link points, if the element is one. Broken-link findings store the dead
 * address as `target` and "HTTP 404  <url>" as `html`; ordinary links carry an href.
 * Relative hrefs are resolved against the page they were found on.
 */
function linkOf(node: WhereNode, pageUrl: string): { url: string; status?: number } | null {
  const target = (node.target ?? "").trim();
  if (/^https?:\/\//i.test(target)) {
    const code = (node.html ?? "").match(/^HTTP (\d{3})/);
    return { url: target, status: code ? Number(code[1]) : undefined };
  }
  const m = (node.html ?? "").match(/^<a\b[^>]*\shref\s*=\s*("([^"]*)"|'([^']*)')/i);
  const href = m ? (m[2] ?? m[3] ?? "").replace(/&amp;/g, "&").trim() : "";
  if (!href || /^(#|javascript:|mailto:|tel:)/i.test(href)) return null;
  try {
    return { url: new URL(href, pageUrl).toString() };
  } catch {
    return null;
  }
}

/** "Goes to /pricing (404, page not found)", as a link that opens in a new tab. */
function LinkTarget({ link }: { link: { url: string; status?: number } }) {
  const broken = link.status !== undefined && link.status >= 400;
  return (
    <span className="flex min-w-0 items-baseline gap-1.5 text-sm">
      <span className="flex-none text-muted">{broken ? "Broken link to" : "Goes to"}</span>
      <a href={link.url} target="_blank" rel="noopener noreferrer" className="min-w-0 truncate font-medium text-[#1b4fa0] underline underline-offset-2" title={link.url}>
        {pathOf(link.url)}
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
      {broken && (
        <span className="flex-none rounded bg-[#fdecec] px-1.5 py-px text-xs font-medium text-[#9a1c1c]">
          {link.status}
          {STATUS_TEXT[link.status!] ? `, ${STATUS_TEXT[link.status!]}` : ""}
        </span>
      )}
    </span>
  );
}

/** Nodes with the same plain label, together (three "Read More" links → one group). */
function groupByLabel(nodes: WhereNode[]) {
  const groups = new Map<string, WhereNode[]>();
  for (const n of nodes) {
    const d = describeNode(n);
    const k = `${d.kind}|${d.text}`;
    groups.set(k, [...(groups.get(k) ?? []), n]);
  }
  return [...groups.values()];
}

/**
 * Elements that share a label. The label shows first (with ×N when repeated); each
 * picture replaces it only once it has fully loaded. If none loads (no picture, or
 * storage not set up), the label stays. So an empty or broken image box never shows.
 */
function ShotGroup({ scanId, nodes, pageUrl, picturesOnly = false }: { scanId: string; nodes: WhereNode[]; pageUrl: string; /** No text fallback (the detail page lists every place in rows). */ picturesOnly?: boolean }) {
  const [state, setState] = useState<Record<string, "ok" | "failed">>({});
  const d = describeNode(nodes[0]);
  const label = [d.kind, d.text && `“${d.text}”`].filter(Boolean).join(" ");
  const src = (n: WhereNode) => `/api/scans/${scanId}/shots/${n.shot}`;
  const loaded = nodes.filter((n) => state[n.shot!] === "ok");
  const pending = nodes.filter((n) => !state[n.shot!]);
  return (
    <>
      {loaded.map((n) => (
        <li key={n.shot}>
          {/* Opens the full picture; the outlined element is the problem. */}
          <a href={src(n)} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-lg border border-line bg-page transition-colors hover:border-ink/40">
            {/* eslint-disable-next-line @next/next/no-img-element -- small private images from our own API, no optimisation needed */}
            <img src={src(n)} alt={label ? `Problem element: ${label}` : "Problem element, outlined in red"} className="h-28 w-full object-contain object-center" />
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
          {linkOf(n, pageUrl) && (
            <span className="mt-1 block">
              <LinkTarget link={linkOf(n, pageUrl)!} />
            </span>
          )}
        </li>
      ))}
      {loaded.length === 0 && !picturesOnly && (
        <li className="col-span-full flex min-w-0 items-baseline gap-2 text-sm">
          {d.kind && <span className="flex-none rounded bg-[#eef0f3] px-1.5 py-px text-xs font-medium text-ink">{d.kind}</span>}
          {d.text && <span className="min-w-0 truncate text-muted">{d.kind ? `“${d.text}”` : d.text}</span>}
          {nodes.length > 1 && <span className="flex-none text-xs text-muted tabular-nums">×{nodes.length}</span>}
          {linkOf(nodes[0], pageUrl) && <LinkTarget link={linkOf(nodes[0], pageUrl)!} />}
        </li>
      )}
      {/* Hidden preloads, in a hidden list item (a list may only hold items). Not lazy: hidden lazy images never load. */}
      {pending.length > 0 && (
        <li hidden aria-hidden="true">
          {pending.map((n) => (
            // eslint-disable-next-line @next/next/no-img-element -- hidden preload of our own small image
            <img
              key={n.shot}
              src={src(n)}
              alt=""
              onLoad={() => setState((x) => ({ ...x, [n.shot!]: "ok" }))}
              onError={() => setState((x) => ({ ...x, [n.shot!]: "failed" }))}
            />
          ))}
        </li>
      )}
    </>
  );
}

/** "/contact-us" from a full address; the home page shows as "Home page". */
function pathOf(url: string) {
  try {
    const u = new URL(url);
    return u.pathname === "/" ? "Home page" : decodeURIComponent(u.pathname + u.search);
  } catch {
    return url;
  }
}

function Code({ label, code }: { label: string; code: string }) {
  return (
    <div className="mt-1.5">
      {label && <p className="text-xs text-muted">{label}</p>}
      {/* Focusable, so long code can be scrolled with the keyboard. */}
      <pre tabIndex={0} className="max-h-48 overflow-auto rounded-lg bg-ink p-2.5 text-xs text-[#f3f1ea]">
        <code>{code}</code>
      </pre>
    </div>
  );
}

export function Chevron({ className = "" }: { className?: string }) {
  return (
    <svg aria-hidden="true" width="12" height="8" viewBox="0 0 12 8" fill="none" stroke="currentColor" strokeWidth="1.8" className={`flex-none text-muted transition-transform ${className}`}>
      <path d="M1 1.5l5 5 5-5" />
    </svg>
  );
}
