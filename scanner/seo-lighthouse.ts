// SEO checks that follow Google Lighthouse (the engine behind PageSpeed Insights), so
// our SEO errors and score match what people see there. Rules and the link-text word
// lists are based on Lighthouse 13 (Apache-2.0, © Google). Scoring: src/lib/scoring.ts.
import axe from "axe-core";
import type { Page, Response } from "playwright";
import { evidence, finding, type RawIssue } from "./findings";
import { readCapped, safeFetch } from "../src/lib/url-safety";
import type { IssueNode } from "../src/lib/types";

const VAGUE_LINK_TEXT: Record<string, string[]> = {
  en: ["click here", "click this", "go", "here", "information", "learn more", "more", "more info", "more information", "right here", "read more", "see more", "start", "this"],
  ja: ["ここをクリック", "こちらをクリック", "リンク", "続きを読む", "続く", "全文表示"],
  es: ["click aquí", "click aqui", "clicka aquí", "clicka aqui", "pincha aquí", "pincha aqui", "aquí", "aqui", "más", "mas", "más información", "más informacion", "mas información", "mas informacion", "este", "enlace", "este enlace", "empezar"],
  pt: ["clique aqui", "ir", "mais informação", "mais informações", "mais", "veja mais"],
  ko: ["여기", "여기를 클릭", "클릭", "링크", "자세히", "자세히 보기", "계속", "이동", "전체 보기"],
  sv: ["här", "klicka här", "läs mer", "mer", "mer info", "mer information"],
  de: ["klicke hier", "hier klicken", "hier", "mehr", "siehe", "dies", "das", "weiterlesen"],
  ta: ["அடுத்த பக்கம்", "மறுபக்கம்", "முந்தைய பக்கம்", "முன்பக்கம்", "மேலும் அறிக", "மேலும் தகவலுக்கு", "மேலும் தரவுகளுக்கு", "தயவுசெய்து இங்கே அழுத்தவும்", "இங்கே கிளிக் செய்யவும்"],
  fa: ["اطلاعات بیشتر", "اطلاعات", "این", "اینجا بزنید", "اینجا کلیک کنید", "اینجا", "برو", "بیشتر بخوانید", "بیشتر بدانید", "بیشتر", "شروع"],
};
const MAX_NODES = 25;

interface Anchor {
  index: number;
  selector: string;
  html: string;
  href: string;
  rawHref: string;
  text: string;
  lang: string | null;
  rel: string;
  role: string;
  name: string;
  id: string;
  hasHref: boolean;
  /** Has target, rel, download…: then a missing href is a mistake, not a placeholder. */
  hasLinkAttributes: boolean;
}

async function readAnchors(page: Page): Promise<Anchor[]> {
  return page.evaluate(() => {
    // Include links inside open shadow roots (web components), as Lighthouse does.
    const found: Element[] = [];
    const walk = (root: Document | ShadowRoot) => {
      for (const el of root.querySelectorAll("*")) {
        if (el.localName === "a") found.push(el);
        if (el.shadowRoot) walk(el.shadowRoot);
      }
    };
    walk(document);
    // Kept for the click-handler check, which needs the live elements.
    (window as unknown as { __acAnchors: Element[] }).__acAnchors = found;

    /** Language of the link text; null when it mixes languages or none is set. */
    const langOf = (el: Element) => {
      let lang: string | null = null;
      for (const child of el.querySelectorAll("*")) {
        if (!child.textContent) continue;
        const l = child.closest("[lang]")?.getAttribute("lang");
        if (!l) continue;
        if (!lang) lang = l;
        else if (lang.split("-")[0] !== l.split("-")[0]) return null;
      }
      return lang ?? el.closest("[lang]")?.getAttribute("lang") ?? null;
    };
    const selectorOf = (el: Element) => {
      if (el.id) return `#${CSS.escape(el.id)}`;
      const parts: string[] = [];
      let node: Element | null = el;
      while (node && node !== document.body && parts.length < 4) {
        const parent: Element | null = node.parentElement;
        const tag = node.localName;
        const same = parent ? [...parent.children].filter((c) => c.localName === tag) : [];
        parts.unshift(same.length > 1 ? `${tag}:nth-of-type(${same.indexOf(node) + 1})` : tag);
        node = parent;
      }
      return parts.join(" > ");
    };

    return found.map((el, index) => {
      const html = el instanceof HTMLAnchorElement;
      const rawHref = el.getAttribute("href") ?? "";
      let href = html ? el.href : "";
      if (!html) {
        try {
          href = new URL((el as SVGAElement).href.baseVal, location.href).href;
        } catch {
          /* not a valid address */
        }
      }
      return {
        index,
        selector: selectorOf(el),
        html: el.outerHTML.slice(0, 400),
        href,
        rawHref,
        // innerText leaves out text hidden with CSS.
        text: (html ? el.innerText : (el.textContent ?? "")).trim(),
        lang: langOf(el),
        rel: html ? el.rel : "",
        role: (el.getAttribute("role") ?? "").trim(),
        name: html ? el.name.trim() : "",
        id: el.id,
        hasHref: el.hasAttribute("href"),
        hasLinkAttributes: ["target", "download", "ping", "rel", "hreflang", "type", "referrerpolicy"].some((a) => el.hasAttribute(a)),
      };
    });
  });
}

