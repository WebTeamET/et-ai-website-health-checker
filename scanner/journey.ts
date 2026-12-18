// Business Journey Detective: reads public pages the way a first-time visitor
// would and records where they might get stuck on the way to an enquiry,
// booking or purchase.
//
// Everything here is an OBSERVED usability concern from public pages. Nothing
// claims lost sales; real drop-off needs analytics data.
import type { Page } from "playwright";
import { evidence, finding, type RawIssue } from "./findings";
import type { JourneyMap, JourneyPage, JourneyStage, PageResult, PageType, Viewport } from "../src/lib/types";

// Words that signal a business action (enquire, book, buy…).
const CTA_WORDS =
  /\b(contact|get in touch|enquir|inquir|quote|book|appointment|schedule|reserve|buy|add to (cart|bag|basket)|shop now|order|checkout|sign ?up|register|get started|start (free|now|your)|free trial|try (it )?free|request|demo|call (us|now)|whatsapp|subscribe|apply|download|talk to|hire|consult)\b/i;
const VAGUE_TEXT = /^(click here|here|read more|more|learn more|details|link|go|this)$/i;

/** Collects the journey facts for one page in one viewport. */
export async function extractJourney(page: Page, viewport: Viewport): Promise<JourneyPage> {
  const data = await page.evaluate(
    ({ ctaSource, vagueSource }) => {
      const ctaRe = new RegExp(ctaSource, "i");
      const vagueRe = new RegExp(vagueSource, "i");
      const vh = window.innerHeight;
      const visible = (el: Element) => {
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity) > 0;
      };
      const textOf = (el: Element) =>
        ((el as HTMLElement).innerText || el.getAttribute("aria-label") || (el as HTMLInputElement).value || "")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 60);

      const ctas = Array.from(document.querySelectorAll("a[href], button, input[type=submit]"))
        .filter((el) => visible(el) && ctaRe.test(textOf(el)))
        .slice(0, 25)
        .map((el) => {
          const r = el.getBoundingClientRect();
          return {
            text: textOf(el),
            href: (el as HTMLAnchorElement).href || "",
            aboveFold: r.top + window.scrollY < vh,
            // Menu/footer links repeat on every page; the page's own buttons matter more.
            inNav: !!el.closest("header, nav, footer, [role=banner], [role=navigation], [role=contentinfo]"),
          };
        })
        .sort((a, b) => Number(a.inNav) - Number(b.inNav));

      const header = document.querySelector("header, nav, [role=banner], [role=navigation]");
      const headerLinks = header ? Array.from(header.querySelectorAll("a[href]")).filter(visible) : [];
      const navLinks = Array.from(document.querySelectorAll("nav a[href], [role=navigation] a[href]")).filter(visible);

      const forms = Array.from(document.querySelectorAll("form"))
        .filter(visible)
        .map((f) => {
          const fields = Array.from(
            f.querySelectorAll("input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=checkbox]):not([type=radio]), select, textarea"),
          ).filter(visible);
          // Skip search boxes and newsletter one-liners; they aren't conversion forms.
          const isSearch = f.getAttribute("role") === "search" || !!f.querySelector("input[type=search]");
          return {
            fields: fields.length,
            required: fields.filter((x) => (x as HTMLInputElement).required || x.getAttribute("aria-required") === "true").length,
            labels: fields.map((x) => x.getAttribute("name") || x.getAttribute("placeholder") || x.tagName.toLowerCase()).slice(0, 15),
            isSearch,
          };
        })
        .filter((f) => !f.isSearch && f.fields > 0);

      // Animated headings often wrap each word in its own element, with no spaces between them
      // ("WECRAFTCUSTOMWEB"). If a "word" is that long, join the pieces with spaces instead.
      const h1 = document.querySelector("h1");
      let h1Text = h1?.textContent?.replace(/\s+/g, " ") ?? "";
      if (h1 && /\S{25,}/.test(h1Text)) {
        const parts: string[] = [];
        const walker = document.createTreeWalker(h1, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) if (walker.currentNode.nodeValue?.trim()) parts.push(walker.currentNode.nodeValue.trim());
        // Letter-by-letter splits can't be put back together: use the label, or fall back to the page title.
        const perLetter = parts.length > 0 && parts.join("").length / parts.length < 2;
        h1Text = h1.getAttribute("aria-label") || (perLetter ? "" : parts.join(" "));
      }

      return {
        title: document.title,
        h1: h1Text.trim().slice(0, 100),
        ctas,
        hasTel: !!document.querySelector('a[href^="tel:"]'),
        hasMailto: !!document.querySelector('a[href^="mailto:"]'),
        contactInHeader: headerLinks.some((a) => /contact|get in touch|enquir|call|book/i.test(textOf(a) + (a as HTMLAnchorElement).href)),
        navCount: navLinks.length,
        // Where the main menu points (used to judge which pages are easy to find).
        navHrefs: [...new Set([...navLinks, ...headerLinks].map((a) => (a as HTMLAnchorElement).href))].slice(0, 80),
        vagueLinks: Array.from(document.querySelectorAll("a[href]"))
          .filter((a) => visible(a) && vagueRe.test(textOf(a)))
          .map(textOf)
          .slice(0, 10),
        forms,
        hasCart: !!document.querySelector('[class*="add-to-cart" i], [name="add-to-cart"], button[name*="cart" i]'),
        isArticle: !!document.querySelector("article time, [itemprop=datePublished]"),
      };
    },
    { ctaSource: CTA_WORDS.source, vagueSource: VAGUE_TEXT.source },
  );

  return {
    url: page.url(),
    viewport,
    type: classify(page.url(), data),
    title: data.title,
    h1: data.h1,
    ctas: data.ctas,
    hasTel: data.hasTel,
    hasMailto: data.hasMailto,
    contactInHeader: data.contactInHeader,
    navCount: data.navCount,
    navHrefs: data.navHrefs,
    vagueLinks: data.vagueLinks,
    forms: data.forms.map(({ fields, required, labels }) => ({ fields, required, labels })),
  };
}

