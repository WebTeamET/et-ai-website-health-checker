// The scanner itself: runs queued scans and the related chores. Used by two callers:
// scanner/worker.ts (a process that loops for ever) and, on Vercel, by the web
// app after it has sent its response (src/lib/run-scans.ts).
import { devices, type Browser, type BrowserContextOptions } from "playwright";
import { openPage, scanPage, type RawPageScan } from "./scan-page";
import { randomUUID } from "node:crypto";
import {
  claimScan,
  createScan,
  deleteExpiredCsvData,
  deleteExpiredLeads,
  getLead,
  getScan,
  getSite,
  leadIdsWithReportDue,
  listScans,
  listSites,
  nextQueuedScan,
  releaseScan,
  requeueStale,
  saveLead,
  saveScan,
  saveShots,
  saveSite,
  touchClaim,
} from "../src/lib/store";
import { launchBrowser } from "../src/lib/browser";
import { isHostSafe } from "../src/lib/url-safety";
import { repairSummary } from "../src/lib/repair";
import { overallHealth, pageScores, seoRead, summarise } from "../src/lib/scoring";
import { siteSecurity } from "./security";
import { brokenLinks } from "./errors";
import type { RawIssue } from "./findings";
import { buildJourneyMap, journeyConcerns } from "./journey";
import { gatherPublicData } from "./public-data";
import { checkVersions } from "./tech";
import { siteSeo } from "./seo";
import { appUrl, changeAlertEmail, leadInbox, leadNotifyEmail, scanReadyEmail, sendEmail } from "../src/lib/email";
import { diffScans } from "../src/lib/diff";
import type { Issue, PageResult, Scan, ScanErrorCode, Viewport } from "../src/lib/types";

const SKIP_EXT = /\.(pdf|jpe?g|png|gif|svg|webp|zip|docx?|xlsx?|pptx?|mp4|mp3|xml|json|txt)$/i;

// Use the iPhone 13 profile (390px, touch, mobile UA) but in Chromium.
const iphone: BrowserContextOptions = { ...devices["iPhone 13"] };
delete (iphone as { defaultBrowserType?: string }).defaultBrowserType;
const VIEWPORTS: Record<Viewport, BrowserContextOptions> = {
  desktop: { viewport: { width: 1440, height: 900 } },
  mobile: iphone,
};

let browser: Browser | null = null;

export async function closeBrowser() {
  await browser?.close().catch(() => undefined);
  browser = null;
}

async function getBrowser(): Promise<Browser> {
  if (!browser?.isConnected()) browser = await launchBrowser();
  return browser;
}

// Identify the scanner honestly so site owners can recognise and allow it in their
// firewall (e.g. a Cloudflare WAF "Skip" rule on User-Agent contains "EncircleAccessCheck").
export const SCANNER_TAG = "EncircleAccessCheck/1.0 (+https://www.encircletechnologies.com)";
const uaCache = new Map<Viewport, string>();
async function scannerUserAgent(viewport: Viewport): Promise<string> {
  const cached = uaCache.get(viewport);
  if (cached) return cached;
  let base = VIEWPORTS[viewport].userAgent;
  if (!base) {
    const ctx = await (await getBrowser()).newContext();
    base = await (await ctx.newPage()).evaluate(() => navigator.userAgent);
    await ctx.close();
  }
  const ua = `${base} ${SCANNER_TAG}`;
  uaCache.set(viewport, ua);
  return ua;
}

const BUSINESS_PATH = /contact|get-in-touch|enquir|quote|book|appointment|service|solution|product|shop|pricing|plans|demo|checkout/i;

/** Same-site links from the start page, for "whole site" scans. */
function pickPages(start: string, links: string[], max: number): string[] {
  const origin = new URL(start);
  const bare = (h: string) => h.replace(/^www\./, "");
  // Pages in the same folder as the start URL come first, so scanning
  // example.com/shop/ checks shop pages before the rest of the site.
  const folder = origin.pathname.replace(/[^/]*$/, "");
  const candidates: { url: string; near: boolean }[] = [];
  const seen = new Set<string>([start]);
  for (const href of links) {
    try {
      const u = new URL(href);
      if (!/^https?:$/.test(u.protocol) || bare(u.hostname) !== bare(origin.hostname)) continue;
      if (SKIP_EXT.test(u.pathname)) continue;
      u.hash = "";
      const key = u.toString();
      if (seen.has(key)) continue;
      seen.add(key);
      candidates.push({ url: key, near: u.pathname.startsWith(folder) });
    } catch {
      /* ignore malformed hrefs */
    }
  }
  // Business pages first (they make up the journey), then pages in the same folder.
  const business = (u: string) => (BUSINESS_PATH.test(new URL(u).pathname) ? 2 : 0);
  candidates.sort((a, b) => business(b.url) + Number(b.near) - (business(a.url) + Number(a.near))); // stable sort keeps page order
  return [start, ...candidates.slice(0, max - 1).map((c) => c.url)];
}

