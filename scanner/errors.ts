// Critical error checks: JavaScript crashes, console errors, broken files,
// broken internal links and slow loading. Mostly read from the same page load;
// broken links use quick HEAD requests (capped, parallel, cached per scan).
import { evidence, finding, type RawIssue } from "./findings";
import type { PageSignals } from "./collect";
import { isHostSafe } from "../src/lib/url-safety";

const MAX_LINKS_PER_PAGE = 25;
const LINK_CONCURRENCY = 6;
const LINK_TIMEOUT_MS = 6000;

export function pageErrors(signals: PageSignals, pageUrl: string, loadMs: number | undefined): RawIssue[] {
  const out: RawIssue[] = [];
  const add = (f: Omit<Parameters<typeof finding>[0], "domain" | "pageUrl">) =>
    out.push(finding({ ...f, domain: "errors", pageUrl }));

  if (signals.pageErrors.length) {
    add({
      ruleId: "js-crash",
      category: "js-errors",
      impact: "serious",
      title: "JavaScript errors crash part of the page",
      description: "An uncaught error stops the rest of that script, so menus, sliders, forms or tracking may silently not work.",
      nodes: dedupe(signals.pageErrors).map((m) => evidence("Uncaught error", m)),
    });
  }
  if (signals.consoleErrors.length) {
    add({
      ruleId: "console-errors",
      category: "js-errors",
      impact: "moderate",
      title: "Errors in the browser console",
      description: "The page logs errors while loading. Some are harmless, but they often point to broken features or integrations.",
      nodes: dedupe(signals.consoleErrors).slice(0, 10).map((m) => evidence("console.error", m)),
    });
  }

  const broken = dedupeBy(signals.failedResources, (r) => r.url);
  const critical = broken.filter((r) => r.type === "script" || r.type === "stylesheet");
  if (broken.length) {
    add({
      ruleId: "broken-resources",
      category: "broken-resources",
      impact: critical.length ? "serious" : "moderate",
      title: critical.length ? "Scripts or styles fail to load" : "Images or files fail to load",
      description: critical.length
        ? "Missing scripts or stylesheets can break layout and features for every visitor."
        : "Visitors see broken images or missing files.",
      nodes: broken.slice(0, 15).map((r) => evidence(r.type, `${r.problem}  ${r.url}`)),
    });
  }

  if (loadMs && loadMs > 4000) {
    add({
      ruleId: "slow-load",
      category: "performance",
      impact: loadMs > 8000 ? "serious" : "moderate",
      title: `Page takes ${(loadMs / 1000).toFixed(1)}s to load`,
      description: "Over half of mobile visitors leave if a page takes more than 3 seconds. Measured on desktop from our scanner.",
      nodes: [evidence("load event", `${Math.round(loadMs)} ms`)],
    });
  }
  return out;
}

/** HEAD-checks same-site links found on the page. Results are cached for the whole scan. */
export async function brokenLinks(pageUrl: string, links: string[], cache: Map<string, number>): Promise<RawIssue[]> {
  const origin = new URL(pageUrl);
  const bare = (h: string) => h.replace(/^www\./, "");
  const targets = [
    ...new Set(
      links
        .map((l) => {
          try {
            const u = new URL(l);
            u.hash = "";
            return u;
          } catch {
            return null;
          }
        })
        .filter((u): u is URL => !!u && /^https?:$/.test(u.protocol) && bare(u.hostname) === bare(origin.hostname))
        .map((u) => u.toString()),
    ),
  ].slice(0, MAX_LINKS_PER_PAGE);

  const queue = targets.filter((t) => !cache.has(t));
  async function check(url: string) {
    if (!(await isHostSafe(new URL(url).hostname))) return cache.set(url, 0);
    try {
      let res = await fetch(url, { method: "HEAD", redirect: "manual", signal: AbortSignal.timeout(LINK_TIMEOUT_MS) });
      // Some servers don't support HEAD; retry those with GET.
      if (res.status === 405 || res.status === 501) {
        res = await fetch(url, { method: "GET", redirect: "manual", signal: AbortSignal.timeout(LINK_TIMEOUT_MS) });
      }
      // 429 = "too many requests": the site is slowing our scanner down, the page isn't broken.
      cache.set(url, res.status === 429 ? 0 : res.status);
    } catch {
      cache.set(url, -1);
    }
  }
  for (let i = 0; i < queue.length; i += LINK_CONCURRENCY) {
    await Promise.all(queue.slice(i, i + LINK_CONCURRENCY).map(check));
  }

  // Only definite errors count; timeouts are unknown, not broken.
  const broken = targets.filter((t) => (cache.get(t) ?? 0) >= 400);
  if (!broken.length) return [];
  return [
    finding({
      ruleId: "broken-links",
      domain: "errors",
      category: "broken-links",
      impact: "serious",
      title: `${broken.length} broken internal link${broken.length === 1 ? "" : "s"}`,
      description: "Visitors who click these links land on an error page. Search engines also lower trust in sites with dead links.",
      pageUrl,
      nodes: broken.map((u) => evidence(u, `HTTP ${cache.get(u)}  ${u}`)),
    }),
  ];
}

function dedupe(list: string[]): string[] {
  return [...new Set(list)];
}
function dedupeBy<T>(list: T[], key: (t: T) => string): T[] {
  const seen = new Set<string>();
  return list.filter((t) => (seen.has(key(t)) ? false : (seen.add(key(t)), true)));
}
