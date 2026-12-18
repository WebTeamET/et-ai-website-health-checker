"use client";

// The side panel's inner screens. Each opens in place of the summary, shows one
// topic, and folds away anything long.
import { useEffect, useState } from "react";
import type { Checklist, Domain, IssueSource, PublicScan, Scan } from "@/lib/types";
import { checklistItems } from "@/lib/checklist";
import { sortGrouped, type GroupedIssue } from "@/lib/group";
import { trafficFor } from "@/lib/imports";
import { repairSummary } from "@/lib/repair";
import { DOMAIN_LABELS } from "@/lib/rules";
import { hoursLabel, timeLabel, type Roadmap } from "@/lib/roadmap";
import { AddCompetitors } from "./AddCompetitors";
import { EmailReport } from "./EmailReport";
import { FixChecklist } from "./FixChecklist";
import { Chevron, FixList } from "./FixList";
import { PagesRead, SpeedPanel, TrackingPanel } from "./HealthPanels";
import { CompetitorPanel, DataPanel, type Insights } from "./Insights";
import type { TrafficByUrl } from "./JourneyFlow";
import { JourneyMapView } from "./JourneyMap";
import { PageAttentionPanel } from "./PageAttentionPanel";
import { PublicDataPanel } from "./PublicDataPanel";
import { RepairForm } from "./RepairForm";
import { SavePdfButton } from "./SavePdf";
import { SeoPagesTable } from "./SeoPanel";
import { SiteFacts, TechTable } from "./SiteInfo";
import { CategoryBreakdown, ManualChecklist, ReleasePanel } from "./SummaryPanels";
import { ElementReport } from "./ElementReport";

export const AREA_VIEWS: Domain[] = ["accessibility", "security", "errors", "seo", "journey"];
export const VIEWS = [...AREA_VIEWS, "site", "fixes", "repair", "speed", "pages", "compare", "email", "checklist", "data", "pdf"] as const;
export type View = (typeof VIEWS)[number];

export interface ViewProps {
  scan: Scan;
  issues: GroupedIssue[];
  roadmap: Roadmap;
  insights: Insights | null;
  reload: () => void;
}

export function ReportView({ view, ...p }: ViewProps & { view: View }) {
  const { scan, insights, reload } = p;
  switch (view) {
    case "fixes":
      return <AllFixes {...p} />;
    case "repair":
      return <RepairView scan={scan} />;
    case "site":
      return <SiteView scan={scan} />;
    case "speed":
      return (
        <>
          <SpeedPanel scan={scan} />
          <PublicDataPanel data={scan.publicData} site={scan.site} />
        </>
      );
    case "pages":
      return (
        <>
          <PagesRead scan={scan} />
          <TrackingPanel scan={scan} />
        </>
      );
    case "pdf":
      return <PdfView scan={scan} />;
    case "compare":
      return <Compare {...p} />;
    case "email":
      return <EmailReport scan={scan} insights={insights} onChange={reload} />;
    case "checklist":
      return <ChecklistView scan={scan} />;
    case "data":
      return insights?.site ? <DataPanel site={insights.site} onChange={reload} /> : <Loading />;
    default:
      return <Area key={view} domain={view} {...p} />;
  }
}

const Loading = () => <p className="card p-6 text-muted">Loading…</p>;

/** Sub-heading inside a screen; the screen's own name is in the header above it. */
function Intro({ title, children }: { title?: string; children?: React.ReactNode }) {
  return (
    <div>
      {title && <h3 className="text-xl font-medium tracking-[-0.02em]">{title}</h3>}
      {children && <p className={`text-sm text-muted ${title ? "mt-1" : ""}`}>{children}</p>}
    </div>
  );
}

/** A long or technical section, closed until the visitor wants it. */
function Fold({ title, children }: { title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="group/fold" onToggle={(e) => e.target === e.currentTarget && setOpen(e.currentTarget.open)}>
      <summary className="card flex list-none items-center justify-between gap-3 px-5 py-4 font-medium [&::-webkit-details-marker]:hidden">
        {title}
        <Chevron className="group-open/fold:rotate-180" />
      </summary>
      {open && <div className="mt-3 space-y-3">{children}</div>}
    </details>
  );
}