/** Merge desktop + mobile findings: same rule and source → one issue. */
function mergeViewports(scans: { viewport: Viewport; result: RawPageScan }[], pageIndex: number): Issue[] {
  const merged = new Map<string, Issue>();
  for (const { viewport, result } of scans) {
    for (const raw of result.issues) {
      const key = `${raw.ruleId}:${raw.source}`;
      const existing = merged.get(key);
      if (!existing) {
        merged.set(key, { ...raw, id: `${pageIndex}:${key}`, viewports: [viewport], nodes: [...raw.nodes] });
        continue;
      }
      if (!existing.viewports.includes(viewport)) existing.viewports.push(viewport);
      if (raw.total !== undefined) existing.total = Math.max(existing.total ?? 0, raw.total);
      const targets = new Set(existing.nodes.map((n) => n.target));
      for (const node of raw.nodes) if (!targets.has(node.target)) existing.nodes.push(node);
    }
  }
  return [...merged.values()];
}

async function scanOnePage(
  scan: Scan,
  url: string,
  pageIndex: number,
  linkCache: Map<string, number>,
): Promise<{ page: PageResult; links: string[]; tech: Awaited<ReturnType<typeof scanPage>>["tech"] }> {
  const b = await getBrowser();

  // Desktop and mobile load in parallel (separate browser contexts).
  // Security and error checks run once, in the first viewport's load.
  const perViewport = await Promise.all(
    scan.viewports.map(async (viewport, vi) => {
      const context = await b.newContext({
        ...VIEWPORTS[viewport],
        userAgent: await scannerUserAgent(viewport),
        // Service workers can make requests our route filter below doesn't see. Block them.
        serviceWorkers: "block",
      });
      // Block requests (incl. redirects and sub-resources) to private networks.
      await context.route("**/*", async (route) => {
        const target = new URL(route.request().url());
        if (/^https?:$/.test(target.protocol) && !(await isHostSafe(target.hostname))) {
          return route.abort("blockedbyclient");
        }
        return route.continue();
      });
      // WebSockets bypass context.route, so check them separately: a scanned page
      // must not be able to open a socket to our private network.
      await context.routeWebSocket(/.*/, async (ws) => {
        const target = new URL(ws.url());
        if (!(await isHostSafe(target.hostname))) return ws.close({ code: 1008, reason: "Blocked by scanner" });
        ws.connectToServer();
      });
      try {
        const opened = await openPage(context, url);
        return { viewport, result: await scanPage(opened, viewport, vi === 0) };
      } finally {
        await context.close();
      }
    }),
  );

  const first = perViewport[0].result;
  const extra = await brokenLinks(first.url, first.links, linkCache);
  const desktopJourney = perViewport.find((p) => p.viewport === "desktop")?.result.journey;
  const mobileJourney = perViewport.find((p) => p.viewport === "mobile")?.result.journey;
  extra.push(...journeyConcerns(desktopJourney, mobileJourney));
  for (const issue of extra) perViewport[0].result.issues.push(issue);
  const origin = new URL(first.url).hostname.replace(/^www\./, "");
  const sameSite = first.links.filter((l) => {
    try {
      return new URL(l).hostname.replace(/^www\./, "") === origin;
    } catch {
      return false;
    }
  });

  const issues = mergeViewports(perViewport, pageIndex);
  // Element pictures go to their own table; a failure here never fails the scan.
  const shots = perViewport.find((p) => p.result.shots)?.result.shots;
  if (shots && Object.keys(shots).length) {
    await saveShots(scan.id, shots).catch((e) => console.warn("[worker] Could not save element pictures:", e instanceof Error ? e.message : e));
  }
  scan.engineVersion = first.engineVersion;
  const scores = pageScores(issues, first.seo);
  return {
    page: {
      url: first.url,
      title: first.title,
      score: scores.accessibility,
      scores,
      issues,
      viewports: scan.viewports,
      loadMs: first.loadMs,
      vitals: first.vitals,
      tracking: first.tracking,
      tech: first.tech?.map((t) => t.name),
      journey: desktopJourney ?? mobileJourney,
      journeyLinks: [...new Set(sameSite)].slice(0, 150),
      seo: first.seo,
      elementFacts: first.elementFacts,
    },
    links: first.links,
    tech: first.tech,
  };
}

