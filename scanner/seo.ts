// Search basics: what Google and social networks read from each page's <head>.
// Reads the rendered page (after JavaScript), which is also what Google indexes.
//
// Per page:   missing / too long / too short / duplicate-tag titles and descriptions,
//             "noindex" (meta robots or X-Robots-Tag), canonical problems, social preview tags.
// Per site:   the same title or description used on several pages (siteSeo).
import type { Page, Response } from "playwright";
import { finding, evidence, type RawIssue } from "./findings";
import type { PageResult, SeoFacts } from "../src/lib/types";

// Google shows roughly 50–60 characters of a title and 150–160 of a description.
const TITLE_MAX = 60;
const TITLE_MIN = 10;
const DESC_MAX = 160;
const DESC_MIN = 50;

export async function readSeo(page: Page, response: Response | null): Promise<SeoFacts> {
  const facts = await page.evaluate(() => {
    const content = (sel: string) => document.querySelector<HTMLMetaElement>(sel)?.content?.trim() || undefined;
    // <title> inside inline SVG icons isn't the page title.
    const titles = [...document.querySelectorAll("title")].filter((t) => !t.closest("svg"));
    const descs = [...document.querySelectorAll<HTMLMetaElement>('meta[name="description" i]')];
    const canonicalHref = document.querySelector('link[rel~="canonical" i]')?.getAttribute("href");
    let canonical: string | undefined;
    try {
      canonical = canonicalHref ? new URL(canonicalHref, location.href).toString() : undefined;
    } catch {
      canonical = canonicalHref ?? undefined;
    }
    return {
      title: (titles[0]?.textContent ?? "").replace(/\s+/g, " ").trim(),
      titleCount: titles.length,
      description: (descs[0]?.content ?? "").replace(/\s+/g, " ").trim(),
      descriptionCount: descs.length,
      canonical,
      robots: [...document.querySelectorAll<HTMLMetaElement>('meta[name="robots" i], meta[name="googlebot" i]')]
        .map((m) => m.content)
        .join(", "),
      h1Count: document.querySelectorAll("h1").length,
      ogTitle: content('meta[property="og:title" i]'),
      ogImage: content('meta[property="og:image" i]'),
    };
  });
  // The server can also say "noindex" in a header, invisible in the HTML.
  const header = response?.headers()["x-robots-tag"];
  const robots = [facts.robots, header].filter(Boolean).join(", ").toLowerCase() || undefined;
  return { ...facts, robots };
}

export function seoFindings(seo: SeoFacts, pageUrl: string): RawIssue[] {
  const out: RawIssue[] = [];
  const base = { domain: "seo" as const, pageUrl };

  // ---- Title
  if (!seo.title) {
    out.push(
      finding({
        ...base,
        ruleId: "seo-title-missing",
        category: "page-titles",
        impact: "serious",
        title: "Page has no title",
        description: "Google shows the page title as the blue link in search results. Without one, Google makes one up, and the browser tab shows the bare address.",
        nodes: [evidence("<title>", seo.titleCount ? "<title></title> (empty)" : "No <title> tag in the page head")],
      }),
    );
  } else if (seo.title.length > TITLE_MAX || seo.title.length < TITLE_MIN) {
    const long = seo.title.length > TITLE_MAX;
    out.push(
      finding({
        ...base,
        ruleId: "seo-title-length",
        category: "page-titles",
        impact: "minor",
        source: "warning",
        title: long ? `Page title is too long (${seo.title.length} characters)` : `Page title is very short (${seo.title.length} characters)`,
        description: long
          ? `Google cuts titles off after about ${TITLE_MAX} characters, so the end of this one won't show in search results.`
          : "A very short title doesn't tell searchers what the page offers.",
        nodes: [evidence("<title>", seo.title)],
      }),
    );
  }
  if (seo.titleCount > 1) {
    out.push(
      finding({
        ...base,
        ruleId: "seo-title-multiple",
        category: "page-titles",
        impact: "minor",
        source: "warning",
        title: `Page has ${seo.titleCount} title tags`,
        description: "Only the first title is used. Extra ones usually come from a theme and a plugin both adding a title.",
        nodes: [evidence("<title>", `${seo.titleCount} <title> tags; first: ${seo.title || "(empty)"}`)],
      }),
    );
  }

  // ---- Meta description
  if (!seo.description) {
    out.push(
      finding({
        ...base,
        ruleId: "seo-description-missing",
        category: "meta-descriptions",
        impact: "moderate",
        title: "Page has no meta description",
        description: "Google often uses the meta description as the grey text under the link in search results. Without it, Google picks a random snippet from the page.",
        nodes: [evidence('<meta name="description">', seo.descriptionCount ? "Description tag is empty" : "No meta description tag in the page head")],
      }),
    );
  } else if (seo.description.length > DESC_MAX || seo.description.length < DESC_MIN) {
    const long = seo.description.length > DESC_MAX;
    out.push(
      finding({
        ...base,
        ruleId: "seo-description-length",
        category: "meta-descriptions",
        impact: "minor",
        source: "warning",
        title: long ? `Meta description is too long (${seo.description.length} characters)` : `Meta description is very short (${seo.description.length} characters)`,
        description: long
          ? `Google cuts descriptions off after about ${DESC_MAX} characters.`
          : "A short description wastes the space Google gives you to persuade people to click.",
        nodes: [evidence('<meta name="description">', seo.description)],
      }),
    );
  }
  if (seo.descriptionCount > 1) {
    out.push(
      finding({
        ...base,
        ruleId: "seo-description-multiple",
        category: "meta-descriptions",
        impact: "minor",
        source: "warning",
        title: `Page has ${seo.descriptionCount} meta descriptions`,
        description: "Search engines may pick either one. Usually a theme and an SEO plugin both add a description.",
        nodes: [evidence('<meta name="description">', `${seo.descriptionCount} description tags`)],
      }),
    );
  }

  // ---- Indexing. noindex is sometimes intentional (thank-you pages, staging), so a person must confirm.
  if (seo.robots && /\b(noindex|none)\b/.test(seo.robots)) {
    out.push(
      finding({
        ...base,
        ruleId: "seo-noindex",
        category: "indexing",
        impact: "serious",
        source: "needs-review",
        title: "Page tells Google not to list it (noindex)",
        description: "This page won't appear in search results. That's right for thank-you or private pages, but a common launch mistake on real pages (left over from a staging site).",
        nodes: [evidence("robots", seo.robots)],
      }),
    );
  }
  if (seo.canonical) {
    let other = false;
    try {
      other = new URL(seo.canonical).hostname.replace(/^www\./, "") !== new URL(pageUrl).hostname.replace(/^www\./, "");
    } catch {
      /* malformed canonical: reported below as-is */
    }
    if (other) {
      out.push(
        finding({
          ...base,
          ruleId: "seo-canonical-other-site",
          category: "indexing",
          impact: "moderate",
          source: "warning",
          title: "Canonical link points to a different website",
          description: "The canonical tag tells Google which address is the real one. Pointing to another domain (often a staging or old domain) can drop this page from search.",
          nodes: [evidence('<link rel="canonical">', seo.canonical)],
        }),
      );
    }
  } else {
    out.push(
      finding({
        ...base,
        ruleId: "seo-canonical-missing",
        category: "indexing",
        impact: "minor",
        source: "warning",
        title: "No canonical link",
        description: "Without a canonical tag, versions of the address with tracking codes or a trailing slash can compete with each other in search.",
        nodes: [evidence('<link rel="canonical">', "Not found")],
      }),
    );
  }

  // ---- Social sharing preview
  const missing = [!seo.ogTitle && "og:title", !seo.ogImage && "og:image"].filter(Boolean) as string[];
  if (missing.length) {
    out.push(
      finding({
        ...base,
        ruleId: "seo-social-missing",
        category: "social-sharing",
        impact: "minor",
        source: "warning",
        title: "No social sharing preview",
        description: "When someone shares this page on WhatsApp, LinkedIn or Facebook, there's no set title or image, so the preview looks bare or picks a random image.",
        nodes: [evidence("Open Graph", `Missing: ${missing.join(", ")}`)],
      }),
    );
  }
  return out;
}