const withoutHash = (u: string) => u.split("#")[0];

export function isVagueLink(a: Pick<Anchor, "href" | "rel" | "text" | "lang">, pageUrl: string): boolean {
  if (!a.href || a.rel.includes("nofollow")) return false;
  if (/^(javascript|mailto):/i.test(a.href) || withoutHash(a.href) === withoutHash(pageUrl)) return false;
  const text = a.text.toLowerCase();
  if (!text) return false;
  const lists = a.lang ? [VAGUE_LINK_TEXT[a.lang.split("-")[0]] ?? []] : Object.values(VAGUE_LINK_TEXT);
  return lists.some((l) => l.includes(text));
}

/** True if Google can't follow the link; "check" if that depends on whether it has a click handler. */
function uncrawlable(a: Anchor, pageUrl: string): boolean | "check" {
  const raw = a.rawHref.replace(/\s/g, "");
  if (a.role || raw.startsWith("mailto:") || (raw === "" && a.id)) return false;
  if (raw.startsWith("file:")) return true;
  if (a.name) return false;
  if (!a.hasHref && !a.hasLinkAttributes) return "check";
  if (a.href === "" || /javascript:void(\(|)0(\)|)/.test(raw)) return true;
  return !URL.canParse(raw, pageUrl);
}

/** Which of these links have their own click (or other) handler? Only Chrome's debugger can tell. */
async function withListeners(page: Page, anchors: Anchor[]): Promise<Set<number>> {
  const out = new Set<number>();
  if (!anchors.length) return out;
  const cdp = await page.context().newCDPSession(page);
  try {
    for (const a of anchors.slice(0, 300)) {
      const { result } = await cdp.send("Runtime.evaluate", { expression: `window.__acAnchors[${a.index}]` });
      if (!result.objectId) continue;
      const { listeners } = await cdp.send("DOMDebugger.getEventListeners", { objectId: result.objectId });
      if (listeners.length) out.add(a.index);
    }
  } finally {
    await cdp.detach().catch(() => undefined);
  }
  return out;
}

// ---------------------------------------------------------------- robots.txt
export interface RobotsTxt {
  status: number;
  content: string;
}
const robotsCache = new Map<string, { at: number; value: Promise<RobotsTxt | null> }>();

/** robots.txt of the page's site, or null if we couldn't fetch it. Cached briefly: every page of a scan needs it. */
export function fetchRobots(pageUrl: string): Promise<RobotsTxt | null> {
  const url = new URL("/robots.txt", pageUrl).href;
  const now = Date.now();
  for (const [k, v] of robotsCache) if (now - v.at > 60_000) robotsCache.delete(k);
  const hit = robotsCache.get(url);
  if (hit) return hit.value;
  const value = safeFetch(url)
    .then(async (res) => (res ? { status: res.status, content: res.ok ? await readCapped(res, 500_000) : "" } : null))
    .catch(() => null);
  robotsCache.set(url, { at: now, value });
  return value;
}

const KNOWN_DIRECTIVES = new Set([
  "user-agent", "disallow", "allow", "sitemap", "crawl-delay", "clean-param", "host", "request-rate",
  "visit-time", "noindex", "content-signal", "license", "agentmap", "schemamap",
]);