/** Turn browser errors into something a site owner can act on. */
function friendlyError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw === "PAGE_TIME_LIMIT") return TOOK_TOO_LONG;
  if (/^BOT_PROTECTION/.test(raw))
    return "This site's firewall blocked our scanner (it shows automated visitors a security check). The site owner can allow the scanner, then scan again.";
  if (/ERR_NAME_NOT_RESOLVED/.test(raw)) return "We couldn't find this domain. Check the spelling.";
  if (/ERR_BLOCKED_BY_CLIENT/.test(raw)) return "This address points to a private network, so it can't be scanned.";
  if (/ERR_CONNECTION_REFUSED|ERR_CONNECTION_RESET/.test(raw)) return "The server refused the connection.";
  if (/ERR_CERT|SSL/.test(raw)) return "The site's security certificate isn't valid.";
  if (/Timeout|timed out/i.test(raw)) return "The page took too long to load (over 30 seconds).";
  const status = /HTTP (\d+)/.exec(raw)?.[1];
  if (status === "404") return "The page was not found (error 404).";
  if (status) return `The website answered with an error (${status}), so we couldn't read the page.`;
  return "The page could not be loaded.";
}

function errorCodeFor(message: string): ScanErrorCode {
  if (/firewall blocked/.test(message)) return "bot-protection";
  if (/error 404/.test(message)) return "not-found";
  if (/couldn't find this domain/.test(message)) return "dns";
  if (/too long/.test(message)) return "timeout";
  if (/answered with an error/.test(message)) return "http";
  return "other";
}

// A Vercel function has less memory than a server, so fewer pages are opened at once.
const PAGE_CONCURRENCY = process.env.VERCEL ? 2 : 3;

// Time limits for one scan, so nobody waits more than a few minutes. No new page is opened
// after PAGES_MS; a page still loading at HARD_MS is left out; extra data gets a little longer.
const PAGES_MS = 150_000;
const HARD_MS = 180_000;
const EXTRA_MS = 15_000;
const TOOK_TOO_LONG = "This page took too long to check.";
// A scan cut off this many times (server stopped part-way) is failed instead of restarting for ever.
const MAX_ATTEMPTS = 2;

async function runScan(scan: Scan, deadline: number) {
  const started = Date.now();
  // Heartbeat: keep our claim fresh so the stale-claim check never steals a live scan.
  const heartbeat = setInterval(() => void touchClaim(scan.id).catch((err) => console.error("[worker] Claim refresh failed", err)), 30_000);
  try {
    await runScanInner(scan, started, deadline);
  } finally {
    clearInterval(heartbeat);
  }
}

async function runScanInner(scan: Scan, started: number, deadline: number) {
  scan.status = "running";
  scan.startedAt = new Date().toISOString();
  scan.progress = { stage: "Opening the page", pagesDone: 0, pagesTotal: 1 };
  await saveScan(scan);

  // `deadline` is the serverless limit (none for the long-running worker), with its own margin.
  const pagesEnd = Math.min(deadline, started + PAGES_MS);
  const hardEnd = Math.min(deadline + 40_000, started + HARD_MS);
  /** Gives up on `work` at `end`; the scan then carries on with what it has. */
  const withinTime = <T>(work: Promise<T>, end = hardEnd): Promise<T> => {
    let timer: ReturnType<typeof setTimeout>;
    const limit = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("PAGE_TIME_LIMIT")), Math.max(1_000, end - Date.now()));
    });
    return Promise.race([work, limit]).finally(() => clearTimeout(timer));
  };

  const linkCache = new Map<string, number>();
  const results: PageResult[] = [];
  // With versions, by page; the site-wide list uses the first page that loaded.
  const techByPage: Awaited<ReturnType<typeof scanPage>>["tech"][] = [];
  const scanUrl = async (url: string, index: number) => {
    try {
      const { page, links, tech } = await withinTime(scanOnePage(scan, url, index, linkCache));
      techByPage[index] = tech;
      results[index] = page;
      return links;
    } catch (err) {
      // Visitors see a short message; keep the real cause in the server log.
      console.error(`[worker] Could not scan ${url}`, err);
      results[index] = { url, title: url, score: 0, issues: [], viewports: scan.viewports, error: friendlyError(err) };
      return [];
    }
  };

  // Site-level security (certificate, http→https) runs alongside the first page.
  // Public data (real-visitor speed, popularity, domain, sitemap) runs alongside the page scans.
  const publicData = gatherPublicData(scan.url).catch((err) => void console.error("[worker] Public data failed", err));
  const [links, siteIssues] = await Promise.all([scanUrl(scan.url, 0), withinTime(siteSecurity(scan.url)).catch((): RawIssue[] => [])]);

  // Whole-site scans: discover more pages from the first one, then scan them in parallel batches.
  const rest = scan.mode === "site" && results[0] && !results[0].error ? pickPages(results[0].url, links, scan.maxPages).slice(1) : [];
  const total = 1 + rest.length;
  let done = 1;
  for (let i = 0; i < rest.length; i += PAGE_CONCURRENCY) {
    // Out of time: report the pages already read instead of losing them all.
    if (Date.now() > pagesEnd) break;
    const batch = rest.slice(i, i + PAGE_CONCURRENCY);
    scan.pages = results.filter(Boolean);
    scan.progress = {
      stage: `Checking ${batch.map((u) => new URL(u).pathname || "/").join(", ")}`,
      pagesDone: done,
      pagesTotal: total,
    };
    await saveScan(scan);
    await Promise.all(batch.map((u, j) => scanUrl(u, 1 + i + j)));
    done += batch.length;
  }

  // All pages are read: tell the visitor we're on the last step.
  scan.progress = { stage: "Building your report", pagesDone: done, pagesTotal: total };
  await saveScan(scan);

  const extras = await withinTime(publicData, hardEnd + EXTRA_MS).catch(() => undefined);
  scan.publicData = extras || undefined;
  if (scan.publicData) {
    scan.publicData.tech = results.find((r) => r && !r.error)?.tech;
    const startTech = techByPage.find(Boolean);
    scan.publicData.techInfo = startTech && (await withinTime(checkVersions(startTech), hardEnd + EXTRA_MS).catch(() => undefined));
  }

  // Business journey map across all scanned pages, plus site-level journey concerns.
  const journey = buildJourneyMap(results.filter(Boolean), linkCache);
  scan.journey = journey.map;
  siteIssues.push(...journey.concerns);
  // Titles / descriptions repeated across the scanned pages.
  siteIssues.push(...siteSeo(results.filter(Boolean)));

  // Attach site-level findings to the first page and rescore it.
  if (results[0] && !results[0].error && siteIssues.length) {
    results[0].issues.push(...siteIssues.map((issue, k) => ({ ...issue, id: `0:${issue.ruleId}:site${k}` })));
    results[0].scores = pageScores(results[0].issues, results[0].seo);
    results[0].score = results[0].scores.accessibility;
  }

  scan.pages = results.filter(Boolean);
  // Said on the report, so a partial result is never read as a complete one.
  const late = scan.pages.filter((p) => p.error === TOOK_TOO_LONG).length;
  const skipped = total - done;
  const noSeo = scan.pages.filter((p) => !p.error && !seoRead(p)).length;
  const missing = [
    skipped > 0 && `${skipped} more ${skipped === 1 ? "page was" : "pages were"} not checked because we ran out of time.`,
    late > 0 && `${late} ${late === 1 ? "page" : "pages"} took too long to load and ${late === 1 ? "is" : "are"} not in the score.`,
    noSeo > 0 && `Search (SEO) checks could not run on ${noSeo} ${noSeo === 1 ? "page" : "pages"}, so ${noSeo === 1 ? "it is" : "they are"} not in the SEO score.`,
    !scan.publicData && "Google's real-visitor speed data and some site details did not arrive in time.",
  ].filter((m): m is string => Boolean(m));
  scan.notChecked = missing.length ? missing : undefined;
  scan.summary = { ...summarise(scan.pages), durationSec: Math.round((Date.now() - started) / 1000) };
  scan.finishedAt = new Date().toISOString();
  if (scan.summary.pagesScanned === 0) {
    scan.status = "failed";
    scan.error = scan.pages[0]?.error ?? "The page could not be scanned.";
    scan.errorCode = errorCodeFor(scan.error);
  } else {
    scan.status = "done";
  }
  scan.progress = { stage: "Complete", pagesDone: scan.pages.length, pagesTotal: scan.pages.length };
  await saveScan(scan);
}

