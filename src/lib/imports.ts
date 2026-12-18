// Reads exported CSV reports from GA4, Search Console, Microsoft Clarity and
// Google Ads, and turns them into per-page numbers.
//
// Why CSV first: it needs no OAuth app, no Google verification and no stored
// client credentials. Read-only API connections can replace it later and
// produce the same PageMetrics shape.
import type { DataImport, DataSource, PageMetrics } from "./types";

export const SOURCE_INFO: Record<DataSource, { name: string; adds: string; howTo: string; metrics: string[] }> = {
  ga4: {
    name: "Google Analytics 4",
    adds: "Visits per page, so fixes on your busiest pages rank first.",
    howTo: "Reports → Engagement → Pages and screens → Share this report (↗) → Download file → CSV.",
    metrics: ["views", "sessions", "users"],
  },
  gsc: {
    name: "Google Search Console",
    adds: "Search clicks and impressions per page, to protect the pages that bring organic traffic.",
    howTo: "Performance → Search results → Pages tab → Export → Download CSV (use the Pages.csv file).",
    metrics: ["clicks", "impressions"],
  },
  clarity: {
    name: "Microsoft Clarity",
    adds: "Rage clicks, dead clicks and quick backs, which often point at the same broken controls.",
    howTo: "Dashboard → filter by URL → Export (CSV), or Settings → Data export.",
    metrics: ["sessions", "rage clicks", "dead clicks", "quick backs"],
  },
  ads: {
    name: "Google Ads",
    adds: "Paid clicks and cost per landing page, to show where accessibility issues waste ad spend.",
    howTo: "Campaigns → Landing pages → Download (↓) → .csv.",
    metrics: ["clicks", "cost"],
  },
};

/** Minimal CSV parser: handles quoted fields, commas and quotes inside quotes. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === "," || c === "\t") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/** "/Pricing/?utm=x" or "https://site.com/pricing" → "/pricing" */
export function normalisePath(value: string): string {
  let v = value.trim();
  try {
    if (/^https?:\/\//i.test(v)) v = new URL(v).pathname;
  } catch {
    /* keep as-is */
  }
  v = v.split(/[?#]/)[0].toLowerCase();
  if (!v.startsWith("/")) v = `/${v}`;
  return v.length > 1 ? v.replace(/\/+$/, "") : v;
}

function toNumber(v: string): number {
  // "1,234", "₹1,234.50", "12.5%" → numbers
  const n = parseFloat(v.replace(/[^0-9.\-]/g, ""));
  return Number.isFinite(n) ? n : 0;
}

const PAGE_HEADER = /page path|page|url|landing page|final url|top pages|screen/i;

// Header text → our metric name. First match wins.
const METRIC_HEADERS: [RegExp, string][] = [
  [/^views$|screen page views/i, "views"],
  [/^sessions$/i, "sessions"],
  [/active users|^users$|total users/i, "users"],
  [/^clicks$|^url clicks$/i, "clicks"],
  [/impr/i, "impressions"],
  [/rage/i, "rage clicks"],
  [/dead/i, "dead clicks"],
  [/quick ?back/i, "quick backs"],
  [/^cost$|cost \(/i, "cost"],
  [/conversions?$/i, "conversions"],
];

export class ImportError extends Error {}

export function parseReport(source: DataSource, fileName: string, text: string): DataImport {
  // GA4 exports start with "#" comment lines; drop them and blank lines.
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim() && !l.startsWith("#"));
  const rows = parseCsv(lines.join("\n"));
  if (rows.length < 2) throw new ImportError("The file has no data rows.");

  // Find the header row: the first row containing a page/URL column.
  const headerIdx = rows.findIndex((r) => r.some((h) => PAGE_HEADER.test(h)));
  if (headerIdx === -1) throw new ImportError("We couldn't find a page or URL column in this file.");
  const header = rows[headerIdx].map((h) => h.trim());
  const pageCol = header.findIndex((h) => PAGE_HEADER.test(h));

  const metricCols: { idx: number; name: string }[] = [];
  header.forEach((h, idx) => {
    if (idx === pageCol) return;
    const match = METRIC_HEADERS.find(([re]) => re.test(h));
    if (match && !metricCols.some((m) => m.name === match[1])) metricCols.push({ idx, name: match[1] });
  });
  if (!metricCols.length) throw new ImportError("We couldn't find any metric columns (views, sessions, clicks…).");

  // Sum rows that normalise to the same path (e.g. with and without a trailing slash).
  const byPath = new Map<string, Record<string, number>>();
  for (const r of rows.slice(headerIdx + 1)) {
    const raw = r[pageCol];
    if (!raw || /^(total|grand total)/i.test(raw)) continue;
    const p = normalisePath(raw);
    const m = byPath.get(p) ?? {};
    for (const col of metricCols) m[col.name] = (m[col.name] ?? 0) + toNumber(r[col.idx] ?? "");
    byPath.set(p, m);
  }
  if (!byPath.size) throw new ImportError("No page rows were found.");

  const out: PageMetrics[] = [...byPath.entries()].map(([path, metrics]) => ({ path, metrics }));
  return {
    source,
    fileName,
    importedAt: new Date().toISOString(),
    rows: out,
    columns: metricCols.map((c) => c.name),
  };
}

/** Main "reach" number for a page: the best traffic signal available. */
export function trafficFor(
  imports: Partial<Record<DataSource, DataImport>>,
  pageUrl: string,
): { value: number; label: string } | null {
  const p = normalisePath(pageUrl);
  const pick = (src: DataSource, metric: string, label: string) => {
    const row = imports[src]?.rows.find((r) => r.path === p);
    const v = row?.metrics[metric];
    return v ? { value: v, label } : null;
  };
  return (
    pick("ga4", "sessions", "sessions") ??
    pick("ga4", "views", "views") ??
    pick("clarity", "sessions", "sessions") ??
    pick("gsc", "clicks", "search clicks") ??
    pick("ads", "clicks", "ad clicks")
  );
}
