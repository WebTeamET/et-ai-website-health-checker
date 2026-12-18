// "Page attention": which scanned pages visitors are likely to reach most and
// least, why, and what's wrong on them.
//
// Without analytics this is an ESTIMATE from the site's own link structure
// (menu, home-page links, click depth, how many pages link there). With GA4 /
// Clarity / Search Console data it uses real visits instead. It never invents
// visit numbers.
import type { Scan } from "./types";

export type AttentionLevel = "high" | "medium" | "low";

export interface PageAttention {
  url: string;
  title: string;
  level: AttentionLevel;
  /** 0–100 estimate, or real visits when `real` is set. */
  value: number;
  real?: { value: number; label: string };
  isStart: boolean;
  /** Why this page is easy or hard to reach. */
  reasons: string[];
  /** Problems found on the page that could drive visitors away. */
  problems: string[];
}

export interface AttentionResult {
  pages: PageAttention[];
  usesRealData: boolean;
  /** Sitemap pages not linked from any page we read. */
  hidden: { urls: string[]; total: number; sitemapPages: number } | null;
}

const keyOf = (url: string) => {
  try {
    const u = new URL(url);
    return `${u.hostname.replace(/^www\./, "")}${u.pathname.replace(/\/+$/, "") || "/"}`.toLowerCase();
  } catch {
    return url;
  }
};

export function pageAttention(scan: Scan, traffic: Record<string, { value: number; label: string }> = {}): AttentionResult {
  const ok = scan.pages.filter((p) => !p.error);
  const start = ok[0];
  if (!start) return { pages: [], usesRealData: false, hidden: null };

  const linksOf = new Map(ok.map((p) => [p.url, new Set((p.journeyLinks ?? []).map(keyOf))]));
  const menu = start.journey?.navHrefs ? new Set(start.journey.navHrefs.map(keyOf)) : null; // null = older scan, no menu data
  const others = ok.length - 1;

  // Click depth from the start page, following links between scanned pages.
  const depth = new Map<string, number>([[keyOf(start.url), 0]]);
  let frontier = [start];
  for (let d = 1; d <= 5 && frontier.length; d++) {
    const next: typeof frontier = [];
    for (const p of frontier) {
      for (const q of ok) {
        const k = keyOf(q.url);
        if (!depth.has(k) && linksOf.get(p.url)?.has(k)) {
          depth.set(k, d);
          next.push(q);
        }
      }
    }
    frontier = next;
  }

  const usesRealData = ok.some((p) => traffic[p.url]);

  const pages: PageAttention[] = ok.map((p) => {
    const k = keyOf(p.url);
    const isStart = p === start;
    const inMenu = menu ? menu.has(k) : undefined;
    const fromHome = isStart || !!linksOf.get(start.url)?.has(k);
    const inbound = ok.filter((q) => q !== p && linksOf.get(q.url)?.has(k)).length;
    const viaButton = ok.some((q) => q !== p && q.journey?.ctas.some((c) => !c.inNav && keyOf(c.href) === k));
    const dep = depth.get(k);

    // Estimate: the start page gets the most visitors; menu and home links matter most after that.
    const estimate = isStart
      ? 100
      : Math.round(
          (inMenu ? 35 : 0) + (fromHome ? 20 : 0) + (viaButton ? 10 : 0) + (others ? (inbound / others) * 25 : 0) + (dep === 1 ? 10 : dep === 2 ? 5 : 0),
        );

    const reasons: string[] = [];
    if (isStart) reasons.push("Start page: where the scan, and most visitors, begin");
    else {
      if (inMenu === true) reasons.push("In the main menu");
      if (inMenu === false) reasons.push("Not in the main menu");
      if (fromHome) reasons.push("Linked from the home page");
      else reasons.push("Not linked from the home page");
      if (dep === undefined) reasons.push("Can't be reached by clicking from the home page (through the pages we read)");
      else if (dep >= 3) reasons.push(`${dep} clicks from the home page`);
      if (others) reasons.push(inbound <= 1 ? `Linked from only ${inbound} of ${others} other pages` : `Linked from ${inbound} of ${others} other pages`);
      if (viaButton) reasons.push("A button on another page leads here");
    }

    const problems: string[] = [];
    if (p.loadMs && p.loadMs > 4000) problems.push(`Slow: ${(p.loadMs / 1000).toFixed(1)} s to load`);
    const a11y = new Set(p.issues.filter((i) => (i.domain ?? "accessibility") === "accessibility" && i.source === "automated").map((i) => i.ruleId)).size;
    if (a11y) problems.push(`${a11y} accessibility error${a11y === 1 ? "" : "s"}`);
    const broken = p.issues.filter((i) => i.domain === "errors" && i.source === "automated");
    for (const b of broken) problems.push(b.title);
    for (const c of p.issues.filter((i) => i.source === "observed")) problems.push(c.title);
    if (!p.journey?.ctas.length && !isStart) problems.push("No clear next step for the visitor");

    return {
      url: p.url,
      title: p.journey?.h1 || p.title,
      level: "low",
      value: traffic[p.url]?.value ?? estimate,
      real: traffic[p.url],
      isStart,
      reasons,
      problems: [...new Set(problems)].slice(0, 5),
    };
  });

  // Levels: thresholds for the estimate; thirds of the range for real data.
  if (usesRealData) {
    const sorted = [...pages].sort((a, b) => (b.real?.value ?? 0) - (a.real?.value ?? 0));
    sorted.forEach((p, i) => (p.level = i < sorted.length / 3 ? "high" : i < (2 * sorted.length) / 3 ? "medium" : "low"));
  } else {
    for (const p of pages) p.level = p.value >= 60 ? "high" : p.value >= 30 ? "medium" : "low";
  }
  pages.sort((a, b) => (usesRealData ? (b.real?.value ?? 0) - (a.real?.value ?? 0) : b.value - a.value));

  // Sitemap pages that none of the scanned pages link to: findable only via search or a direct link.
  let hidden: AttentionResult["hidden"] = null;
  const sm = scan.publicData?.sitemap;
  if (sm?.found && sm.urls?.length) {
    const host = new URL(scan.url).hostname.replace(/^www\./, "");
    const linked = new Set<string>(ok.map((p) => keyOf(p.url)));
    for (const set of linksOf.values()) for (const k of set) linked.add(k);
    const orphans = sm.urls.filter((u) => {
      try {
        return new URL(u).hostname.replace(/^www\./, "") === host && !linked.has(keyOf(u));
      } catch {
        return false;
      }
    });
    hidden = { urls: orphans.slice(0, 12), total: orphans.length, sitemapPages: sm.pages ?? sm.urls.length };
  }

  return { pages, usesRealData, hidden };
}