function classify(url: string, d: { title: string; h1: string; forms: unknown[]; hasCart: boolean; isArticle: boolean }): PageType {
  const path = new URL(url).pathname.toLowerCase();
  const text = `${path} ${d.title} ${d.h1}`.toLowerCase();
  if (path === "/" || /^\/(index|home)(\.\w+)?$/.test(path)) return "home";
  if (/contact|get-in-touch|enquir|inquir/.test(text)) return "contact";
  if (/book|appointment|schedul|reserv/.test(text)) return "booking";
  if (/checkout|cart|basket/.test(path)) return "checkout";
  if (d.hasCart || /\/(product|products|shop|item|p)\//.test(path)) return "product";
  if (/pricing|plans|price/.test(path)) return "pricing";
  if (/service|solution|what-we-do|treatment|offer/.test(text)) return "service";
  if (/\/(lp|landing|campaign|offer)s?\//.test(path)) return "landing";
  if (d.isArticle || /\/(blog|news|article|insight)s?\//.test(path)) return "content";
  if (/about|team|story|who-we-are/.test(text)) return "about";
  return "other";
}

const KEY_PAGES: PageType[] = ["home", "product", "service", "pricing", "landing"];

/** Page-level concerns from the desktop + mobile journey facts. */
export function journeyConcerns(desktop: JourneyPage | undefined, mobile: JourneyPage | undefined): RawIssue[] {
  const base = desktop ?? mobile;
  if (!base) return [];
  const pageUrl = base.url;
  const out: RawIssue[] = [];
  const add = (f: Omit<Parameters<typeof finding>[0], "domain" | "pageUrl" | "source">) =>
    out.push(finding({ ...f, domain: "journey", pageUrl, source: "observed" }));

  if (KEY_PAGES.includes(base.type)) {
    if (!base.ctas.length && !(mobile?.ctas.length ?? 0)) {
      add({
        ruleId: "no-next-step",
        category: "next-step",
        impact: "serious",
        title: "No obvious next action on this page",
        description: `This ${base.type} page has no visible button or link like "Contact us", "Get a quote", "Book" or "Buy". Visitors who are ready to act may not know where to go.`,
        nodes: [evidence("Page", `${base.title || pageUrl}`, "No call-to-action text was found on the page.")],
      });
    } else {
      const missing = [desktop, mobile].filter((j) => j && j.ctas.length && !j.ctas.some((c) => c.aboveFold)) as JourneyPage[];
      if (missing.length) {
        const first = missing[0].ctas[0];
        add({
          ruleId: "cta-below-fold",
          category: "cta",
          impact: "moderate",
          title: `Main action is hidden below the first screen (${missing.map((m) => m.viewport).join(" & ")})`,
          description: "Visitors must scroll before they see any way to act. Many decide in the first few seconds.",
          nodes: missing.map((m) => evidence(m.viewport, `First action found lower down: "${first.text}"`)),
        });
      }
    }
  }

  for (const form of base.forms) {
    if (form.fields > 6) {
      add({
        ruleId: "long-form",
        category: "forms-journey",
        impact: form.fields > 10 ? "serious" : "moderate",
        title: `Form asks for ${form.fields} fields at once`,
        description: "Long forms are a common reason visitors give up. Ask only for what you need to reply, and collect the rest later.",
        nodes: [evidence("form", `Fields: ${form.labels.join(", ")}`, `${form.required} marked as required`)],
      });
    }
  }

  if (base.type === "home" && base.navCount > 12) {
    add({
      ruleId: "crowded-navigation",
      category: "navigation",
      impact: "minor",
      title: `Main navigation has ${base.navCount} links`,
      description: "Too many choices slow people down. Group or trim items so the main paths stand out.",
      nodes: [evidence("nav", `${base.navCount} visible navigation links`)],
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Site-level journey map, built after all pages are scanned.

const STAGE: Record<PageType, JourneyStage> = {
  home: "entry",
  landing: "entry",
  service: "explore",
  product: "explore",
  pricing: "explore",
  about: "explore",
  content: "explore",
  contact: "convert",
  booking: "convert",
  checkout: "convert",
  other: "other",
};

function keyOf(url: string): string {
  try {
    const u = new URL(url);
    return `${u.hostname.replace(/^www\./, "")}${u.pathname.replace(/\/+$/, "") || "/"}`;
  } catch {
    return url;
  }
}

export function buildJourneyMap(
  pages: PageResult[],
  linkStatus: Map<string, number>,
): { map: JourneyMap; concerns: RawIssue[] } {
  const ok = pages.filter((p) => !p.error && p.journey);
  const byKey = new Map(ok.map((p) => [keyOf(p.url), p]));
  // A conversion point is a contact/booking/checkout page, or any page with a real (non-search) form.
  const isConversion = (p: PageResult) => STAGE[p.journey!.type] === "convert" || p.journey!.forms.some((f) => f.fields >= 2);

  const nodes = ok.map((p) => ({
    url: p.url,
    title: p.journey!.h1 || p.title,
    type: p.journey!.type,
    // The start page is always the entry point of the journey.
    stage:
      p === ok[0]
        ? ("entry" as JourneyStage)
        : isConversion(p) && STAGE[p.journey!.type] !== "entry"
          ? ("convert" as JourneyStage)
          : STAGE[p.journey!.type],
    concerns: p.issues.filter((i) => i.source === "observed").length,
    hasCta: p.journey!.ctas.length > 0,
    isConversionPoint: isConversion(p),
  }));

  // Edges: CTA links that lead to another scanned page.
  const edges: JourneyMap["edges"] = [];
  for (const p of ok) {
    for (const cta of p.journey!.ctas) {
      const target = byKey.get(keyOf(cta.href));
      if (target && target !== p && !edges.some((e) => e.from === p.url && e.to === target.url)) {
        edges.push({ from: p.url, to: target.url, via: cta.text, kind: "cta" });
      }
    }
  }
  // Plain links (menus, footers, cards) between scanned pages, for the flow diagram.
  for (const p of ok) {
    for (const href of p.journeyLinks ?? []) {
      const target = byKey.get(keyOf(href));
      if (target && target !== p && !edges.some((e) => e.from === p.url && e.to === target.url)) {
        edges.push({ from: p.url, to: target.url, via: "", kind: "link" });
      }
    }
  }

  // Fewest clicks from the start page to a conversion point, using all links on scanned pages.
  const start = ok[0];
  const conversionPoints = ok.filter(isConversion).map((p) => p.url);
  let clicksToConvert: number | null = null;
  if (start) {
    if (isConversion(start)) clicksToConvert = 0;
    else {
      // BFS over scanned pages using CTA links plus the scanned-page link graph we know about.
      const seen = new Set([keyOf(start.url)]);
      let frontier = [start];
      for (let depth = 1; depth <= 4 && clicksToConvert === null; depth++) {
        const next: PageResult[] = [];
        for (const p of frontier) {
          for (const href of [...p.journey!.ctas.map((c) => c.href), ...(p.journeyLinks ?? [])]) {
            const t = byKey.get(keyOf(href));
            if (!t || seen.has(keyOf(t.url))) continue;
            seen.add(keyOf(t.url));
            if (isConversion(t)) clicksToConvert = depth;
            next.push(t);
          }
        }
        frontier = next;
      }
    }
  }

  // ---- Site-level concerns ----
  const concerns: RawIssue[] = [];
  const add = (f: Omit<Parameters<typeof finding>[0], "domain" | "pageUrl" | "source">) =>
    concerns.push(finding({ ...f, domain: "journey", pageUrl: start?.url ?? "", source: "observed" }));

  const home = ok.find((p) => p.journey!.type === "home") ?? start;
  if (home) {
    const j = home.journey!;
    const anyContactPage = ok.some((p) => p.journey!.type === "contact");
    if (!j.contactInHeader && !j.hasTel && !j.hasMailto) {
      add({
        ruleId: "contact-hard-to-find",
        category: "contact",
        impact: "moderate",
        title: "Contact details are hard to find from the home page",
        description: "We found no contact link in the header or navigation, and no clickable phone number or email on the home page.",
        nodes: [
          evidence("Header / navigation", "No 'Contact' link"),
          evidence("Phone / email", "No tel: or mailto: link"),
          ...(anyContactPage ? [] : [evidence("Pages scanned", "No contact page found among the scanned pages")]),
        ],
      });
    }
  }
  if (start && ok.length > 1 && (clicksToConvert === null || clicksToConvert > 2)) {
    add({
      ruleId: "conversion-far",
      category: "next-step",
      impact: "moderate",
      title:
        clicksToConvert === null
          ? "No enquiry, booking or checkout page reached from the start page"
          : `It takes ${clicksToConvert} clicks to reach an enquiry or booking page`,
      description: "Based on the pages we scanned, the path from the start page to a place where visitors can act is long or unclear.",
      nodes: [evidence("Start page", start.url, `Conversion points found: ${conversionPoints.length || "none"}`)],
    });
  }

  // Calls-to-action that lead to broken pages (uses the broken-link results).
  const brokenCtas = ok.flatMap((p) =>
    p.journey!.ctas
      .filter((c) => (linkStatus.get(c.href) ?? 0) >= 400)
      .map((c) => evidence(c.text, `"${c.text}" → HTTP ${linkStatus.get(c.href)}  ${c.href}`, `On ${p.url}`)),
  );
  if (brokenCtas.length) {
    add({
      ruleId: "cta-broken",
      category: "cta",
      impact: "serious",
      title: "Action buttons lead to error pages",
      description: "Visitors who click these buttons, often the most motivated ones, land on a broken page.",
      nodes: brokenCtas.slice(0, 10),
    });
  }

  return {
    map: { nodes, edges, clicksToConvert, conversionPoints },
    concerns: concerns.map((c) => ({ ...c, viewports: ["desktop"] })),
  };
}