// Recurring progress updates: re-scan sites (and their competitors) on a schedule.
// Weekly or monthly; SCHEDULE_INTERVAL_HOURS overrides both (set it low to test).
const INTERVAL_MS = { weekly: 24 * 7 * 3600_000, monthly: 24 * 30 * 3600_000 };
const intervalFor = (schedule: "weekly" | "monthly") =>
  process.env.SCHEDULE_INTERVAL_HOURS ? Number(process.env.SCHEDULE_INTERVAL_HOURS) * 3600_000 : INTERVAL_MS[schedule];
const SCHEDULE_CHECK_MS = 60_000;
let lastScheduleCheck = 0;

async function queueScheduledScans() {
  if (Date.now() - lastScheduleCheck < SCHEDULE_CHECK_MS) return;
  lastScheduleCheck = Date.now();
  for (const site of await listSites()) {
    if (site.schedule === "off") continue;
    const last = site.lastScheduledAt ? Date.parse(site.lastScheduledAt) : 0;
    if (Date.now() - last < intervalFor(site.schedule)) continue;

    // Scheduled scans belong to everyone who scanned the site, so they show under "My scans".
    const opts = { mode: site.mode, maxPages: site.maxPages, viewports: site.viewports, trigger: "schedule" as const, owners: site.owners };
    const groupId = site.competitors.length ? randomUUID() : undefined;
    await createScan({ ...opts, url: site.url, groupId, role: "primary" });
    for (const c of site.competitors) await createScan({ ...opts, url: c, groupId, role: "competitor" });
    site.lastScheduledAt = new Date().toISOString();
    await saveSite(site);
    console.log(`[worker] Scheduled re-scan queued for ${site.site}`);
  }
}