function AllFixes({ scan, roadmap }: ViewProps) {
  const lanes = [
    { title: "Do now", items: roadmap.now },
    { title: "Do next", items: roadmap.next },
    { title: "Do later", items: roadmap.later },
  ].filter((l) => l.items.length);
  const total = lanes.reduce((n, l) => n + l.items.length, 0);
  if (!total) return <p className="card p-6 text-muted">No confirmed problems found. Nice work.</p>;
  return (
    <>
      <Intro title={`All ${total} problems, in order`}>
        Time to fix: {hoursLabel(roadmap.hours)}. This is an estimate, not a quote.
      </Intro>
      {lanes.map((l, i) => (
        <section key={l.title} aria-label={l.title}>
          <h3 className="mb-2 font-medium">
            {l.title} <span className="font-normal text-muted">({l.items.length})</span>
          </h3>
          {/* Numbering continues across the groups. */}
          <FixList issues={l.items.map((x) => x.issue)} scanId={scan.id} start={1 + lanes.slice(0, i).reduce((n, x) => n + x.items.length, 0)} />
        </section>
      ))}
      <Fold title="Is the site ready to launch?">
        <ReleasePanel scan={scan} />
      </Fold>
    </>
  );
}

const SOURCES: { id: IssueSource; label: string; hint: string }[] = [
  { id: "automated", label: "Errors", hint: "Confirmed problems. These lower the score." },
  { id: "warning", label: "Warnings", hint: "Worth improving. These don't lower the score." },
  { id: "needs-review", label: "Check by hand", hint: "A person needs to decide if these are a problem." },
];

function Area({ domain, scan, issues, insights }: ViewProps & { domain: Domain }) {
  const mine = sortGrouped(issues.filter((i) => (i.domain ?? "accessibility") === domain));
  const groups = SOURCES.map((s) => ({ ...s, items: mine.filter((i) => i.source === s.id) })).filter((g) => g.items.length);
  const [picked, setPicked] = useState<IssueSource | null>(null);
  const group = groups.find((g) => g.id === picked) ?? groups[0];
  const journey = domain === "journey";
  const list = journey ? mine : (group?.items ?? []);
  const score = scan.summary?.scores?.[domain];

  // Real visits per page, when the visitor has added analytics.
  const traffic: TrafficByUrl = {};
  for (const p of scan.pages) {
    const t = trafficFor(insights?.site?.imports ?? {}, p.url);
    if (t) traffic[p.url] = t;
  }

  return (
    <>
      <Intro title={!journey && score !== undefined ? `${DOMAIN_LABELS[domain]}: ${score} / 100` : DOMAIN_LABELS[domain]}>
        {journey ? "Where visitors might get stuck before they enquire or buy." : group?.hint}
      </Intro>
      {domain === "accessibility" && <ElementReport scan={scan} />}
      {!journey && groups.length > 1 && (
        <div role="group" aria-label="Type of finding" className="flex flex-wrap gap-2">
          {groups.map((g) => (
            <button
              key={g.id}
              type="button"
              aria-pressed={g === group}
              onClick={() => setPicked(g.id)}
              className={`rounded-full border px-3.5 py-1.5 text-sm font-medium ${g === group ? "border-ink bg-ink text-white" : "border-[#dfe2e6] bg-white text-muted hover:text-ink"}`}
            >
              {g.label} ({g.items.length})
            </button>
          ))}
        </div>
      )}
      {list.length ? (
        <FixList key={group?.id} issues={list} scanId={scan.id} />
      ) : (
        <p className="rounded-xl bg-[#f0faf4] p-4 text-[#1f6b45]">✓ Nothing found in this area. Nice work.</p>
      )}

      {domain === "seo" && (
        <Fold title="Titles and descriptions, page by page">
          <SeoPagesTable scan={scan} />
        </Fold>
      )}
      {journey && (
        <>
          <Fold title="Journey map">
            <JourneyMapView scan={scan} traffic={traffic} />
          </Fold>
          {scan.pages.length > 1 && (
            <Fold title="Pages visitors see and miss">
              <PageAttentionPanel scan={scan} traffic={traffic} />
            </Fold>
          )}
        </>
      )}
      <Fold title="What we checked">
        <CategoryBreakdown issues={scan.pages.flatMap((p) => p.issues)} domain={domain} />
        {domain === "security" && (
          <p className="text-sm text-muted">We only read what any browser receives. This is not a penetration test.</p>
        )}
      </Fold>
      {domain === "accessibility" && (
        <Fold title="What a person should still test">
          <ManualChecklist />
        </Fold>
      )}
    </>
  );
}

