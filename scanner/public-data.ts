// Real, public data about a site, gathered automatically during every scan.
// Nothing here needs the site owner's login, a CSV or a plugin:
//   • Real-visitor speed  – Google Chrome UX Report (CrUX), 28-day field data.
//                           Needs a free GOOGLE_API_KEY; falls back to keyless PageSpeed.
//   • PageSpeed lab test  – Google PageSpeed Insights' Lighthouse run (mobile), same as pagespeed.web.dev.
//                           Keyless requests share a small global daily quota, so set GOOGLE_API_KEY.
//   • Popularity          – Tranco top-1M ranking (research list built from several traffic sources).
//   • Domain age          – RDAP (the public successor to WHOIS).
//   • Site size           – the site's own robots.txt and sitemap.xml.
// Only the scanned site's address is sent to these services, never any user data.
import type { PublicData, RealSpeedMetric } from "../src/lib/types";

type MetricKey = "lcp" | "inp" | "cls" | "fcp" | "ttfb";
type Metrics = Partial<Record<MetricKey, RealSpeedMetric>>;
import { isHostSafe } from "../src/lib/url-safety";

const TIMEOUT = 12_000;
const API_KEY = process.env.GOOGLE_API_KEY || "";

// Identify ourselves honestly; some registries reject anonymous clients.
const UA = "EncircleAccessCheck/1.0 (+https://www.encircletechnologies.com)";

const json = async (url: string, init?: RequestInit) => {
  const res = await fetch(url, {
    ...init,
    headers: { "user-agent": UA, accept: "application/json, application/rdap+json", ...(init?.headers ?? {}) },
    signal: init?.signal ?? AbortSignal.timeout(TIMEOUT),
  });
  return { status: res.status, body: res.ok ? await res.json() : await res.json().catch(() => null) };
};

/** GET a URL on the scanned site, following up to 3 redirects, each checked against private networks. */
async function siteFetch(url: string): Promise<Response | null> {
  let current = url;
  for (let hop = 0; hop < 4; hop++) {
    const u = new URL(current);
    if (!/^https?:$/.test(u.protocol) || !(await isHostSafe(u.hostname))) return null;
    const res = await fetch(current, { redirect: "manual", headers: { "user-agent": UA }, signal: AbortSignal.timeout(TIMEOUT) });
    const loc = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && loc) {
      current = new URL(loc, current).toString();
      continue;
    }
    return res;
  }
  return null;
}

// ------------------------------------------------------------ real-visitor speed
const CRUX_KEYS: Record<string, MetricKey> = {
  largest_contentful_paint: "lcp",
  interaction_to_next_paint: "inp",
  cumulative_layout_shift: "cls",
  first_contentful_paint: "fcp",
  experimental_time_to_first_byte: "ttfb",
};
// Google's published thresholds (good ≤ first, poor > second).
const THRESHOLDS = { lcp: [2500, 4000], inp: [200, 500], cls: [0.1, 0.25], fcp: [1800, 3000], ttfb: [800, 1800] } as const;

function rate(key: keyof typeof THRESHOLDS, p75: number): RealSpeedMetric["rating"] {
  const [good, poor] = THRESHOLDS[key];
  return p75 <= good ? "good" : p75 <= poor ? "needs-improvement" : "poor";
}

/** Core Web Vitals pass = LCP, INP and CLS all "good" at the 75th percentile. */
function withVerdict(metrics: Metrics) {
  const core = [metrics.lcp, metrics.inp, metrics.cls];
  return core.every(Boolean) ? core.every((m) => m!.rating === "good") : undefined;
}

