// Short printable report: 4 pages at most, whatever the size of the scan.
//   1 cover · 2 at a glance + site facts · 3 issues · 4 pages, warnings, contact
// Every list is capped so a page never spills over. It lists issues only; how to
// fix them, and everything else, is in the on-screen report.
import { Suspense } from "react";
import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getScan, publicScan } from "@/lib/store";
import { briefLabel, GOALS } from "@/lib/brief";
import { appUrl } from "@/lib/email";
import { hasAccess, nameKnown } from "@/lib/access";
import { groupIssues, sortGrouped, type GroupedIssue } from "@/lib/group";
import { DOMAIN_LABELS } from "@/lib/rules";
import { guidanceFor, plainTitle } from "@/lib/guidance";
import { buildRoadmap, hoursLabel } from "@/lib/roadmap";
import { scoreBand } from "@/lib/scoring";
import type { Domain, Impact, Scan } from "@/lib/types";
import { LeadGatePage } from "@/components/LeadGate";
import { SavePdfButton } from "@/components/SavePdf";
import { ScoreRing } from "@/components/ScoreRing";
import { SiteFacts, TechTable } from "@/components/SiteInfo";
import { overallHealth } from "@/components/HealthPanels";

export const metadata = { title: "Website report" };

export default function ReportPage({ params }: PageProps<"/scans/[id]/report">) {
  return (
    <div className="page-wide print:p-0">
      <Suspense fallback={<p className="text-muted">Loading report…</p>}>
        <Report params={params} />
      </Suspense>
    </div>
  );
}

