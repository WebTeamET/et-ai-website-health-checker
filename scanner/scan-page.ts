// Scans one page in one viewport with axe-core, plus Encircle's keyboard focus
// heuristic on desktop. Returns raw findings; merging and scoring happen in the worker.
import { detectTech } from "./tech";
import type { BrowserContext, Page, Response } from "playwright";
import { attachCollectors, type PageSignals } from "./collect";
import { pageSecurity } from "./security";
import { pageErrors } from "./errors";
import { extractJourney } from "./journey";
import { extraAccessibilityChecks } from "./a11y-extra";
import { imageAltForSeo, readSeo, seoFindings } from "./seo";
import { lighthouseSeo } from "./seo-lighthouse";
import { collectElementFacts } from "./element-facts";
import type { ElementFacts } from "../src/lib/element-report";
import { captureShots } from "./shots";
import { AxeBuilder } from "@axe-core/playwright";
import { categoryFor, isBestPractice, releaseGroupFor, wcagFromTags, WARNING_RULES } from "../src/lib/rules";
import type { Impact, Issue, IssueNode, JourneyPage, SeoFacts, Viewport } from "../src/lib/types";

// WCAG 2.0/2.1/2.2 A + AA, plus best practices (labelled separately in the UI).
const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa", "best-practice"];

const NAV_TIMEOUT_MS = 30_000;
const MAX_NODES_PER_ISSUE = 25;
const MAX_TAB_STOPS = 20;

export interface RawPageScan {
  url: string;
  title: string;
  issues: Omit<Issue, "id">[];
  links: string[];
  loadMs?: number;
  vitals?: { lcp?: number; cls?: number; fcp?: number; ttfb?: number };
  tracking?: string[];
  tech?: Awaited<ReturnType<typeof detectTech>>;
  journey?: JourneyPage;
  seo?: SeoFacts;
  elementFacts?: ElementFacts;
  /** Element pictures, key → base64 JPEG. Saved apart from the scan by the worker. */
  shots?: Record<string, string>;
  engineVersion: string;
}

function trimHtml(html: string): string {
  const flat = html.replace(/\s+/g, " ").trim();
  return flat.length > 400 ? `${flat.slice(0, 400)}…` : flat;
}

// axe targets can be nested arrays (iframes / shadow DOM); flatten to one string.
function targetToString(target: unknown): string {
  if (Array.isArray(target)) return target.map(targetToString).join(" >>> ");
  return String(target);
}

export interface OpenedPage {
  page: Page;
  response: Response | null;
  signals: PageSignals;
  context: BrowserContext;
}

export class BotProtectionError extends Error {
  constructor(
    public status: number,
    public provider: string,
  ) {
    super(`BOT_PROTECTION: HTTP ${status} from ${provider}`);
  }
}

export async function openPage(context: BrowserContext, url: string): Promise<OpenedPage> {
  const page = await context.newPage();
  // Listen before navigating so errors during load are captured.
  const signals = attachCollectors(page);
  // tsx/esbuild wraps named functions in a `__name()` helper; functions we pass to
  // page.evaluate run in the browser, where that helper doesn't exist. Define a no-op.
  await page.addInitScript("globalThis.__name = globalThis.__name || ((fn) => fn);");
  // Start checking once the HTML is ready; give the full load a short extra window.
  const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: NAV_TIMEOUT_MS });
  await page.waitForLoadState("load", { timeout: 10_000 }).catch(() => {});
  if (response && response.status() >= 400) {
    const status = response.status();
    const headers = response.headers();
    await page.close();
    // Firewalls (Cloudflare, Sucuri, Akamai, Imperva…) answer automated visitors with a
    // challenge page. We don't try to get around it: the site owner has to allow the scanner.
    const firewall =
      headers["cf-mitigated"] ||
      /cloudflare|sucuri|akamai|imperva|incapsula|ddos-guard/i.test(headers["server"] ?? "") ||
      headers["x-sucuri-id"] ||
      headers["x-iinfo"];
    if (firewall && [403, 429, 503].includes(status)) throw new BotProtectionError(status, String(headers["server"] ?? "a firewall"));
    throw new Error(`The page returned HTTP ${status}.`);
  }
  // Give client-rendered apps a moment to settle; don't wait long if they never go idle.
  await page.waitForLoadState("networkidle", { timeout: 2_500 }).catch(() => {});
  return { page, response, signals, context };
}

