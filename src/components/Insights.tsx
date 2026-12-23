"use client";

import { scoreBand } from "@/lib/scoring";

// Panels that refine a scan with more context:
//   RoadmapPanel     ranked Now / Next / Later plan (uses imported traffic if present)
//   CompetitorPanel  side-by-side benchmark with competitor scans
//   DataPanel        optional CSV imports from GA4, Search Console, Clarity, Ads
import { useCallback, useEffect, useState } from "react";
import type { DataSource, PublicData, Scan, ScanSummary, SiteView } from "@/lib/types";
import type { GroupedIssue } from "@/lib/group";
import type { ScanDiff } from "@/lib/diff";
import { buildRoadmap, EFFORT_INFO, timeLabel, type RoadmapItem } from "@/lib/roadmap";
import { SOURCE_INFO } from "@/lib/imports";
import { ImpactBadge } from "./Badges";
import { GoogleConnect } from "./GoogleConnect";
import { SORRY } from "@/lib/messages";

export interface Insights {
  history: { id: string; createdAt: string; score: number; health: number; trigger?: string }[];
  baseline: ScanDiff | null;
  previous: ScanDiff | null;
  competitors: { id: string; url: string; site: string; status: string; summary?: ScanSummary; error?: string; publicData?: PublicData }[];
  /** Shared settings plus only this visitor's own private data. */
  site: SiteView | null;
  /** True when this visitor ran the scan (may add competitors). */
  owner: boolean;
}