/**
 * After a scheduled re-scan: email everyone watching the site what changed since
 * the previous scan (new errors, fixed errors, score).
 */
async function notifyWatchers(scan: Scan) {
  if (scan.trigger !== "schedule" || scan.role === "competitor" || scan.status !== "done") return;
  const site = await getSite(scan.site);
  // Only people who confirmed from their inbox (legacy watchers have no flag and count as confirmed).
  const watchers = site?.watchers?.filter((w) => w.confirmed !== false) ?? [];
  if (!site || !watchers.length) return;

  const earlier = (await listScans({ site: scan.site }))
    .filter((s) => s.id !== scan.id && s.role !== "competitor" && s.status === "done" && s.createdAt < scan.createdAt)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  const previous = earlier ? await getScan(earlier.id) : null;
  const diff = previous ? diffScans(previous, scan) : null;

  const base = appUrl();
  for (const w of watchers) {
    const unsubscribe = `${base}/api/watch?site=${encodeURIComponent(site.site)}&token=${w.token}`;
    try {
      const { sent } = await sendEmail({ ...changeAlertEmail(scan, diff, base, unsubscribe), to: w.email });
      console.log(`[worker] Change alert for ${site.site} ${sent ? "sent" : "saved to outbox (email not configured)"}`);
    } catch (err) {
      console.error(`[worker] Change alert for ${site.site} failed`, err);
    }
  }
}