// Most rows that still fit on one A4 page.
const MAX_ISSUES = 10;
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

  if (!(await hasAccess(found))) return <LeadGatePage scanId={scan.id} site={scan.site} brief={scan.brief} nameKnown={await nameKnown()} />;

  const s = scan.summary;
  const issues = sortGrouped(groupIssues(scan.pages.flatMap((p) => p.issues)));
  const roadmap = buildRoadmap(issues, {}, scan.brief);
  const all = [...roadmap.now, ...roadmap.next, ...roadmap.later];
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

      {/* Cover: a full page in print */}
      <header className="report-cover flex flex-col overflow-hidden rounded-[22px] bg-ink text-white print:h-[99.5vh] print:rounded-none">
        <div className="flex items-center justify-between gap-4 px-8 py-6 print:px-14 print:pt-14">
          <Image src="/brand/logo-dark.svg" alt="Encircle Technologies" width={120} height={58} className="brightness-0 invert" loading="eager" />
          <p className="font-mono text-sm tracking-[0.14em] text-gold uppercase">Website health report</p>
        </div>
        <div className="flex flex-1 flex-col justify-center gap-8 px-8 py-10 print:px-14">
          <div>
            <span aria-hidden="true" className="block h-1.5 w-16 rounded-full bg-gold" />
            <h1 className="mt-6 text-[clamp(2.2rem,1.4rem+3vw,3.6rem)] leading-[1.05] font-medium tracking-[-0.035em] break-words">{scan.site}</h1>
            <p className="mt-4 text-lg text-white/75">
              {new Date(scan.finishedAt ?? scan.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })} ·{" "}
              {plural(s.pagesScanned, "page")} checked on {scan.viewports.join(" and ")}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-8">
            <div className="rounded-3xl bg-white p-5 text-ink">
              <ScoreRing score={health} size={190} />
            </div>
            <p className="max-w-xs flex-1 text-2xl leading-snug font-medium">
              {all.length ? (
                <>
                  We found <span className="text-gold">{plural(all.length, "thing")} to fix</span>. This report shows what they are and why they matter.
                </>
              ) : (
                <>No confirmed problems found. This report shows what we checked.</>
              )}
            </p>
          </div>
        </div>
        <ul className="grid grid-cols-2 gap-px bg-white/10 sm:grid-cols-[repeat(auto-fit,minmax(0,1fr))] sm:grid-flow-col print:mx-9 print:mb-14">
          {areas.map(({ domain: d }) => (
            <li key={d} className="bg-ink px-6 py-5 print:px-5">
              <p className="text-sm text-white/65">{DOMAIN_LABELS[d]}</p>
              <p className="text-3xl font-medium">{s.scores?.[d] ?? "—"}</p>
              <p className="text-sm text-gold">{s.scores?.[d] !== undefined && scoreBand(s.scores[d]).label}</p>
            </li>
          ))}
          <li className="bg-ink px-6 py-5 print:px-5">
            <p className="text-sm text-white/65">Journey</p>
            <p className="text-3xl font-medium">{s.byDomain?.journey ?? 0}</p>
            <p className="text-sm text-gold">{(s.byDomain?.journey ?? 0) === 1 ? "concern" : "concerns"}</p>
          </li>
        </ul>
      </header>

      <Section id="summary" n={1} title="At a glance">
        <p className="text-[17px] print:text-[15px]">{summaryText(scan, health, all[0]?.issue)}</p>
        <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat value={errors.length} label={errors.length === 1 ? "Error" : "Errors"} hint="Confirmed, lower the score" tone={errors.length ? "red" : "green"} />
          <Stat value={issues.filter((i) => i.source === "warning").length} label="Warnings" hint="Worth improving" tone="amber" />
          <Stat value={issues.filter((i) => i.source === "needs-review").length} label="Check by hand" hint="A person decides" tone="light" />
          <Stat value={all.length ? hoursLabel(roadmap.hours) : "0"} label="Time to fix" hint="Estimate, not a quote" tone="dark" />
        </ul>
        <div className="mt-5 grid gap-4 sm:grid-cols-2 print:mt-3">
          <Chart title="Score by area" note="Out of 100. 90 or more is good.">
            <ul className="space-y-3.5">
              {areas.map(({ domain: d }) => s.scores?.[d] !== undefined && <ScoreBar key={d} label={DOMAIN_LABELS[d]} score={s.scores[d]} />)}
            </ul>
          </Chart>
          <Chart title="How serious are the errors?" note={`${plural(errors.length, "error")}, counted once per type.`}>
            <SeverityBar issues={errors} />
          </Chart>
        </div>
        <h3 className="mt-6 mb-2 text-lg font-medium print:mt-4">About this site</h3>
        <SiteFacts scan={scan} />
        <div className="mt-2">
          <TechTable data={scan.publicData} max={MAX_TECH} />
        </div>
      </Section>

      <Section id="issues" n={2} title="Issues we found" lead={scan.brief && GOALS[scan.brief.goal] ? "Your goal first." : "Most important first."}>
        {all.length === 0 ? (
          <Good>No confirmed problems found.</Good>
        ) : (
          <ol className="overflow-hidden rounded-2xl border border-[#e4e6ea] bg-white">
            {all.slice(0, MAX_ISSUES).map(({ issue }, i) => (
              <li key={issue.id} className="flex gap-3.5 border-b border-[#eceef1] px-4 py-2.5 last:border-b-0 break-inside-avoid">
                <span className="mt-0.5 grid size-7 flex-none place-items-center rounded-full bg-ink text-sm font-medium text-white">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <h3 className="line-clamp-1 text-[16px] leading-snug font-medium print:text-[15px]">{plainTitle(issue.ruleId, issue.title)}</h3>
                  <p className="line-clamp-2 text-ink/75">{firstSentence(guidanceFor(issue.ruleId, issue.category).consequence)}</p>
                </div>
                <div className="w-28 flex-none text-right text-xs text-muted">
                  <span className={`inline-block rounded-full px-2.5 py-0.5 font-semibold capitalize ${SEVERITY[issue.impact]}`}>{issue.impact}</span>
                  <p className="mt-1">{DOMAIN_LABELS[issue.domain ?? "accessibility"]}</p>
                  <p>{plural(issue.pages.length, "page")}</p>
                </div>
              </li>
            ))}
          </ol>
        )}
        {all.length > MAX_ISSUES && <p className="mt-2 text-sm text-muted">+ {all.length - MAX_ISSUES} smaller ones in the online report.</p>}
      </Section>

      <Section id="pages" n={3} title="Page scores and warnings">
        <Scorecard scan={scan} areas={areas.map((a) => a.domain)} />
        {scan.pages.length > MAX_PAGES && <p className="mt-1 text-sm text-muted">+ {plural(scan.pages.length - MAX_PAGES, "more page")} in the online report.</p>}
        {warnings.length > 0 && (
          <>
            <h3 className="mt-5 text-lg font-medium">Warnings</h3>
            <p className="text-sm text-muted">Smaller things to improve. They don&apos;t lower the score.</p>
            <ul className="mt-2 grid gap-x-6 text-sm sm:grid-cols-2">
              {warnings.slice(0, MAX_WARNINGS).map((w) => (
                <li key={w.id} className="flex justify-between gap-3 border-b border-[#eceef1] py-1.5">
                  <span className="line-clamp-1">
                    <span className="text-[#b45309]" aria-hidden="true">⚠ </span>
                    {plainTitle(w.ruleId, w.title)}
                  </span>
                  <span className="flex-none text-muted">{plural(w.pages.length, "page")}</span>
                </li>
              ))}
            </ul>
            {warnings.length > MAX_WARNINGS && <p className="mt-1 text-sm text-muted">+ {warnings.length - MAX_WARNINGS} more in the online report.</p>}
          </>
        )}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-[18px] bg-ink px-6 py-5 text-white break-inside-avoid">
          <div>
            <h3 className="text-xl font-medium">Want Encircle to fix these?</h3>
            <p className="text-white/80">We already have the details of every problem, so we can start quickly.</p>
          </div>
          <Link href={`/scans/${id}/repair`} className="btn-gold no-print">
            Get a repair plan →
          </Link>
          <a href={contact} className="hidden font-medium text-gold print:block">{contact.replace(/^https?:\/\//, "")}</a>
        </div>
        {/* Whoever gets this PDF (often another developer) finds the exact places online, where we ask who they are. */}
        {process.env.APP_URL && (
          <p className="mt-3 hidden text-sm print:block">
            The exact places of each problem are online:{" "}
            <a href={`${appUrl()}/?scan=${id}`} className="font-medium break-all underline">
              open the full report
            </a>
          </p>
        )}
        <footer className="mt-4 text-xs text-muted">
          Automated testing finds only part of accessibility issues, so this can&apos;t confirm full WCAG 2.2 AA conformance. Security checks are passive, not a
          penetration test. Journey findings are observed usability concerns, not measured lost sales.
        </footer>
      </Section>
    </article>
  );
}