/** Also open to visitors who only have the free preview: it is a contact form itself. */
export function RepairView({ scan }: { scan: PublicScan }) {
  const { total, hours } = scan.locked ?? repairSummary(scan);
  return (
    <>
      <Intro title="Get your fix plan">
        Your scan results are attached, so there&apos;s nothing to explain.
        {total > 0 && ` Rough effort: ${timeLabel(hours)} (an estimate, not a quote).`}
      </Intro>
      <RepairForm
        scanId={scan.id}
        known={scan.knownContact}
        contactUrl={process.env.NEXT_PUBLIC_REPAIR_URL || process.env.NEXT_PUBLIC_SITE_URL || "https://www.encircletechnologies.com"}
      />
    </>
  );
}

/** Where "Save as PDF" lands after the questions, so the download is one click away. */
function PdfView({ scan }: { scan: Scan }) {
  return (
    <div className="card p-6">
      <Intro>A short report with your scores and main problems. It takes a few seconds.</Intro>
      <div className="mt-4 flex flex-wrap gap-3">
        <SavePdfButton scanId={scan.id} className="btn-gold" />
      </div>
    </div>
  );
}

function SiteView({ scan }: { scan: Scan }) {
  const data = scan.publicData;
  return (
    <>
      <Intro>Found from public information. No login needed.</Intro>
      <SiteFacts scan={scan} />
      <h3 className="pt-2 text-lg font-medium">Technology and versions</h3>
      <TechTable data={data} />
      {data && !data.techInfo && <p className="text-sm text-muted">This is an older scan without versions. Use &ldquo;Scan again&rdquo; to see them.</p>}
      <p className="text-sm text-muted">
        &ldquo;Better version&rdquo; is the safest update for what you use now. Take a backup and test before updating. Some sites hide their
        versions, which is good for security.
      </p>
    </>
  );
}

function Compare({ scan, insights, reload }: ViewProps) {
  if (!insights) return <Loading />;
  // Failed competitor scans don't use up a slot.
  const slots = 2 - insights.competitors.filter((c) => c.status !== "failed").length;
  return (
    <>
      <CompetitorPanel scan={scan} insights={insights} />
      {insights.owner ? (
        <AddCompetitors key={slots} scanId={scan.id} slots={slots} empty={!insights.competitors.length} onAdded={reload} compact />
      ) : (
        !insights.competitors.length && (
          <p className="card p-6 text-muted">Only the person who ran this scan can add competitors. Run your own scan to compare.</p>
        )
      )}
    </>
  );
}

function ChecklistView({ scan }: { scan: Scan }) {
  const [initial, setInitial] = useState<Checklist | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let stop = false;
    fetch(`/api/scans/${scan.id}/checklist`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("load failed"))))
      .then((d) => !stop && setInitial(d))
      .catch(() => !stop && setFailed(true));
    return () => {
      stop = true;
    };
  }, [scan.id]);

  if (failed) return <p role="alert" className="card p-6 text-[#9a1c1c]">We couldn&apos;t load the checklist. Go back and try again.</p>;
  if (!initial) return <Loading />;
  const items = checklistItems(scan);
  return (
    <>
      {items.length ? <FixChecklist scanId={scan.id} items={items} initial={initial} compact /> : <p className="card p-6 text-muted">Nothing to fix. Nice work.</p>}
    </>
  );
}