/**
 * Accessibility checks run in every viewport. Security and error checks run once,
 * in the desktop pass (`fullChecks`), reusing the same page load.
 */
export async function scanPage(opened: OpenedPage, viewport: Viewport, fullChecks: boolean): Promise<RawPageScan> {
  const { page } = opened;
  const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  const pageUrl = page.url();
  const issues: Omit<Issue, "id">[] = [];

  const groups = [
    { list: results.violations, source: "automated" as const },
    { list: results.incomplete, source: "needs-review" as const },
  ];

  for (const { list, source } of groups) {
    for (const rule of list) {
      if (!rule.nodes.length) continue;
      const impact = (rule.impact ?? "moderate") as Impact;
      const bestPractice = isBestPractice(rule.tags);
      const asWarning = bestPractice || WARNING_RULES.has(rule.id);
      issues.push({
        ruleId: rule.id,
        domain: "accessibility",
        engine: "axe-core",
        title: rule.help,
        description: rule.description,
        helpUrl: rule.helpUrl,
        impact,
        // A best-practice rule that fails is a warning, not a WCAG error.
        source: source === "automated" && asWarning ? "warning" : source,
        category: categoryFor(rule.id),
        releaseGroup: releaseGroupFor(impact, asWarning),
        wcag: wcagFromTags(rule.tags),
        bestPractice,
        viewports: [viewport],
        pageUrl,
        total: rule.nodes.length,
        nodes: rule.nodes.slice(0, MAX_NODES_PER_ISSUE).map(
          (n): IssueNode => ({
            target: targetToString(n.target),
            html: trimHtml(n.html),
            failureSummary: n.failureSummary,
          }),
        ),
      });
    }
  }

  let loadMs: number | undefined;
  let vitals: RawPageScan["vitals"];
  let tracking: string[] | undefined;
  let tech: RawPageScan["tech"];
  let seo: SeoFacts | undefined;
  let elementFacts: ElementFacts | undefined;
  if (fullChecks) {
    // Element counts: good practices, structure, ARIA and extra warnings. Read-only.
    elementFacts = await collectElementFacts(page).catch((err) => {
      console.warn("[scan] element facts failed:", err instanceof Error ? err.message : err);
      return undefined;
    });
    // Search basics (title, description, robots, canonical), read before anything changes the page.
    seo = await readSeo(page, opened.response).catch(() => undefined);
    if (seo) {
      const google = await lighthouseSeo(page, opened.response).catch((err) => {
        seo!.unscored = true;
        console.warn("[scan] Lighthouse SEO checks failed:", err instanceof Error ? err.message : err);
        return { issues: [] as Omit<Issue, "id">[], notApplicable: [] as string[] };
      });
      // No images to test: Lighthouse leaves the check out of the score.
      if (results.inapplicable.some((r) => r.id === "image-alt")) google.notApplicable.push("image-alt");
      seo.notApplicable = google.notApplicable;
      const blocked = google.issues.some((i) => i.ruleId === "seo-noindex");
      // seoFindings' "please confirm" noindex item is only for pages where some crawlers are still allowed.
      issues.push(...google.issues, ...seoFindings(seo, pageUrl).filter((i) => !(blocked && i.ruleId === "seo-noindex")));
      issues.push(...imageAltForSeo(issues, pageUrl));
    }
    vitals = await measureVitals(page).catch(() => undefined);
    tracking = await detectTracking(page).catch(() => undefined);
    tech = await detectTech(page, opened.response?.headers() ?? {}).catch(() => undefined);
    loadMs = await page.evaluate(() => {
      const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
      return nav && nav.loadEventEnd > 0 ? nav.loadEventEnd : undefined;
    });
    // Security and errors first: the focus check below presses keys and could trigger more requests.
    issues.push(...(await pageSecurity(page, opened.response, opened.context, opened.signals)));
    issues.push(...pageErrors(opened.signals, pageUrl, loadMs));
  }

  // Journey facts in every viewport (what's visible on the first screen differs on mobile).
  // Read before the keyboard check, which moves focus and can scroll the page.
  const journey = await extractJourney(page, viewport).catch(() => undefined);

  if (viewport === "desktop") {
    issues.push(...(await checkKeyboardFocus(page, pageUrl)));
  }

  // Extra checks once per page (they resize the viewport and inject spacing styles, then restore).
  if (fullChecks) {
    issues.push(...(await extraAccessibilityChecks(page, pageUrl, viewport).catch((err) => {
      console.warn("[scan] extra a11y checks failed:", err instanceof Error ? err.message : err);
      return [];
    })));
  }

  const links = fullChecks ? await page.$$eval("a[href]", (as) => as.map((a) => (a as HTMLAnchorElement).href)) : [];

  // Pictures of problem elements, last, so outlines never affect a check. Errors first, then warnings.
  let shots: Record<string, string> | undefined;
  if (fullChecks) {
    const rank = (i: Omit<Issue, "id">) => (i.source === "automated" ? 0 : i.source === "warning" ? 1 : 2);
    const lists = [...issues].sort((a, b) => rank(a) - rank(b)).map((i) => i.nodes);
    for (const fact of Object.values(elementFacts ?? {})) if (fact.samples?.length) lists.push(fact.samples);
    shots = await captureShots(page, pageUrl, lists).catch(() => undefined);
  }

  return {
    url: pageUrl,
    title: (await page.title()) || pageUrl,
    issues,
    links,
    loadMs,
    vitals,
    tracking,
    tech,
    journey,
    seo,
    elementFacts,
    shots,
    engineVersion: `axe-core ${results.testEngine.version}`,
  };
}