const firstSentence = (text: string) => text.match(/^.*?[.!?](?=\s|$)/)?.[0] ?? text;

/** A plain-language paragraph a business owner can read in ten seconds. */
function summaryText(scan: Scan, health: number, first?: GroupedIssue): string {
  const s = scan.summary!;
  const parts = [
    `We checked ${plural(s.pagesScanned, "page")} of ${scan.site} on ${scan.viewports.join(" and ")}. Overall health is ${health} out of 100 (${scoreBand(health).label.toLowerCase()}).`,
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
      <div className="mb-5 flex items-center gap-4 rounded-[16px] bg-ink px-5 py-3.5 text-white break-after-avoid">
        <p className="font-mono text-2xl leading-none text-gold">{String(n).padStart(2, "0")}</p>
        <h2 id={`${id}-title`} className="text-2xl leading-tight font-medium tracking-[-0.02em]">
          {title}
        </h2>
        {lead && <p className="ml-auto text-sm text-white/75">{lead}</p>}
      </div>
      {children}
    </section>
  );
}

function Chart({ title, note, children }: { title: string; note: string; children: React.ReactNode }) {
  return (
    <figure className="rounded-2xl border border-[#e4e6ea] bg-white p-5 break-inside-avoid">
      <figcaption className="mb-4">
        <span className="block font-medium">{title}</span>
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
  { id: "serious", label: "Serious", hint: "Makes the site hard to use", color: "bg-[#d9590f]" },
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
      <ul className="mt-4 space-y-2 text-sm">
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
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-separate border-spacing-0.5 text-left text-sm">
        <thead>
          <tr>
            <th scope="col" className="pb-2 font-medium">Page</th>
            {areas.map((d) => (
              <th key={d} scope="col" className="w-[15%] pb-2 text-center font-medium">
                {DOMAIN_LABELS[d]}
              </th>
            ))}
            <th scope="col" className="w-[11%] pb-2 text-center font-medium">Load</th>
          </tr>
        </thead>
        <tbody>
          {scan.pages.slice(0, MAX_PAGES).map((p) => (
            <tr key={p.url} className="break-inside-avoid">
              <th scope="row" className="py-1 pr-3 font-normal">
                <span className="line-clamp-1 leading-snug font-medium break-all">{p.journey?.h1 || p.title}</span>
                <span className="line-clamp-1 text-xs break-all text-muted">{pathOf(p.url)}</span>
              </th>
              {p.error ? (
                <td colSpan={areas.length + 1} className="rounded-lg bg-[#f6f7f9] px-3 text-[#9a1c1c]">
                  Couldn&apos;t scan this page
                </td>
              ) : (
                <>
                  {areas.map((d) => {
                    const v = p.scores?.[d];
                    return (
                      <td key={d} className={`rounded-lg text-center text-base font-medium ${v === undefined ? "bg-[#f6f7f9] text-muted" : CELL[scoreBand(v).tone]}`}>
                        {v ?? "—"}
                      </td>
                    );
                  })}
                  <td className="rounded-lg bg-[#f6f7f9] text-center">{p.loadMs ? `${(p.loadMs / 1000).toFixed(1)}s` : "—"}</td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="mt-4 flex flex-wrap gap-4 text-sm text-muted">
        {(["good", "fair", "poor"] as const).map((t) => (
          <li key={t} className="flex items-center gap-2">
            <span aria-hidden="true" className={`size-3.5 rounded ${CELL[t]}`} />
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

function Stat({ value, label, hint, tone }: { value: number | string; label: string; hint: string; tone: "red" | "green" | "amber" | "dark" | "light" }) {
  const cls = { red: "bg-[#9a1c1c] text-white", green: "bg-[#f0faf4] text-[#1f6b45]", amber: "bg-gold text-ink", dark: "bg-ink text-white", light: "border border-[#e4e6ea] bg-white" }[tone];
  return (
    <li className={`rounded-2xl p-5 print:p-3.5 ${cls}`}>
      <p className="text-4xl font-medium tracking-[-0.03em] whitespace-nowrap print:text-[30px]">{value}</p>
      <p className="mt-1 font-medium">{label}</p>
      <p className="text-sm opacity-80 print:text-xs">{hint}</p>
    </li>
  );
}