/** Loads insights (null = not yet: the report is still locked); keeps polling while competitor scans are still running. */
export function useInsights(scanId: string | null) {
  const [data, setData] = useState<Insights | null>(null);
  const load = useCallback(async () => {
    if (!scanId) return;
    const res = await fetch(`/api/scans/${scanId}/insights`, { cache: "no-store" });
    if (res.ok) setData(await res.json());
  }, [scanId]);

  useEffect(() => {
    // Initial load runs once the effect fires; the async setState is intentional.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const pending = data?.competitors.some((c) => c.status === "queued" || c.status === "running");
  useEffect(() => {
    if (!pending) return;
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [pending, load]);

  return { data, reload: load };
}

function Panel({ id, label, title, children, aside }: { id: string; label: string; title: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="card p-6">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="mono-label">{label}</p>
          <h2 id={id} className="mt-1 text-2xl font-medium tracking-[-0.02em]">
            {title}
          </h2>
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

// ---------------------------------------------------------------- Roadmap
export function RoadmapPanel({ issues, site, brief }: { issues: GroupedIssue[]; site: SiteView | null; brief?: Scan["brief"] }) {
  const roadmap = buildRoadmap(issues, site?.imports ?? {}, brief);
  const lanes = [
    { key: "now", title: "Now", hint: brief && brief.goal !== "all" ? "Your goal, launch blockers and quick wins" : "Launch blockers and quick wins", items: roadmap.now },
    { key: "next", title: "Next", hint: "Serious issues for the next sprint", items: roadmap.next },
    { key: "later", title: "Later", hint: "Improvements when time allows", items: roadmap.later },
  ];
  if (!roadmap.now.length && !roadmap.next.length && !roadmap.later.length) return null;

  return (
    <Panel
      id="roadmap-heading"
      label="Improvement roadmap"
      title="What to fix, in order"
      aside={
        <p className="text-sm text-muted">
          Estimated effort: <strong className="text-ink">{timeLabel(roadmap.hours)}</strong>
          {roadmap.usesTraffic ? " · ranked by your traffic data" : " · add traffic data below to rank by visits"}
        </p>
      }
    >
      <div className="grid gap-4 @4xl:grid-cols-3">
        {lanes.map((lane) => (
          <div key={lane.key} className="min-w-0">
            <h3 className="flex items-baseline gap-2">
              <span className="text-lg font-medium">{lane.title}</span>
              <span className="text-sm text-muted">{lane.hint}</span>
            </h3>
            {lane.items.length === 0 ? (
              <p className="tile mt-3 p-4 text-sm text-muted">Nothing here.</p>
            ) : (
              <ol className="mt-3 space-y-2">
                {lane.items.map((item, i) => (
                  <RoadmapCard key={item.issue.id} item={item} rank={i + 1} />
                ))}
              </ol>
            )}
          </div>
        ))}
      </div>
    </Panel>
  );
}

function RoadmapCard({ item, rank }: { item: RoadmapItem; rank: number }) {
  const { issue } = item;
  return (
    <li className="tile p-4">
      <div className="flex items-start gap-3">
        <span className="font-mono text-xs text-gold-text">{String(rank).padStart(2, "0")}</span>
        <div className="min-w-0 flex-1">
          <p className="font-medium leading-snug">{issue.title}</p>
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
            <ImpactBadge impact={issue.impact} />
            <span className="rounded-full border border-ink/15 bg-white px-2 py-0.5">{EFFORT_INFO[item.effort].label}</span>
            {item.quickWin && <span className="rounded-full bg-gold px-2 py-0.5 font-medium text-ink">Quick win</span>}
          </div>
          <p className="mt-2 text-xs text-muted">
            {issue.pages.length} page{issue.pages.length === 1 ? "" : "s"} · {issue.totalNodes} element
            {issue.totalNodes === 1 ? "" : "s"}
            {item.reach && ` · ${item.reach.value.toLocaleString()} ${item.reach.label} reach these pages`}
          </p>
          {item.signals.map((s) => (
            <p key={s} className="mt-1 text-xs text-gold-text">
              {s}
            </p>
          ))}
        </div>
      </div>
    </li>
  );
}

// ------------------------------------------------------------ Competitors
export function CompetitorPanel({ scan, insights }: { scan: Scan; insights: Insights | null }) {
  if (!insights?.competitors.length) return null;
  const rows = [
    { id: scan.id, site: scan.site, url: scan.url, status: "done", summary: scan.summary, you: true, error: undefined as string | undefined, publicData: scan.publicData },
    ...insights.competitors.map((c) => ({ ...c, you: false })),
  ];
  // A failed scan may still carry an empty summary; never show it as a score of 0.
  const done = rows.filter((r) => r.status === "done" && r.summary);
  type Col = { key: string; label: string; get: (s: ScanSummary) => number; higherIsBetter: boolean; score?: boolean };
  const cols: Col[] = [
    { key: "health", label: "Health", get: (x) => (x.scores ? Math.round((x.scores.accessibility + x.scores.security + x.scores.errors) / 3) : x.score), higherIsBetter: true, score: true },
    { key: "a11y", label: "Accessibility", get: (x) => x.scores?.accessibility ?? x.score, higherIsBetter: true, score: true },
    { key: "sec", label: "Security", get: (x) => x.scores?.security ?? 0, higherIsBetter: true, score: true },
    { key: "err", label: "Errors", get: (x) => x.scores?.errors ?? 0, higherIsBetter: true, score: true },
    { key: "blockers", label: "Launch blockers", get: (x) => x.byRelease.blocker, higherIsBetter: false },
    { key: "issues", label: "Errors found", get: (x) => x.totalIssues, higherIsBetter: false },
  ];
  const bestOf = (c: Col) => {
    const vals = done.map((r) => c.get(r.summary!));
    return c.higherIsBetter ? Math.max(...vals) : Math.min(...vals);
  };
  const tone = (v: number) => {
    const t = scoreBand(v).tone;
    return t === "good" ? "text-[#1f6b45]" : t === "fair" ? "text-gold-text" : "text-[#9a3412]";
  };

  return (
    <Panel id="competitors-heading" label="Competitor benchmark" title="How you compare">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="font-mono text-xs tracking-[0.08em] text-muted uppercase">
            <tr>
              <th scope="col" className="py-2 pr-4 font-normal">Site</th>
              <th scope="col" className="py-2 pr-4 font-normal whitespace-nowrap">Popularity</th>
              <th scope="col" className="py-2 pr-4 font-normal whitespace-nowrap">Real speed</th>
              {cols.map((c) => (
                <th key={c.key} scope="col" className="py-2 pr-4 font-normal whitespace-nowrap">
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={`border-t border-line ${r.you ? "bg-gold-wash/60" : ""}`}>
                <th scope="row" className="max-w-xs py-3 pr-4 font-medium">
                  {labelFor(r, rows)} {r.you && <span className="ml-1 font-mono text-xs text-gold-text uppercase">You</span>}
                </th>
                <td className="py-3 pr-4 whitespace-nowrap">
                  {r.publicData?.popularity?.rank ? `#${r.publicData.popularity.rank.toLocaleString()}` : r.publicData?.popularity ? "Not top 1M" : "—"}
                </td>
                <td className="py-3 pr-4 whitespace-nowrap">
                  {r.publicData?.realSpeed?.passesCoreWebVitals === true ? (
                    <span className="text-[#1f6b45]">✓ Passes</span>
                  ) : r.publicData?.realSpeed?.passesCoreWebVitals === false ? (
                    <span className="text-[#9a1c1c]">✕ Fails</span>
                  ) : (
                    <span className="text-muted">No data</span>
                  )}
                </td>
                {r.status === "done" && r.summary ? (
                  cols.map((c) => {
                    const v = c.get(r.summary!);
                    const isBest = done.length > 1 && v === bestOf(c);
                    return (
                      <td key={c.key} className="py-3 pr-4">
                        <span className={`${c.score ? `text-lg font-medium ${tone(v)}` : ""}`}>{v}</span>
                        {isBest && (
                          <span className="ml-1.5 rounded-full bg-[#f0faf4] px-1.5 py-0.5 text-xs font-semibold text-[#1f6b45]">
                            Best
                          </span>
                        )}
                      </td>
                    );
                  })
                ) : (
                  <td colSpan={cols.length} className="py-3 pr-4">
                    {r.status === "failed" ? (
                      <span className="text-[#9a1c1c]">Couldn&apos;t scan: {r.error ?? "unknown error"}</span>
                    ) : (
                      <span className="text-muted">Scanning… results appear here automatically.</span>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-muted">
        Competitors are scanned with the same pages, devices and checks. Scores compare confirmed errors only; health is the
        average of accessibility, security and errors. Popularity is the Tranco ranking; real speed is Google&apos;s Core Web
        Vitals from real Chrome visitors.
      </p>
    </Panel>
  );
}

/** Hostname, plus the path when two rows share a host (e.g. sub-sites on one domain). */
function labelFor(row: { site: string; url?: string }, rows: { site: string }[]): string {
  if (rows.filter((r) => r.site === row.site).length < 2 || !row.url) return row.site;
  try {
    return `${row.site}${new URL(row.url).pathname}`;
  } catch {
    return row.site;
  }
}

// --------------------------------------------------------------- Progress
export function DataPanel({ site, onChange }: { site: SiteView | null; onChange: () => void }) {
  const [clearing, setClearing] = useState(false);
  const [cleared, setCleared] = useState<"ok" | "failed" | null>(null);

  const csvs = Object.values(site?.imports ?? {}).filter((d) => d.via !== "api");
  // Reload when the next file expires, so a page left open doesn't keep showing deleted data.
  const nextExpiry = csvs.map((d) => d.expiresAt).filter((x) => x !== undefined).sort()[0];
  useEffect(() => {
    if (!nextExpiry) return;
    // Browsers can't time more than about 24 days ahead, so cap the wait.
    const wait = Math.min(Math.max(Date.parse(nextExpiry) - Date.now(), 0) + 1000, 2 ** 31 - 1);
    const t = setTimeout(onChange, wait);
    return () => clearTimeout(t);
  }, [nextExpiry, onChange]);

  if (!site) return null;

  async function clearAll() {
    setClearing(true);
    setCleared(null);
    const res = await fetch(`/api/sites/${encodeURIComponent(site!.site)}/imports?source=all`, { method: "DELETE" }).catch(() => null);
    setCleared(res?.ok ? "ok" : "failed");
    setClearing(false);
    if (res?.ok) onChange();
  }

  // Analytics are private to the person who ran the scan; shared-link viewers never see or change them.
  if (!site.canManage) {
    return (
      <p className="card p-6 text-sm text-muted">
        This report was shared with you. Only the person who ran the scan can add analytics data. Run your own scan to connect yours.
      </p>
    );
  }
  return (
    <Panel
      id="data-heading"
      label="Go deeper (optional)"
      title="Add your own analytics for visit-level detail"
      aside={
        <p className="max-w-sm text-sm text-muted">
          Optional. Your own exports add what only you can see: visits per page, rage clicks and ad spend. No passwords
          needed.
        </p>
      }
    >
      <GoogleConnect site={site} onChange={onChange} />
      <div className="mt-6 mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium">Or upload CSV exports</p>
          <p className="text-sm text-muted">
            Uploaded data is deleted automatically after {site.csvHours} hour{site.csvHours === 1 ? "" : "s"}.
            {!csvs.length && " No client data found right now."}
          </p>
        </div>
        {csvs.length > 0 && (
          <button type="button" onClick={clearAll} disabled={clearing} className="btn-ghost h-9 text-sm">
            {clearing ? "Deleting…" : "Delete all CSV data now"}
          </button>
        )}
      </div>
      <p role="status" className={cleared ? `mb-3 text-sm font-medium ${cleared === "ok" ? "text-[#1f6b45]" : "text-[#9a1c1c]"}` : "sr-only"}>
        {cleared === "ok" && !csvs.length && "✓ All CSV data was deleted."}
        {cleared === "failed" && "We couldn't delete the data. Please try again."}
      </p>
      <div className="grid gap-3 @2xl:grid-cols-2 @5xl:grid-cols-4">
        {(Object.keys(SOURCE_INFO) as DataSource[]).map((source) => (
          <SourceCard key={source} source={source} site={site} onChange={onChange} />
        ))}
      </div>
    </Panel>
  );
}

function SourceCard({ source, site, onChange }: { source: DataSource; site: SiteView; onChange: () => void }) {
  const info = SOURCE_INFO[source];
  const current = site.imports[source];
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const inputId = `upload-${source}`;

  async function upload(file: File) {
    setBusy(true);
    setMessage("");
    const form = new FormData();
    form.set("source", source);
    form.set("file", file);
    const res = await fetch(`/api/sites/${encodeURIComponent(site.site)}/imports`, { method: "POST", body: form });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    setMessage(res.ok ? `Imported ${data.rows} pages (${data.columns.join(", ")}).` : data.error ?? SORRY);
    if (res.ok) onChange();
  }

  async function remove() {
    const res = await fetch(`/api/sites/${encodeURIComponent(site.site)}/imports?source=${source}`, { method: "DELETE" }).catch(() => null);
    setMessage(res?.ok ? "Deleted." : "Couldn't delete this data. Please try again.");
    if (res?.ok) onChange();
  }

  return (
    <div className={`flex flex-col rounded-2xl p-4 ${current ? "border border-gold/60 bg-gold-wash/70" : "tile"}`}>
      <p className="font-medium">{info.name}</p>
      <p className="mt-1 text-sm text-muted">{info.adds}</p>
      <details className="mt-2 text-xs">
        <summary className="cursor-pointer font-medium text-gold-text">How to export</summary>
        <p className="mt-1 text-muted">{info.howTo}</p>
      </details>
      <div className="mt-auto pt-4">
        {current ? (
          <div className="text-xs">
            <p>
              <span aria-hidden="true">✓ </span>
              {current.fileName} · {current.rows.length} pages
            </p>
            {current.expiresAt && <p className="mt-1 text-muted">Deletes automatically: {new Date(current.expiresAt).toLocaleString()}</p>}
            <button type="button" onClick={remove} className="mt-1 font-medium text-gold-text underline">
              Remove<span className="sr-only"> {info.name} data</span>
            </button>
          </div>
        ) : (
          <>
            <label htmlFor={inputId} className="btn-ghost h-9 cursor-pointer text-sm">
              {busy ? "Uploading…" : "Upload CSV"}
            </label>
            <input
              id={inputId}
              type="file"
              accept=".csv,.tsv,text/csv"
              className="sr-only"
              disabled={busy}
              onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
            />
          </>
        )}
        {message && (
          <p role="status" className="mt-2 text-xs">
            {message}
          </p>
        )}
      </div>
    </div>
  );
}