/** Lines search engines can't understand. */
export function robotsErrors(content: string): { line: number; text: string; reason: string }[] {
  const errors: { line: number; text: string; reason: string }[] = [];
  let inGroup = false;
  content.split(/\r\n|\r|\n/).forEach((text, i) => {
    const line = text.split("#")[0].trim();
    if (!line) return;
    const fail = (reason: string) => void errors.push({ line: i + 1, text, reason });
    const colon = line.indexOf(":");
    if (colon === -1) return fail("This line isn't a valid instruction");
    const name = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    if (!KNOWN_DIRECTIVES.has(name)) return fail("Unknown instruction");
    if (name === "sitemap") {
      const u = URL.parse(value);
      if (!u || !["https:", "http:", "ftp:"].includes(u.protocol)) return fail("The sitemap needs a full address, starting with https://");
    }
    if (name === "user-agent") {
      if (!value) return fail("No crawler named");
      inGroup = true;
    }
    if (name === "allow" || name === "disallow") {
      if (value && !/^[/*]/.test(value)) return fail("The path must start with / or *");
      if (value.includes("$") && value.indexOf("$") !== value.length - 1) return fail("$ can only be the last character");
      if (!inGroup) return fail("No User-agent line comes before this rule");
    }
  });
  return errors;
}

/** May this crawler open the page? Longest matching rule wins; Allow wins a tie (Google's rules). */
export function robotsAllows(content: string, pageUrl: string, bot: string): boolean {
  const groups = new Map<string, { allow: boolean; pattern: string }[]>();
  let agents: string[] = [];
  let lastWasAgent = false;
  for (const raw of content.split(/\r\n|\r|\n/)) {
    const m = /^\s*([a-z-]+)\s*:\s*(.*)$/i.exec(raw.split("#")[0]);
    if (!m) continue;
    const name = m[1].toLowerCase();
    const value = m[2].trim();
    if (name === "user-agent") {
      if (!lastWasAgent) agents = [];
      const agent = value.toLowerCase();
      agents.push(agent);
      if (!groups.has(agent)) groups.set(agent, []);
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if ((name === "allow" || name === "disallow") && value) {
      for (const a of agents) groups.get(a)!.push({ allow: name === "allow", pattern: value });
    }
  }
  const rules = groups.get(bot.toLowerCase()) ?? groups.get("*") ?? [];
  const u = new URL(pageUrl);
  const path = u.pathname + u.search;
  let best: { allow: boolean; pattern: string } | null = null;
  for (const r of rules) {
    if (!matchesPattern(path, r.pattern)) continue;
    if (!best || r.pattern.length > best.pattern.length || (r.pattern.length === best.pattern.length && r.allow)) best = r;
  }
  return best?.allow ?? true;
}

/** robots.txt pattern match: * = anything, trailing $ = end. No RegExp, so a hostile file can't hang the scanner. */
function matchesPattern(path: string, pattern: string): boolean {
  const toEnd = pattern.endsWith("$");
  const parts = (toEnd ? pattern.slice(0, -1) : pattern).split("*");
  if (!path.startsWith(parts[0])) return false;
  let pos = parts[0].length;
  if (parts.length === 1) return !toEnd || pos === path.length;
  for (const part of parts.slice(1, -1)) {
    const at = path.indexOf(part, pos);
    if (at === -1) return false;
    pos = at + part.length;
  }
  const last = parts[parts.length - 1];
  return toEnd ? path.length - last.length >= pos && path.endsWith(last) : path.indexOf(last, pos) !== -1;
}

// ---------------------------------------------------------------- noindex
const BOTS = ["", "googlebot", "bingbot", "duckduckbot", "archive.org_bot"]; // "" = every other crawler

const blocks = (directives: string) =>
  directives.split(",").some((d) => {
    const v = d.trim().toLowerCase();
    if (v === "noindex" || v === "none") return true;
    const until = /^unavailable_after:(.+)$/.exec(v);
    return !!until && Date.parse(until[1]) < Date.now();
  });

/** Where "don't list this page" was said to this crawler, if anywhere. */
function noindexFor(bot: string, metas: { name: string; content: string }[], headers: string[]): string | undefined {
  // A tag for a named crawler replaces the general "robots" tag for it.
  const meta = (bot && metas.find((m) => m.name === bot)) || metas.find((m) => m.name === "robots");
  if (meta && blocks(meta.content)) return `<meta name="${meta.name}" content="${meta.content}">`;
  for (const h of headers) {
    const prefix = /^([^,:]+):/.exec(h)?.[1].trim().toLowerCase();
    const named = prefix && prefix !== "unavailable_after" ? prefix : undefined;
    if (named && named !== bot) continue;
    if (blocks(named ? h.slice(h.indexOf(":") + 1) : h)) return `X-Robots-Tag: ${h}`;
  }
}

// ---------------------------------------------------------------- all checks
const validLang = (code: string) =>
  (axe.utils as unknown as { isValidLang(l: string): boolean }).isValidLang(code.split("-")[0].toLowerCase());

/**
 * Runs the checks on a loaded page. `notApplicable` lists Lighthouse audits with nothing to
 * test on this page (e.g. no canonical tag): Lighthouse leaves those out of the score.
 */
export async function lighthouseSeo(page: Page, response: Response | null): Promise<{ issues: RawIssue[]; notApplicable: string[] }> {
  const pageUrl = page.url();
  const base = { domain: "seo" as const, pageUrl };
  const issues: RawIssue[] = [];
  const notApplicable: string[] = [];

  // ---- Links
  const anchors = await readAnchors(page);
  const toNode = (a: Anchor, why: string): IssueNode => ({ target: a.selector, html: a.html, failureSummary: why });

  const vague = anchors.filter((a) => isVagueLink(a, pageUrl));
  if (vague.length) {
    issues.push(
      finding({
        ...base,
        ruleId: "seo-link-text",
        category: "seo-links",
        impact: "moderate",
        title: "Links do not have descriptive text",
        description: `${vague.length} link${vague.length === 1 ? " uses" : "s use"} general text such as “${vague[0].text}”. Google uses link text to understand the page it leads to.`,
        helpUrl: "https://developer.chrome.com/docs/lighthouse/seo/link-text/",
        nodes: vague.slice(0, MAX_NODES).map((a) => toNode(a, `“${a.text}” → ${a.href}`)),
      }),
    );
  }

  const state = anchors.map((a) => uncrawlable(a, pageUrl));
  const clickable = await withListeners(page, anchors.filter((_, i) => state[i] === "check"));
  const dead = anchors.filter((a, i) => state[i] === true || (state[i] === "check" && clickable.has(a.index)));
  if (dead.length) {
    issues.push(
      finding({
        ...base,
        ruleId: "seo-crawlable-links",
        category: "seo-links",
        impact: "moderate",
        title: "Links are not crawlable",
        description: `${dead.length} link${dead.length === 1 ? " has" : "s have"} no real address, so Google can't follow ${dead.length === 1 ? "it" : "them"} to find more of your pages.`,
        helpUrl: "https://developers.google.com/search/docs/crawling-indexing/links-crawlable",
        nodes: dead.slice(0, MAX_NODES).map((a) => toNode(a, a.hasHref ? `Address: "${a.rawHref}"` : "No href address")),
      }),
    );
  }

  // ---- Head: robots tags, canonical, hreflang
  const head = await page.evaluate(() => ({
    metas: [...document.querySelectorAll<HTMLMetaElement>("head meta[name]")].map((m) => ({ name: m.name.toLowerCase(), content: m.content })),
    links: [...document.querySelectorAll<HTMLLinkElement>("head link")].map((l) => ({
      rel: l.rel.toLowerCase(),
      raw: l.getAttribute("href") ?? "",
      href: l.href,
      hreflang: l.hreflang,
    })),
  }));
  const headers = ((await response?.headersArray().catch(() => [])) ?? [])
    .filter((h) => h.name.toLowerCase() === "x-robots-tag")
    .map((h) => h.value);

  const robots = await fetchRobots(pageUrl);
  const robotsBlocks = (bot: string) => !!robots?.content && !robotsAllows(robots.content, pageUrl, bot || "*");

  // An error only when every crawler is blocked, like Lighthouse. Blocking some is reported for review in seo.ts.
  if (BOTS.every((b) => noindexFor(b, head.metas, headers) || robotsBlocks(b))) {
    const why = noindexFor("", head.metas, headers);
    if (why) {
      issues.push(
        finding({
          ...base,
          ruleId: "seo-noindex",
          category: "indexing",
          impact: "serious",
          title: "Page is blocked from search engines (noindex)",
          description: "This page won't appear in search results. That's right for staging, thank-you or private pages, but a common launch mistake on real pages.",
          helpUrl: "https://developer.chrome.com/docs/lighthouse/seo/is-crawlable/",
          nodes: [evidence("robots", why)],
        }),
      );
    }
    if (robotsBlocks("")) {
      issues.push(
        finding({
          ...base,
          ruleId: "seo-robots-blocked",
          category: "indexing",
          impact: "serious",
          title: "robots.txt blocks search engines from this page",
          description: "The site's robots.txt file tells search engines not to open this page. That's right for staging sites, but on a live site it keeps the page out of search.",
          helpUrl: "https://developer.chrome.com/docs/lighthouse/seo/is-crawlable/",
          nodes: [evidence("robots.txt", new URL("/robots.txt", pageUrl).href, "A Disallow rule matches this page")],
        }),
      );
    }
  }

  // ---- robots.txt is readable
  if (robots && robots.status >= 500) {
    issues.push(robotsInvalid(base, [evidence("robots.txt", `The server answered with HTTP ${robots.status}`)]));
  } else if (!robots || robots.status >= 400 || !robots.content) {
    notApplicable.push("robots-txt"); // none, empty, or we couldn't fetch it: nothing to judge
  } else {
    const errors = robotsErrors(robots.content);
    if (errors.length) issues.push(robotsInvalid(base, errors.slice(0, MAX_NODES).map((e) => evidence(`robots.txt line ${e.line}`, e.text, e.reason))));
  }

  // ---- Canonical
  const canonicals = head.links.filter((l) => l.rel === "canonical" && l.raw);
  const alternates = head.links.filter((l) => l.rel === "alternate" && l.hreflang);
  const problem = canonicalProblem(canonicals, new Set(alternates.map((l) => l.href)), pageUrl);
  if (!canonicals.length) notApplicable.push("canonical");
  else if (problem) {
    issues.push(
      finding({
        ...base,
        ruleId: "seo-canonical-invalid",
        category: "indexing",
        impact: "moderate",
        title: "Canonical link is not valid",
        description: `The canonical tag tells Google which address is the main one. ${problem}`,
        helpUrl: "https://developer.chrome.com/docs/lighthouse/seo/canonical/",
        nodes: canonicals.map((c) => evidence('<link rel="canonical">', c.raw)),
      }),
    );
  }

  // ---- Language versions
  const badLang = alternates
    .map((l) => ({
      l,
      why: [
        l.hreflang.toLowerCase() !== "x-default" && !validLang(l.hreflang) && "Unknown language code",
        !/^https?:/i.test(l.raw) && "The address must be complete, starting with https://",
      ].filter(Boolean),
    }))
    .filter((x) => x.why.length);
  if (badLang.length) {
    issues.push(
      finding({
        ...base,
        ruleId: "seo-hreflang",
        category: "indexing",
        impact: "moderate",
        title: "Language links (hreflang) are not valid",
        description: "These tags tell Google which language or country version of a page to show. Mistakes mean visitors can get the wrong version.",
        helpUrl: "https://developer.chrome.com/docs/lighthouse/seo/hreflang/",
        nodes: badLang.slice(0, MAX_NODES).map(({ l, why }) => evidence(`hreflang="${l.hreflang}"`, l.raw, why.join(". "))),
      }),
    );
  }
  return { issues, notApplicable };
}

function robotsInvalid(base: { domain: "seo"; pageUrl: string }, nodes: IssueNode[]): RawIssue {
  return finding({
    ...base,
    ruleId: "seo-robots-invalid",
    category: "indexing",
    impact: "moderate",
    title: "robots.txt is not valid",
    description: "Search engines read robots.txt to learn what they may open. They can ignore or misread lines with mistakes.",
    helpUrl: "https://developer.chrome.com/docs/lighthouse/seo/invalid-robots-txt/",
    nodes,
  });
}

function canonicalProblem(canonicals: { raw: string; href: string }[], languages: Set<string>, pageUrl: string): string | null {
  if (canonicals.some((c) => !URL.canParse(c.raw, "https://example.com"))) return "This one isn't a valid address.";
  if (canonicals.some((c) => !URL.canParse(c.raw))) return "This one is a partial address; it must be complete, starting with https://.";
  const unique = [...new Set(canonicals.map((c) => c.href))];
  if (unique.length > 1) return "This page has several that disagree.";
  if (!unique.length) return null;
  const target = new URL(unique[0]);
  const here = new URL(pageUrl);
  if (languages.has(here.href) && languages.has(target.href) && here.href !== target.href) return "This one points to another language version of the page.";
  if (target.origin === here.origin && target.pathname === "/" && here.pathname !== "/") return "This one points to the home page instead of this page.";
  return null;
}
