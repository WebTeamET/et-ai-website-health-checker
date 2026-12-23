"use client";

// Results dashboard: header, score strip, then tabs so each area has its own
// focused view instead of one very long page.
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Domain, Scan } from "@/lib/types";
import { groupIssues } from "@/lib/group";
import { buildRoadmap } from "@/lib/roadmap";
import { DOMAIN_LABELS } from "@/lib/rules";
import { startScan } from "./ScanForm";
import { AddCompetitors } from "./AddCompetitors";
import { PublicDataPanel } from "./PublicDataPanel";
import { PageAttentionPanel } from "./PageAttentionPanel";
import { TabList, TabPanel, useHashTab, type TabDef } from "./Tabs";
import { IssueExplorer } from "./IssueExplorer";
import { JourneyMapView } from "./JourneyMap";
import { trafficFor } from "@/lib/imports";
import type { TrafficByUrl } from "./JourneyFlow";
import { HealthHero, PagesRead, SpeedPanel, StuckPoints, TrackingPanel } from "./HealthPanels";
import { CompetitorPanel, DataPanel, RoadmapPanel, useInsights } from "./Insights";
import { SiteFacts, TechTable } from "./SiteInfo";
import { EmailReport } from "./EmailReport";
import { ElementReport } from "./ElementReport";
import { SeoPagesTable } from "./SeoPanel";
import { CategoryBreakdown, HonestyNote, ManualChecklist, ReleasePanel, RepairCta, ScoreStrip } from "./SummaryPanels";
import { visitorMessage } from "@/lib/messages";

const TAB_IDS = ["overview", "roadmap", "accessibility", "security", "errors", "seo", "journey", "compare", "data"];