/**
 * Images without alt text also count as an SEO error in Lighthouse (Google Images reads alt text).
 * Reuses the accessibility result instead of testing again.
 */
export function imageAltForSeo(issues: RawIssue[], pageUrl: string): RawIssue[] {
  const found = issues.find((i) => i.ruleId === "image-alt" && i.source === "automated");
  if (!found) return [];
  return [
    finding({
      domain: "seo",
      pageUrl,
      ruleId: "seo-image-alt",
      category: "seo-images",
      impact: "moderate",
      title: "Images have no alt text for search engines",
      description: "Google uses alt text to understand images and show them in image search. Also listed under Accessibility: one fix solves both.",
      helpUrl: "https://developer.chrome.com/docs/lighthouse/accessibility/image-alt/",
      nodes: found.nodes,
    }),
  ];
}

/** The same title or description on several scanned pages. Google may treat them as duplicates. */
export function siteSeo(pages: PageResult[]): RawIssue[] {
  const out: RawIssue[] = [];
  const ok = pages.filter((p) => p && !p.error && p.seo);
  const groups = (pick: (p: PageResult) => string) => {
    const by = new Map<string, string[]>();
    for (const p of ok) {
      const key = pick(p).trim().toLowerCase();
      if (key) by.set(key, [...(by.get(key) ?? []), p.url]);
    }
    return [...by.entries()].filter(([, urls]) => urls.length > 1);
  };

  const titles = groups((p) => p.seo!.title);
  if (titles.length) {
    out.push(
      finding({
        domain: "seo",
        pageUrl: ok[0].url,
        ruleId: "seo-duplicate-title",
        category: "page-titles",
        impact: "moderate",
        source: "warning", // Lighthouse tests one page at a time, so this isn't part of its score
        title: `${titles.reduce((n, [, u]) => n + u.length, 0)} pages share the same title`,
        description: "Each page should have its own title. When several pages share one, Google can't tell which to show and searchers can't tell them apart.",
        nodes: titles.flatMap(([title, urls]) => urls.map((u) => evidence(u, `"${title}"`))),
      }),
    );
  }
  const descs = groups((p) => p.seo!.description);
  if (descs.length) {
    out.push(
      finding({
        domain: "seo",
        pageUrl: ok[0].url,
        ruleId: "seo-duplicate-description",
        category: "meta-descriptions",
        impact: "minor",
        source: "warning",
        title: `${descs.reduce((n, [, u]) => n + u.length, 0)} pages share the same meta description`,
        description: "A description copied across pages usually comes from a theme default. Google tends to ignore it and pick its own snippet.",
        nodes: descs.flatMap(([d, urls]) => urls.map((u) => evidence(u, `"${d.slice(0, 120)}"`))),
      }),
    );
  }
  return out;
}