/**
 * Presses Tab through the page and checks whether each focused element looks
 * different from its unfocused state (outline, box-shadow, border, background,
 * underline). It can't see focus styles drawn on child elements or pseudo-elements,
 * so results are "needs review", not definite failures.
 */
async function checkKeyboardFocus(page: Page, pageUrl: string): Promise<Omit<Issue, "id">[]> {
  const invisible: IssueNode[] = [];
  const seen = new Set<string>();
  let lastTarget = "";
  let sameCount = 0;
  let trapNode: IssueNode | null = null;

  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

  for (let i = 0; i < MAX_TAB_STOPS; i++) {
    await page.keyboard.press("Tab");
    const info = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body || el === document.documentElement) return null;

      const snapshot = () => {
        const s = getComputedStyle(el);
        return [s.outlineStyle, s.outlineWidth, s.outlineColor, s.boxShadow, s.borderColor, s.backgroundColor, s.textDecorationLine].join("|");
      };
      const focused = snapshot();
      const s = getComputedStyle(el);
      const hasOutline = s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0;
      el.blur();
      const blurred = snapshot();
      el.focus({ preventScroll: true });

      // Short, readable selector: #id or up to 4 levels of tag:nth-of-type.
      const selector = (() => {
        if (el.id) return `#${CSS.escape(el.id)}`;
        const parts: string[] = [];
        let node: Element | null = el;
        while (node && node !== document.body && parts.length < 4) {
          const parent: Element | null = node.parentElement;
          const tag = node.tagName.toLowerCase();
          const same = parent ? Array.from(parent.children).filter((c) => c.tagName === node!.tagName) : [];
          parts.unshift(same.length > 1 ? `${tag}:nth-of-type(${same.indexOf(node) + 1})` : tag);
          node = parent;
        }
        return parts.join(" > ");
      })();

      return {
        selector,
        html: el.outerHTML.slice(0, 400),
        visible: hasOutline || focused !== blurred,
        inViewport: el.getBoundingClientRect().width > 0,
      };
    });

    if (!info) continue;
    if (info.selector === lastTarget) {
      sameCount++;
      if (sameCount >= 2) trapNode = { target: info.selector, html: info.html };
    } else {
      sameCount = 0;
    }
    lastTarget = info.selector;

    if (!info.visible && info.inViewport && !seen.has(info.selector)) {
      seen.add(info.selector);
      invisible.push({
        target: info.selector,
        html: info.html,
        failureSummary: "No visible change was detected when this element received keyboard focus.",
      });
    }
  }

  const issues: Omit<Issue, "id">[] = [];
  if (invisible.length) {
    issues.push({
      ruleId: "focus-visible",
      domain: "accessibility",
      engine: "encircle",
      title: "Keyboard focus may not be visible",
      description:
        "When tabbing through the page, these elements showed no visible focus indicator. Keyboard users can lose track of where they are.",
      helpUrl: "https://www.w3.org/WAI/WCAG22/Understanding/focus-visible.html",
      impact: "serious",
      source: "needs-review",
      category: "focus",
      releaseGroup: "fix-soon",
      wcag: ["2.4.7"],
      bestPractice: false,
      viewports: ["desktop"],
      pageUrl,
      nodes: invisible,
    });
  }
  if (trapNode) {
    issues.push({
      ruleId: "keyboard-trap",
      domain: "accessibility",
      engine: "encircle",
      title: "Possible keyboard trap",
      description: "Pressing Tab repeatedly kept focus on the same element. Users may be unable to move past it.",
      helpUrl: "https://www.w3.org/WAI/WCAG22/Understanding/no-keyboard-trap.html",
      impact: "critical",
      source: "needs-review",
      category: "keyboard",
      releaseGroup: "blocker",
      wcag: ["2.1.2"],
      bestPractice: false,
      viewports: ["desktop"],
      pageUrl,
      nodes: [trapNode],
    });
  }
  return issues;
}