async function cruxApi(url: string): Promise<PublicData["realSpeed"]> {
  // Try the exact page first, then the whole site (origin), like PageSpeed does.
  for (const [scope, body] of [
    ["page", { url, formFactor: "PHONE" }],
    ["site", { origin: new URL(url).origin, formFactor: "PHONE" }],
  ] as const) {
    const r = await json(`https://chromeuxreport.googleapis.com/v1/records:queryRecord?key=${API_KEY}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (r.status === 404) continue; // not enough Chrome traffic at this level
    if (r.status === 429) return { status: "quota" };
    if (r.status !== 200) return { status: "error" };
    const metrics: Metrics = {};
    for (const [k, v] of Object.entries(r.body.record.metrics as Record<string, { percentiles?: { p75: number | string } }>)) {
      const key = CRUX_KEYS[k];
      if (!key || v.percentiles?.p75 === undefined) continue;
      const p75 = Number(v.percentiles.p75);
      metrics[key] = { p75, rating: rate(key, p75) };
    }
    const period = r.body.record.collectionPeriod;
    const fmt = (d: { year: number; month: number; day: number }) => `${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`;
    return {
      status: "ok",
      scope,
      device: "phone",
      metrics,
      passesCoreWebVitals: withVerdict(metrics),
      period: period ? `${fmt(period.firstDate)} to ${fmt(period.lastDate)}` : undefined,
    };
  }
  return { status: "no-data" };
}

type Psi = { status: number; body: any }; // eslint-disable-line @typescript-eslint/no-explicit-any

/** One PageSpeed Insights run (mobile, performance only). Takes 15–40 s: Google runs Lighthouse live. */
async function runPsi(url: string): Promise<Psi> {
  const key = API_KEY ? `&key=${API_KEY}` : "";
  return json(`https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=${encodeURIComponent(url)}&strategy=mobile&category=performance${key}`, {
    signal: AbortSignal.timeout(90_000),
  }).catch(() => ({ status: 0, body: null }));
}

/** Real-visitor data from a PageSpeed answer (used when there's no key for the CrUX API). */
function fieldFromPsi(r: Psi): PublicData["realSpeed"] {
  if (r.status === 429) return { status: API_KEY ? "quota" : "no-key" };
  if (r.status !== 200) return { status: "error" };
  const le = r.body.loadingExperience?.metrics ? r.body.loadingExperience : r.body.originLoadingExperience;
  if (!le?.metrics) return { status: "no-data" };
  const map: Record<string, keyof typeof THRESHOLDS> = {
    LARGEST_CONTENTFUL_PAINT_MS: "lcp",
    INTERACTION_TO_NEXT_PAINT: "inp",
    CUMULATIVE_LAYOUT_SHIFT_SCORE: "cls",
    FIRST_CONTENTFUL_PAINT_MS: "fcp",
    EXPERIMENTAL_TIME_TO_FIRST_BYTE: "ttfb",
  };
  const metrics: Metrics = {};
  for (const [k, v] of Object.entries(le.metrics as Record<string, { percentile: number }>)) {
    const key = map[k];
    if (!key) continue;
    const p75 = key === "cls" ? v.percentile / 100 : v.percentile; // PSI reports CLS × 100
    metrics[key] = { p75, rating: rate(key, p75) };
  }
  return {
    status: "ok",
    scope: le.origin_fallback || le === r.body.originLoadingExperience ? "site" : "page",
    device: "phone",
    metrics,
    passesCoreWebVitals: withVerdict(metrics),
  };
}

/** Google's Lighthouse lab result from the same PageSpeed answer: score and the five lab metrics. */
function labFromPsi(r: Psi): PublicData["lab"] {
  if (r.status === 429) return { status: API_KEY ? "quota" : "no-key" };
  const lh = r.status === 200 ? r.body?.lighthouseResult : null;
  if (!lh?.audits) return { status: "error" };
  const num = (id: string): number | undefined => {
    const v = lh.audits[id]?.numericValue;
    return typeof v === "number" ? v : undefined;
  };
  const score = lh.categories?.performance?.score;
  return {
    status: "ok",
    score: typeof score === "number" ? Math.round(score * 100) : undefined,
    metrics: {
      lcp: num("largest-contentful-paint"),
      fcp: num("first-contentful-paint"),
      tbt: num("total-blocking-time"),
      cls: num("cumulative-layout-shift"),
      si: num("speed-index"),
    },
    lighthouseVersion: lh.lighthouseVersion,
  };
}

/** Field data (CrUX API with a key, else PageSpeed) and Google's lab test, from as few calls as possible. */
async function speedData(url: string): Promise<Pick<PublicData, "realSpeed" | "lab">> {
  try {
    const [psi, crux] = await Promise.all([runPsi(url), API_KEY ? cruxApi(url).catch(() => undefined) : undefined]);
    // The CrUX API is the better field source; PageSpeed's own field block is the fallback.
    const realSpeed = crux && crux.status !== "error" ? crux : fieldFromPsi(psi);
    return { realSpeed, lab: labFromPsi(psi) };
  } catch {
    return { realSpeed: { status: "error" }, lab: { status: "error" } };
  }
}

// ------------------------------------------------------------ popularity, domain, sitemap
/** Registrable-ish domain: strips "www." (good enough for Tranco and RDAP lookups). */
const bareHost = (url: string) => new URL(url).hostname.replace(/^www\./, "");

async function popularity(url: string): Promise<PublicData["popularity"]> {
  try {
    const r = await json(`https://tranco-list.eu/api/ranks/domain/${encodeURIComponent(bareHost(url))}`);
    const ranks = (r.body?.ranks ?? []) as { date: string; rank: number }[];
    if (!ranks.length) return { rank: null };
    const latest = ranks[0];
    const monthAgo = ranks.find((x) => Date.parse(latest.date) - Date.parse(x.date) >= 28 * 864e5) ?? ranks[ranks.length - 1];
    return { rank: latest.rank, date: latest.date, change30d: monthAgo.rank - latest.rank };
  } catch {
    return undefined;
  }
}

async function domainInfo(url: string): Promise<PublicData["domain"]> {
  try {
    const r = await json(`https://rdap.org/domain/${encodeURIComponent(bareHost(url))}`, { redirect: "follow" });
    if (r.status !== 200) return undefined;
    const ev = (action: string) => (r.body.events as { eventAction: string; eventDate: string }[] | undefined)?.find((e) => e.eventAction === action)?.eventDate;
    return { registered: ev("registration"), expires: ev("expiration") };
  } catch {
    return undefined;
  }
}

async function siteMapInfo(url: string): Promise<Pick<PublicData, "robots" | "sitemap">> {
  const origin = new URL(url).origin;
  const out: Pick<PublicData, "robots" | "sitemap"> = {};
  let sitemapUrls: string[] = [];
  try {
    const res = await siteFetch(`${origin}/robots.txt`);
    if (res?.ok && /text\/plain/.test(res.headers.get("content-type") ?? "text/plain")) {
      const text = (await res.text()).slice(0, 200_000);
      // "Disallow: /" under "User-agent: *" hides the whole site from search engines.
      const star = text.split(/user-agent:/i).find((block) => /^\s*\*/.test(block)) ?? "";
      out.robots = { found: true, blocksAll: /^\s*disallow:\s*\/\s*$/im.test(star) };
      sitemapUrls = [...text.matchAll(/^\s*sitemap:\s*(\S+)/gim)].map((m) => m[1]);
    } else out.robots = { found: false };
  } catch {
    /* unreachable robots.txt: leave undefined */
  }
  if (!sitemapUrls.length) sitemapUrls = [`${origin}/sitemap.xml`, `${origin}/sitemap_index.xml`];

  // Count page URLs, following a sitemap index one level (max 8 child sitemaps).
  let pages = 0;
  const urls: string[] = [];
  let found: string | undefined;
  let lastModified: string | undefined;
  const queue = sitemapUrls.slice(0, 3);
  let fetched = 0;
  while (queue.length && fetched < 10) {
    const sm = queue.shift()!;
    fetched++;
    try {
      const res = await siteFetch(sm);
      if (!res?.ok) continue;
      const xml = (await res.text()).slice(0, 5_000_000);
      if (!/<(urlset|sitemapindex)/i.test(xml)) continue;
      found ??= sm;
      const locs = [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1]);
      if (/<sitemapindex/i.test(xml)) queue.push(...locs.slice(0, 8));
      else {
        pages += locs.length;
        urls.push(...locs.slice(0, 500 - urls.length));
      }
      for (const m of xml.matchAll(/<lastmod>\s*([^<\s]+)\s*<\/lastmod>/gi)) if (!lastModified || m[1] > lastModified) lastModified = m[1];
    } catch {
      /* skip unreadable sitemap */
    }
  }
  out.sitemap = found ? { found: true, url: found, pages, lastModified: lastModified?.slice(0, 10), urls } : { found: false };
  return out;
}

/** All public lookups in parallel; each one fails quietly so the scan never breaks. */
export async function gatherPublicData(url: string): Promise<PublicData> {
  const [speed, pop, domain, sm] = await Promise.all([
    speedData(url),
    popularity(url),
    domainInfo(url),
    siteMapInfo(url).catch(() => ({})),
  ]);
  return { fetchedAt: new Date().toISOString(), ...speed, popularity: pop, domain, ...sm };
}
