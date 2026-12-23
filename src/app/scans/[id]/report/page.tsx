// Short printable report, in the same warm cream / white / gold look as the on-screen report:
//   1 cover · 2 at a glance · 3 issues · 4 page scores + warnings · 5 about the site + contact
// Lists are capped to keep it short; text is never cut off, so a long list may run onto an extra page. It lists issues only; how to
// fix them, and everything else, is in the on-screen report.
import { Suspense } from "react";
import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getScan, publicScan } from "@/lib/store";
import { briefLabel, GOALS } from "@/lib/brief";
import { appUrl } from "@/lib/email";
import { hasAccess, nameKnown, previewFor } from "@/lib/access";
import { groupIssues, sortGrouped, type GroupedIssue, isCritical } from "@/lib/group";
import { DOMAIN_LABELS } from "@/lib/rules";
import { guidanceFor, plainTitle } from "@/lib/guidance";
import { buildRoadmap, hoursLabel } from "@/lib/roadmap";
import { scoreBand, verdict } from "@/lib/scoring";
import type { Domain, Impact, Scan } from "@/lib/types";
import { LeadGatePage } from "@/components/LeadGate";
import { LoadingReport } from "@/components/LoadingReport";
import { SavePdfButton } from "@/components/SavePdf";
import { HealthRing } from "@/components/SimpleReport";
import { shortTime } from "@/lib/fix-climb";
import { SiteFacts, TechTable } from "@/components/SiteInfo";
import { overallHealth } from "@/components/HealthPanels";

export const metadata = { title: "Website report" };

export default function ReportPage({ params }: PageProps<"/scans/[id]/report">) {
  return (
    <div className="page-wide print:p-0">
      <Suspense fallback={<LoadingReport />}>
        <Report params={params} />
      </Suspense>
    </div>
  );
}

// Most rows that still fit on one A4 page.
const MAX_ISSUES = 8;
const MAX_TECH = 5;
const MAX_PAGES = 8;
const MAX_WARNINGS = 6;