/** Emails the report to people who gave their address for a scan. */
let lastReportCheck = 0;
async function sendDueReports() {
  if (Date.now() - lastReportCheck < 5_000) return;
  lastReportCheck = Date.now();
  for (const id of await leadIdsWithReportDue()) {
    if (!(await claimScan(id))) continue; // another worker is sending it (locks work for any id)
    try {
      const lead = await getLead(id);
      if (!lead?.reportDue) continue;
      const due = await Promise.all(lead.reportDue.split(",").map(async (scanId) => ({ scanId, scan: await getScan(scanId) })));
      const ready = due.filter(({ scan }) => scan?.status !== "queued" && scan?.status !== "running");
      if (!ready.length) continue;
      // Cleared before sending: better to miss one email than to send it again and again.
      // Read again first, in case they started another scan meanwhile.
      const latest = await getLead(id);
      if (!latest) continue;
      const handled = new Set(ready.map((r) => r.scanId));
      const left = (latest.reportDue ?? "").split(",").filter((s) => s && !handled.has(s));
      await saveLead({ ...latest, reportDue: left.join(",") || undefined });
      for (const { scan } of ready) {
        if (!scan) continue;
        if (scan.status === "done" && scan.summary) {
          try {
            const mail = scanReadyEmail(scan, appUrl(), latest.name, overallHealth(scan), repairSummary(scan).top);
            const { sent } = await sendEmail({ ...mail, to: latest.email });
            console.log(`[worker] Report for ${scan.site} ${sent ? "emailed" : "saved to outbox (email not configured)"}`);
          } catch (err) {
            console.error(`[worker] Report email for ${scan.site} failed`, err); // the others still go out
          }
        }
        // Tell the team about every enquiry, also when the scan failed.
        const team = leadInbox();
        if (team) await sendEmail({ ...leadNotifyEmail(scan, appUrl(), latest), to: team }).catch((err) => console.error("[worker] Lead alert failed", err));
      }
    } catch (err) {
      console.error("[worker] Report email failed", err);
    } finally {
      await releaseScan(id).catch((err) => console.error("[worker] Could not release the claim", err));
    }
  }
}

// Scans whose worker died (crash, restart, `tsx watch` reload) go back to the queue.
// Checked on start and then every minute, not only on start.
let lastStaleCheck = 0;
async function requeueInterrupted() {
  if (Date.now() - lastStaleCheck < 60_000) return;
  lastStaleCheck = Date.now();
  const requeued = await requeueStale();
  if (requeued) console.log(`[worker] Re-queued ${requeued} interrupted scan(s).`);
}

// Uploaded client CSV data is deleted once it expires. Checked on start and then every minute.
let lastCsvCheck = 0;
async function deleteExpiredClientData() {
  if (Date.now() - lastCsvCheck < 60_000) return;
  lastCsvCheck = Date.now();
  const removed = await deleteExpiredCsvData();
  if (removed) console.log(`[worker] Deleted ${removed} expired client CSV import(s).`);
  const leads = await deleteExpiredLeads();
  if (leads) console.log(`[worker] Deleted ${leads} old lead(s).`);
}

/** The scan being worked on, so a stopping worker can put it back in the queue. */
export let current: Scan | null = null;

const log = (message: string) => (err: unknown) => console.error(`[worker] ${message}`, err);

export async function runChores() {
  await requeueInterrupted().catch(log("Stale check failed"));
  await deleteExpiredClientData().catch(log("Client data clean-up failed"));
  await queueScheduledScans().catch(log("Schedule check failed"));
  await sendDueReports().catch(log("Report emails failed"));
}

/** Runs the oldest queued scan. Returns false when nothing is waiting. */
export async function runNextScan(deadline = Infinity): Promise<boolean> {
  // A short database outage must not stop the worker: log it and try again.
  const scan = await nextQueuedScan().catch((err) => {
    console.error("[worker] Could not read the queue", err);
    return null;
  });
  if (!scan) return false;
  console.log(`[worker] Scanning ${scan.url} (${scan.id})`);
  current = scan;
  scan.attempts = (scan.attempts ?? 0) + 1;
  try {
    if (scan.attempts > MAX_ATTEMPTS) {
      console.error(`[worker] Giving up on ${scan.id} after ${MAX_ATTEMPTS} attempts`);
      scan.status = "failed";
      scan.error = "We couldn't finish checking this website in time. Please try again later, or check fewer pages.";
      scan.errorCode = "timeout";
      scan.finishedAt = new Date().toISOString();
      await saveScan(scan);
      return true;
    }
    await runScan(scan, deadline);
    console.log(`[worker] Done ${scan.id}: score ${scan.summary?.score ?? "-"}`);
    await notifyWatchers(scan).catch(log("Watcher alerts failed"));
  } catch (err) {
    console.error(`[worker] Failed ${scan.id}`, err);
    const latest = (await getScan(scan.id).catch(() => null)) ?? scan;
    latest.status = "failed";
    latest.error = "Something went wrong on our side. Please try again in a few minutes.";
    latest.finishedAt = new Date().toISOString();
    // If this fails too, the stale check puts the scan back in the queue later.
    await saveScan(latest).catch(log("Could not save the failure"));
  } finally {
    current = null;
    await releaseScan(scan.id).catch(log("Could not release the claim"));
  }
  return true;
}