export function ScanResults({ scan }: { scan: Scan }) {
  const router = useRouter();
  const [tab, setTab] = useHashTab(TAB_IDS, "overview");
  const [rescanning, setRescanning] = useState(false);
  const [rescanError, setRescanError] = useState("");
  const { data: insights, reload } = useInsights(scan.id);

  const allIssues = useMemo(() => scan.pages.flatMap((p) => p.issues), [scan]);
  const grouped = useMemo(() => groupIssues(allIssues), [allIssues]);
  const roadmap = useMemo(() => buildRoadmap(grouped, insights?.site?.imports ?? {}, scan.brief), [grouped, insights, scan.brief]);
  const s = scan.summary!;
  // Real traffic per scanned page, when the client has imported analytics CSVs.
  const traffic = useMemo(() => {
    const imports = insights?.site?.imports ?? {};
    const out: TrafficByUrl = {};
    for (const p of scan.pages) {
      const t = trafficFor(imports, p.url);
      if (t) out[p.url] = t;
    }
    return out;
  }, [insights, scan.pages]);

  const count = (d: Domain) => grouped.filter((i) => (i.domain ?? "accessibility") === d && (d === "journey" ? i.source === "observed" : i.source === "automated")).length;
  // The SEO tab only appears for scans made after the SEO checks were added.
  const hasSeo = scan.pages.some((p) => p.seo);
  const areas: Domain[] = ["accessibility", "security", "errors", ...(hasSeo ? (["seo"] as Domain[]) : []), "journey"];
  const blockers = (d: Domain) => grouped.some((i) => (i.domain ?? "accessibility") === d && i.releaseGroup === "blocker" && i.source === "automated");

  const tabs: TabDef[] = [
    { id: "overview", label: "Overview" },
    { id: "roadmap", label: "Roadmap", count: roadmap.now.length + roadmap.next.length + roadmap.later.length },
    ...areas.map((d) => ({
      id: d,
      label: d === "errors" ? "Errors" : d === "journey" ? "Journey" : d === "seo" ? "SEO" : DOMAIN_LABELS[d],
      count: count(d),
      alert: blockers(d),
    })),
    { id: "compare", label: "Compare", count: insights?.competitors.length || undefined },
    { id: "data", label: "Data" },
  ];

  // Jump to the email form on the Overview tab.
  function emailMe() {
    setTab("overview");
    requestAnimationFrame(() => {
      const el = document.getElementById("email-report");
      el?.scrollIntoView({ behavior: "smooth", block: "start" });
      el?.querySelector<HTMLInputElement>("input[type=email]")?.focus({ preventScroll: true });
    });
  }

  async function rescan() {
    setRescanning(true);
    setRescanError("");
    try {
      const id = await startScan({ url: scan.url, mode: scan.mode, maxPages: scan.maxPages, viewports: scan.viewports });
      router.push(`/scans/${id}`);
    } catch (err) {
      setRescanError(visitorMessage(err));
      setRescanning(false);
    }
  }

  return (
    <div className="@container space-y-6">
      {/* ---------- Header ---------- */}
      <header className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
        <div className="flex min-w-0 items-center gap-4">
          <span aria-hidden="true" className="grid size-14 flex-none place-items-center rounded-2xl bg-ink text-2xl font-medium text-gold uppercase">
            {scan.site.replace(/^www\./, "")[0]}
          </span>
          <div className="min-w-0">
            <p className="mono-label">Website report</p>
            <h1 className="break-words text-[clamp(1.6rem,1.2rem+1.4vw,2.25rem)] font-medium tracking-[-0.03em]">{scan.site}</h1>
            <p className="text-sm text-muted" suppressHydrationWarning>
              {new Date(scan.finishedAt ?? scan.createdAt).toLocaleString()} · {s.pagesScanned} page{s.pagesScanned === 1 ? "" : "s"} ·{" "}
              <span className="capitalize">{scan.viewports.join(" & ")}</span>
              {s.durationSec !== undefined && ` · scanned in ${s.durationSec}s`}
            </p>
          </div>
        </div>
        <div className="flex flex-none flex-wrap gap-2">
          <button type="button" onClick={rescan} disabled={rescanning} className="btn-ghost">
            <span aria-hidden="true">↻</span> {rescanning ? "Starting…" : "Re-scan"}
          </button>
          <button type="button" onClick={emailMe} className="btn-ghost">
            <span aria-hidden="true">✉</span> Email me
          </button>
          <Link href={`/scans/${scan.id}/fixes`} className="btn-ghost">
            <span aria-hidden="true">☑</span> Fix checklist
          </Link>
          <Link href={`/scans/${scan.id}/report`} className="btn-gold">
            Download report <span aria-hidden="true">↓</span>
          </Link>
        </div>
      </header>
      {rescanError && (
        <p role="alert" className="text-sm font-medium text-[#9a1c1c]">
          {rescanError}
        </p>
      )}

      <HealthHero scan={scan} firstMove={roadmap.now[0] ?? roadmap.next[0]} onOpen={() => setTab("roadmap")} />
      <ScoreStrip scan={scan} onOpen={(d) => setTab(d)} />

      {/* ---------- Tabs ---------- */}
      <div className="sticky top-0 z-30 -mx-4 border-b border-[#e4e6ea] bg-page/95 px-4 backdrop-blur sm:mx-0 sm:px-0">
        <TabList tabs={tabs} active={tab} onSelect={setTab} label="Report sections" />
      </div>

      <TabPanel id="overview" active={tab}>
        <ReleasePanel scan={scan} />
        <EmailReport scan={scan} insights={insights} onChange={reload} />
        <SiteFacts scan={scan} />
        <TechTable data={scan.publicData} />
        <PublicDataPanel data={scan.publicData} site={scan.site} />
        <div className="grid gap-6 lg:grid-cols-2">
          <StuckPoints scan={scan} issues={grouped} onOpen={() => setTab("journey")} />
          <TrackingPanel scan={scan} />
        </div>
        <SpeedPanel scan={scan} />
        <PagesRead scan={scan} />
        <HonestyNote scan={scan} />
        <RepairCta scanId={scan.id} />
      </TabPanel>

      <TabPanel id="roadmap" active={tab}>
        <RoadmapPanel issues={grouped} site={insights?.site ?? null} brief={scan.brief} />
      </TabPanel>

      {areas.map((d) => (
        <TabPanel key={d} id={d} active={tab}>
          {d === "seo" && <SeoPagesTable scan={scan} />}
          {d === "journey" && <JourneyMapView scan={scan} traffic={traffic} />}
          {d === "journey" && <PageAttentionPanel scan={scan} traffic={traffic} />}
          {d === "accessibility" && <ElementReport scan={scan} />}
          <CategoryBreakdown issues={allIssues} domain={d} />
          <IssueExplorer scan={scan} domain={d} issues={grouped} />
          {d === "accessibility" && <ManualChecklist />}
          {d === "security" && (
            <p className="text-sm text-muted">
              Passive checks only: we read what any browser receives (headers, cookies, scripts). This is not a penetration
              test. For a full security audit, talk to Encircle.
            </p>
          )}
        </TabPanel>
      ))}

      <TabPanel id="compare" active={tab}>
        {insights?.competitors.length ? <CompetitorPanel scan={scan} insights={insights} /> : null}
        {/* Only the person who ran the scan may add competitors (each one is a full scan). */}
        {insights?.owner && (
          <AddCompetitors
            scanId={scan.id}
            // Failed competitor scans don't use up a slot.
            slots={2 - insights.competitors.filter((c) => c.status !== "failed").length}
            empty={!insights.competitors.length}
            onAdded={reload}
          />
        )}
      </TabPanel>

      <TabPanel id="data" active={tab}>
        <PublicDataPanel data={scan.publicData} site={scan.site} />
        <DataPanel site={insights?.site ?? null} onChange={reload} />
      </TabPanel>
    </div>
  );
}