/**
 * Lab speed metrics from this one load, read from the browser's own performance entries.
 * Google's thresholds are applied in the UI. These are not real-visitor (field) numbers.
 */
async function measureVitals(page: Page): Promise<RawPageScan["vitals"]> {
  return page.evaluate(
    () =>
      new Promise<{ lcp?: number; cls?: number; fcp?: number; ttfb?: number }>((resolve) => {
        const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
        const fcp = performance.getEntriesByName("first-contentful-paint")[0]?.startTime;
        let lcp: number | undefined;
        let cls = 0;
        try {
          new PerformanceObserver((l) => {
            const e = l.getEntries();
            lcp = e[e.length - 1]?.startTime;
          }).observe({ type: "largest-contentful-paint", buffered: true });
          new PerformanceObserver((l) => {
            for (const e of l.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[])
              if (!e.hadRecentInput) cls += e.value;
          }).observe({ type: "layout-shift", buffered: true });
        } catch {
          /* older engines: return what we have */
        }
        // Buffered entries arrive asynchronously; give them a moment.
        setTimeout(
          () =>
            resolve({
              lcp: lcp && Math.round(lcp),
              cls: Math.round(cls * 1000) / 1000,
              fcp: fcp && Math.round(fcp),
              ttfb: nav ? Math.round(nav.responseStart) : undefined,
            }),
          300,
        );
      }),
  );
}

/** Analytics and ad tags, detected from script URLs and page globals (read-only). */
async function detectTracking(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const srcs = Array.from(document.scripts).map((s) => `${s.src} ${s.src ? "" : (s.textContent ?? "").slice(0, 3000)}`).join(" ");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const w = window as any;
    const found: string[] = [];
    const add = (name: string, hit: boolean) => hit && found.push(name);
    add("Google Analytics 4", /gtag\/js\?id=G-|['"]G-[A-Z0-9]{6,}['"]/.test(srcs));
    add("Google Tag Manager", /googletagmanager\.com\/gtm\.js|GTM-[A-Z0-9]{4,}/.test(srcs) || !!w.google_tag_manager);
    add("Google Ads", /AW-\d{6,}|googleadservices\.com/.test(srcs));
    add("Meta Pixel", /connect\.facebook\.net\/.*fbevents\.js|fbq\(/.test(srcs) || typeof w.fbq === "function");
    add("Microsoft Clarity", /clarity\.ms/.test(srcs) || typeof w.clarity === "function");
    add("Hotjar", /hotjar\.com/.test(srcs) || typeof w.hj === "function");
    add("LinkedIn Insight", /snap\.licdn\.com/.test(srcs));
    add("TikTok Pixel", /analytics\.tiktok\.com/.test(srcs) || !!w.ttq);
    return found;
  });
}