const SEVERITY: Record<string, string> = {
  critical: "bg-[#fdecec] text-[#9a1c1c]",
  serious: "bg-[#fff1e6] text-[#9a3412]",
  moderate: "bg-gold-wash text-gold-text",
  minor: "bg-[#eef0f3] text-muted",
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

async function Report({ params }: { params: PageProps<"/scans/[id]/report">["params"] }) {
  await connection();
  const { id } = await params;
  const found = await getScan(id);
  if (!found) notFound();
  const scan = publicScan(found); // owner ids never reach client components
  if (scan.status !== "done" || !scan.summary) {
    return (
      <p>
        This scan isn&apos;t finished yet.{" "}
        <Link className="text-gold-text underline" href={`/scans/${id}`}>
          Back to the scan
        </Link>
      </p>
    );
  }

  if (!(await hasAccess(found))) return <LeadGatePage scanId={scan.id} site={scan.site} brief={scan.brief} nameKnown={await nameKnown()} preview={previewFor(found)} />;

  const s = scan.summary;
  const issues = sortGrouped(groupIssues(scan.pages.flatMap((p) => p.issues)));
  const roadmap = buildRoadmap(issues, {}, scan.brief);
  // Critical problems first; otherwise the roadmap's ranking is kept.
  const all = [...roadmap.now, ...roadmap.next, ...roadmap.later].sort((a, b) => Number(isCritical(b.issue)) - Number(isCritical(a.issue)));
  const critical = issues.filter(isCritical).length;
  const errors = issues.filter((i) => i.source === "automated");
  const warnings = issues.filter((i) => i.source === "warning");
  const health = overallHealth(scan);
  // Scans from before the SEO checks existed have no SEO score.
  const areas = (["accessibility", "security", "errors", "seo"] as Domain[])
    .filter((d) => d !== "seo" || s.scores?.seo !== undefined)
    .map((domain) => ({ domain }));
  const contact = process.env.NEXT_PUBLIC_REPAIR_URL || process.env.NEXT_PUBLIC_SITE_URL || "https://www.encircletechnologies.com";

  return (
    <article className="@container space-y-12 text-[15px] leading-[1.5] print:space-y-0 print:text-[13.5px]">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <Link href={`/?scan=${id}`} className="font-medium text-gold-text underline underline-offset-4">
          ← Back to the report
        </Link>
        <div className="flex flex-wrap gap-3"><SavePdfButton scanId={id} className="btn-gold" /></div>
      </div>

      {/* Cover: a full page in print. Same warm cream look as the on-screen report (no dark page). */}
      <header className="report-cover ec-panel relative isolate flex flex-col overflow-hidden rounded-[28px] text-ink print:h-[99.5vh] print:rounded-none print:border-0">
        {/* The home page's two thin gold rings and the gold dot on the outer one, behind the cover. */}
        <div aria-hidden="true" className="pointer-events-none absolute top-[200px] -right-[90px] -z-10 size-[560px]">
          <span className="absolute inset-0 rounded-full border border-gold/30" />
          <span className="absolute inset-[80px] rounded-full border border-gold/35" />
          {/* On the outer ring, upper left: 280 − 280·cos45° ≈ 82px from the box's top and left. */}
          <span className="absolute top-[77px] left-[77px] size-2.5 rounded-full bg-gold shadow-[0_0_0_4px_rgb(237_168_0/0.18)]" />
        </div>
        <div className="flex items-center justify-between gap-4 px-8 py-6 print:px-14 print:pt-14">
          <Image src="/brand/logo-dark.svg" alt="Encircle Technologies" width={120} height={58} loading="eager" />
          <p className="ec-eyebrow">Website health report</p>
        </div>
        <div className="flex flex-1 flex-col justify-center gap-9 px-8 py-10 print:px-14">
          <div>
            <h1 className="text-[clamp(2.2rem,1.4rem+3vw,3.4rem)] leading-[1.04] font-extrabold tracking-[-0.05em] wrap-anywhere">{scan.site}</h1>
            <p className="mt-4 font-mono text-sm text-muted">
              {new Date(scan.finishedAt ?? scan.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })} ·{" "}
              {plural(s.pagesScanned, "page")} checked on {scan.viewports.join(" and ")}
            </p>
          </div>
          {/* Score ring and time to fix: the same two cards as the top of the on-screen report. */}
          <div className="grid max-w-[460px] grid-cols-2 gap-3">
            <div className="ec-stat rounded-[22px] bg-white px-5 py-5">
              <p className="font-mono text-[11px] tracking-[0.1em] text-muted uppercase">Health score</p>
              <HealthRing value={health} tone={verdict(health, critical).tone} />
              <p className="sr-only">{health} out of 100</p>
              <p className="mt-2 text-center text-sm font-semibold" style={{ color: TONE_TEXT[verdict(health, critical).tone] }}>
                {verdict(health, critical).label}
              </p>
            </div>
            <div className="ec-time flex flex-col rounded-[22px] bg-gold/80 px-5 py-5">
              <p className="font-mono text-[11px] font-semibold tracking-[0.1em] uppercase">Time to fix</p>
              <div className="flex flex-1 flex-col justify-center">
                <p className="text-[56px] leading-none font-extrabold tracking-[-0.06em]">{all.length ? shortTime(roundHours(roadmap.hours[0])) : "0 h"}</p>
                <p className="mt-3 text-sm font-medium">{all.length ? `${hoursLabel(roadmap.hours)} of work` : "Nothing to fix"}</p>
              </div>
            </div>
          </div>
          <p className="max-w-[560px] text-[26px] leading-snug font-bold tracking-[-0.02em]">
            {all.length ? (
              <>
                We found <span className="ec-hl">{plural(all.length, "thing")} to fix</span>. This report shows what they are and why they matter.
              </>
            ) : (
              <>No confirmed problems found. This report shows what we checked.</>
            )}
          </p>
        </div>
        {/* Area scores as white cards on the cream, coloured by band (the number is always shown). */}
        <ul className="grid grid-cols-2 gap-3 px-8 pb-8 sm:grid-cols-[repeat(auto-fit,minmax(0,1fr))] sm:grid-flow-col print:px-14 print:pb-14">
          {areas.map(({ domain: d }) => (
            <li key={d} className="ec-card rounded-[18px] bg-white px-4 py-4">
              <p className="text-[13px] text-muted">{DOMAIN_LABELS[d]}</p>
              <p className="mt-1 text-3xl font-extrabold tracking-[-0.04em]" style={{ color: s.scores?.[d] !== undefined ? TONE_TEXT[scoreBand(s.scores[d]).tone] : undefined }}>
                {s.scores?.[d] ?? "—"}
              </p>
              <p className="text-[13px] font-semibold">{s.scores?.[d] !== undefined && scoreBand(s.scores[d]).label}</p>
            </li>
          ))}
          <li className="ec-card rounded-[18px] bg-white px-4 py-4">
            <p className="text-[13px] text-muted">Journey</p>
            <p className="mt-1 text-3xl font-extrabold tracking-[-0.04em]">{s.byDomain?.journey ?? 0}</p>
            <p className="text-[13px] font-semibold">{(s.byDomain?.journey ?? 0) === 1 ? "concern" : "concerns"}</p>
          </li>
        </ul>
      </header>

      <Section id="summary" n={1} title="At a glance">
        <p className="text-[17px] leading-[1.65] print:text-[15px]">{summaryText(scan, health, critical, all[0]?.issue)}</p>
        {scan.notChecked && <p className="mt-3 font-semibold">{scan.notChecked.join(" ")}</p>}
        <ul className="mt-7 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Stat value={errors.length} label={errors.length === 1 ? "Error" : "Errors"} hint="Confirmed, lower the score" tone={errors.length ? "red" : "green"} />
          <Stat value={issues.filter((i) => i.source === "warning").length} label="Warnings" hint="Worth improving" tone="amber" />
          <Stat value={issues.filter((i) => i.source === "needs-review").length} label="Check by hand" hint="A person decides" tone="light" />
          <Stat value={all.length ? shortTime(roundHours(roadmap.hours[0])) : "0 h"} label="Time to fix" hint="Estimate, not a quote" tone="gold" />
        </ul>
        <div className="mt-6 grid gap-5 sm:grid-cols-2">
          <Chart title="Score by area" note="Out of 100. 90 or more is good.">
            <ul className="space-y-4">
              {areas.map(({ domain: d }) => s.scores?.[d] !== undefined && <ScoreBar key={d} label={DOMAIN_LABELS[d]} score={s.scores[d]} />)}
            </ul>
          </Chart>
          <Chart title="How serious are the errors?" note={`${plural(errors.length, "error")}, counted once per type.`}>
            <SeverityBar issues={errors} />
          </Chart>
        </div>
      </Section>

      <Section id="issues" n={2} title="Issues we found" lead={scan.brief && GOALS[scan.brief.goal] ? "Your goal first." : "Most important first."}>
        {all.length === 0 ? (
          <Good>No confirmed problems found.</Good>
        ) : (
          <ol className="overflow-hidden rounded-[20px] border border-[#ebe6da] bg-white">
            {all.slice(0, MAX_ISSUES).map(({ issue }, i) => (
              <li key={issue.id} className="flex gap-4 border-b border-[#f1ece1] px-5 py-3 last:border-b-0 break-inside-avoid">
                <span className="mt-0.5 grid size-7 flex-none place-items-center rounded-full bg-[#f1e2b8] font-mono text-[13px] font-semibold text-ink">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <h3 className="text-[16px] leading-snug font-semibold print:text-[15px]">{plainTitle(issue.ruleId, issue.title)}</h3>
                  <p className="mt-1 text-ink/75">{firstSentence(guidanceFor(issue.ruleId, issue.category).consequence)}</p>
                </div>
                <div className="w-28 flex-none space-y-0.5 text-right text-xs text-muted">
                  <span className={`inline-block rounded-full px-2.5 py-0.5 font-semibold capitalize ${SEVERITY[issue.impact]}`}>{issue.impact}</span>
                  <p className="mt-1">{DOMAIN_LABELS[issue.domain ?? "accessibility"]}</p>
                  <p>{plural(issue.pages.length, "page")}</p>
                </div>
              </li>
            ))}
          </ol>
        )}
        {all.length > MAX_ISSUES && <p className="mt-3 text-sm text-muted">+ {all.length - MAX_ISSUES === 1 ? "1 smaller one" : `${all.length - MAX_ISSUES} smaller ones`} in the online report.</p>}
      </Section>

      <Section id="pages" n={3} title="Page scores and warnings">
        <Scorecard scan={scan} areas={areas.map((a) => a.domain)} />
        {scan.pages.length > MAX_PAGES && <p className="mt-3 text-sm text-muted">+ {plural(scan.pages.length - MAX_PAGES, "more page")} in the online report.</p>}
        {warnings.length > 0 && (
          <>
            <div className="mt-10 flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
              <h3 className="text-lg font-extrabold tracking-[-0.02em]">Warnings</h3>
              <p className="text-sm text-muted">Smaller things to improve. They don&apos;t lower the score.</p>
            </div>
            <ul className="mt-4 grid gap-3 sm:grid-cols-2">
              {warnings.slice(0, MAX_WARNINGS).map((w) => (
                <li key={w.id} className="flex items-start gap-3.5 rounded-2xl border border-[#ebe6da] bg-white px-4 py-3.5 break-inside-avoid">
                  {/* Amber "!" badge: the shape and the word "Warnings" above carry the meaning, not colour alone. */}
                  <span aria-hidden="true" className="mt-0.5 grid size-7 flex-none place-items-center rounded-full bg-[#fff1d6] text-[13px] font-bold text-[#8a5a00]">!</span>
                  <span className="min-w-0">
                    <span className="block text-[14px] leading-snug font-semibold">{plainTitle(w.ruleId, w.title)}</span>
                    <span className="mt-1 block text-[12.5px] text-muted">Found on {plural(w.pages.length, "page")}</span>
                  </span>
                </li>
              ))}
            </ul>
            {warnings.length > MAX_WARNINGS && <p className="mt-3 text-sm text-muted">+ {warnings.length - MAX_WARNINGS} more in the online report.</p>}
          </>
        )}
      </Section>

      {/* Last page: the site's facts and technology, then how to get help. */}
      <Section id="site" n={4} title="About your site">
        <SiteFacts scan={scan} />
        <div className="mt-5">
          <TechTable data={scan.publicData} max={MAX_TECH} />
        </div>
        <div className="ec-panel relative isolate mt-10 flex flex-wrap items-center justify-between gap-5 overflow-hidden rounded-[22px] px-7 py-7 break-inside-avoid">
          <div>
            <h3 className="text-xl font-extrabold tracking-[-0.03em]">
              Want these issues <span className="ec-hl">fixed for you</span>?
            </h3>
            <p className="mt-1.5 text-muted">We already have the details of every problem, so we can start quickly.</p>
          </div>
          <Link href={`/scans/${id}/repair`} className="btn-gold no-print">
            Get a repair plan →
          </Link>
          <a href={contact} className="hidden rounded-full bg-gold/80 px-5 py-2.5 font-semibold text-ink print:block">{contact.replace(/^https?:\/\//, "")}</a>
          {/* Whoever gets this PDF (often another developer) finds the exact places online, where we ask who they are. */}
          {process.env.APP_URL && (
            <p className="hidden w-full text-sm print:block">
              The exact places of each problem are online:{" "}
              <a href={`${appUrl()}/?scan=${id}`} className="font-semibold underline underline-offset-2">
                open the full report
              </a>
            </p>
          )}
        </div>
        <footer className="mt-6 text-xs leading-relaxed text-muted">
          Automated testing finds only part of accessibility issues, so this can&apos;t confirm full WCAG 2.2 AA conformance. Security checks are passive, not a
          penetration test. Journey findings are observed usability concerns, not measured lost sales.
        </footer>
      </Section>
    </article>
  );
}

/** Score colours for text (4.5:1 on white and cream), as in the on-screen report. */
const TONE_TEXT = { good: "#15803d", fair: "#9a5b00", poor: "#b4380c" };
/** Whole hours from 1 h up, so the big time reads "5 h" like the on-screen report. */
const roundHours = (h: number) => (h >= 1 ? Math.round(h) : h);

const firstSentence = (text: string) => text.match(/^.*?[.!?](?=\s|$)/)?.[0] ?? text;

/** A plain-language paragraph a business owner can read in ten seconds. */
function summaryText(scan: Scan, health: number, critical: number, first?: GroupedIssue): string {
  const s = scan.summary!;
  const parts = [
    `We checked ${plural(s.pagesScanned, "page")} of ${scan.site} on ${scan.viewports.join(" and ")}. Overall health is ${health} out of 100 (${verdict(health, critical).label.toLowerCase()}).`,
    s.byRelease.blocker
      ? `${s.byRelease.blocker === 1 ? "1 launch blocker stops" : `${s.byRelease.blocker} launch blockers stop`} some visitors from using the site.`
      : "There are no launch blockers.",
  ];
  if (first) parts.push(`${scan.brief && GOALS[scan.brief.goal] ? `Your goal: ${briefLabel("goal", scan.brief.goal).replace(/^./, (c) => c.toLowerCase())}. Start with` : "The most important issue"}: ${plainTitle(first.ruleId, first.title).replace(/\.$/, "").replace(/^./, (c) => c.toLowerCase())}.`);
  return parts.join(" ");
}

function Section({ id, n, title, lead, children }: { id: string; n: number; title: string; lead?: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-6 print:break-before-page">
      <div className="mb-7 flex flex-wrap items-end gap-x-4 gap-y-1 border-b border-[#ebe6da] pb-4 break-after-avoid">
        <p className="font-mono text-[13px] font-semibold text-gold-text">{String(n).padStart(2, "0")} /</p>
        <h2 id={`${id}-title`} className="text-[28px] leading-tight font-extrabold tracking-[-0.04em]">
          {title}
        </h2>
        {lead && <p className="ml-auto text-sm text-muted">{lead}</p>}
      </div>
      {children}
    </section>
  );
}

function Chart({ title, note, children }: { title: string; note: string; children: React.ReactNode }) {
  return (
    <figure className="rounded-[20px] border border-[#ebe6da] bg-white p-6 break-inside-avoid">
      <figcaption className="mb-5">
        <span className="block font-semibold">{title}</span>
        <span className="text-sm text-muted">{note}</span>
      </figcaption>
      {children}
    </figure>
  );
}

const BAR = { good: "bg-[#1f7a4d]", fair: "bg-gold", poor: "bg-[#c2410c]" };

function ScoreBar({ label, score }: { label: string; score: number }) {
  const band = scoreBand(score);
  return (
    <li>
      <p className="flex justify-between gap-3 text-sm">
        <span className="font-medium">{label}</span>
        <span>
          <strong className="font-semibold">{score}</strong> <span className="text-muted">{band.label}</span>
        </span>
      </p>
      <div aria-hidden="true" className="mt-1 h-2.5 overflow-hidden rounded-full bg-[#eef0f3]">
        <div className={`h-full rounded-full ${BAR[band.tone]}`} style={{ width: `${score}%` }} />
      </div>
    </li>
  );
}

const IMPACTS: { id: Impact; label: string; hint: string; color: string }[] = [
  { id: "critical", label: "Critical", hint: "Stops some visitors", color: "bg-[#9a1c1c]" },
  { id: "serious", label: "Serious", hint: "Hard to use", color: "bg-[#d9590f]" },
  { id: "moderate", label: "Moderate", hint: "Causes some trouble", color: "bg-gold" },
  { id: "minor", label: "Minor", hint: "Small annoyance", color: "bg-[#9aa1ab]" },
];

/** One bar split by severity; the list underneath carries the exact numbers. */
function SeverityBar({ issues }: { issues: GroupedIssue[] }) {
  if (!issues.length) return <Good>No errors found.</Good>;
  const rows = IMPACTS.map((i) => ({ ...i, n: issues.filter((x) => x.impact === i.id).length }));
  return (
    <>
      <div aria-hidden="true" className="flex h-5 gap-0.5 overflow-hidden rounded-md">
        {rows.map((r) => r.n > 0 && <div key={r.id} className={r.color} style={{ flexGrow: r.n, flexBasis: 0 }} />)}
      </div>
      <ul className="mt-5 space-y-2.5 text-sm">
        {rows.map((r) => (
          <li key={r.id} className="flex items-center gap-2.5">
            <span aria-hidden="true" className={`size-3 flex-none rounded-sm ${r.color}`} />
            <span className="font-medium">{r.label}</span>
            <span className="flex-1 text-muted">{r.hint}</span>
            <strong className="font-semibold">{r.n}</strong>
          </li>
        ))}
      </ul>
    </>
  );
}

const CELL = { good: "bg-[#e3f4ea] text-[#1f6b45]", fair: "bg-[#ffefc2] text-[#6f4f00]", poor: "bg-[#fbd9d0] text-[#8a2a0c]" };

/** Pages × areas, coloured by score. The number is always shown, so colour is never the only clue. */
function Scorecard({ scan, areas }: { scan: Scan; areas: Domain[] }) {
  const head = "px-2 pt-4 pb-3 align-bottom font-mono text-[10.5px] leading-tight font-medium tracking-[0.08em] text-muted uppercase";
  return (
    <div className="overflow-hidden rounded-[20px] border border-[#ebe6da] bg-white break-inside-avoid">
      <table className="w-full border-collapse text-left text-sm">
        <thead className="border-b border-[#ebe6da] bg-[#fbf8f1]">
          <tr>
            <th scope="col" className={`${head} pl-5`}>Page</th>
            {areas.map((d) => (
              <th key={d} scope="col" className={`${head} w-[14%] text-center`}>
                {DOMAIN_LABELS[d]}
              </th>
            ))}
            <th scope="col" className={`${head} w-[10%] pr-5 text-right`}>Load</th>
          </tr>
        </thead>
        <tbody>
          {scan.pages.slice(0, MAX_PAGES).map((p) => (
            <tr key={p.url} className="border-b border-[#f1ece1] break-inside-avoid last:border-b-0">
              <th scope="row" className="py-3 pr-3 pl-5 align-middle font-normal">
                {/* The page's address, in full (it wraps, never cut). */}
                <span className="block leading-snug font-semibold wrap-anywhere">{pathOf(p.url) === "/" ? "Home page" : pathOf(p.url)}</span>
              </th>
              {p.error ? (
                <td colSpan={areas.length + 1} className="py-3 pr-5 text-[#9a1c1c]">
                  Couldn&apos;t scan this page
                </td>
              ) : (
                <>
                  {areas.map((d) => {
                    const v = p.scores?.[d];
                    return (
                      <td key={d} className="px-1 py-3 text-center align-middle">
                        <span className={`inline-block min-w-[46px] rounded-full px-2.5 py-1 text-[14px] font-semibold tabular-nums ${v === undefined ? "bg-[#f3f4f6] text-muted" : CELL[scoreBand(v).tone]}`}>
                          {v ?? "—"}
                        </span>
                      </td>
                    );
                  })}
                  <td className="py-3 pr-5 text-right align-middle font-mono text-[13px] text-muted tabular-nums">{p.loadMs ? `${(p.loadMs / 1000).toFixed(1)}s` : "—"}</td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="flex flex-wrap gap-x-6 gap-y-1 border-t border-[#ebe6da] bg-[#fbf8f1] px-5 py-3 text-[12.5px] text-muted">
        {(["good", "fair", "poor"] as const).map((t) => (
          <li key={t} className="flex items-center gap-2">
            <span aria-hidden="true" className={`h-3 w-5 rounded-full ${CELL[t]}`} />
            {{ good: "Good (90–100)", fair: "Needs work (70–89)", poor: "Poor (below 70)" }[t]}
          </li>
        ))}
      </ul>
    </div>
  );
}

function pathOf(url: string) {
  try {
    return new URL(url).pathname;
  } catch {
    return url;
  }
}

function Good({ children }: { children: React.ReactNode }) {
  return <p className="rounded-xl bg-[#f0faf4] p-5 text-[#1f6b45]">✓ {children}</p>;
}

/** Summary tiles in the on-screen report's colours: soft tints, gold for time, no dark fills. */
function Stat({ value, label, hint, tone }: { value: number | string; label: string; hint: string; tone: "red" | "green" | "amber" | "gold" | "light" }) {
  const cls = {
    red: "border border-[#f6c9bb] bg-[#fde6df] text-[#8a2a0c]",
    green: "border border-[#b5e6cb] bg-[#e3f6ea] text-[#116632]",
    amber: "border border-[#ebe6da] bg-[#fff6dc] text-ink",
    gold: "bg-gold/80 text-ink",
    light: "border border-[#ebe6da] bg-white",
  }[tone];
  return (
    <li className={`rounded-[18px] p-5 print:px-4 print:py-4 ${cls}`}>
      <p className="text-4xl font-extrabold tracking-[-0.04em] print:text-[30px]">{value}</p>
      <p className="mt-2 font-semibold">{label}</p>
      <p className="mt-0.5 text-sm opacity-80 print:text-xs">{hint}</p>
    </li>
  );
}
