// Accessibility score: 0–100, based only on automated (definite) issues.
// "Needs review" items never change the score, because we cannot confirm them.
//
// Formula, per page:
//   each failing rule costs its base weight, plus a quarter of that weight for
//   every additional failing element, capped at 2× the base weight per rule.
//   score = max(0, 100 − total cost)
// Site score = average page score.
// The cap keeps one widespread problem (e.g. 200 low-contrast links) from
// hiding everything else at zero.
import type { Domain, Impact, Issue, PageResult, ReleaseGroup, ScanSummary, Scan } from "./types";

// Scored areas. "journey" holds observed concerns only and is deliberately not scored.
const DOMAINS: Domain[] = ["accessibility", "security", "errors", "seo"];

export const IMPACT_WEIGHT: Record<Impact, number> = {
  critical: 10,
  serious: 6,
  moderate: 3,
  minor: 1,
};

/** Score for one audit area (default: accessibility). Older scans without `domain` count as accessibility. */
export function scorePage(issues: Issue[], domain: Domain = "accessibility"): number {
  let cost = 0;
  for (const issue of issues) {
    if (issue.source !== "automated" || (issue.domain ?? "accessibility") !== domain) continue;
    const base = IMPACT_WEIGHT[issue.impact];
    const extra = Math.max(0, issue.nodes.length - 1) * (base / 4);
    cost += Math.min(base + extra, base * 2);
  }
  return Math.max(0, Math.round(100 - cost));
}

/** True if this page's search (SEO) details were read and checked. */
export const seoRead = (p: Pick<PageResult, "seo">) => Boolean(p.seo && !p.seo.unscored);

export function summarise(pages: PageResult[]): ScanSummary {
  const ok = pages.filter((p) => !p.error);
  const byImpact: Record<Impact, number> = { critical: 0, serious: 0, moderate: 0, minor: 0 };
  const byRelease: Record<ReleaseGroup, number> = { blocker: 0, "fix-soon": 0, "can-wait": 0 };
  const byDomain: Record<Domain, number> = { accessibility: 0, security: 0, errors: 0, seo: 0, journey: 0 };
  let journeyConcerns = 0;
  let totalIssues = 0;
  let affectedElements = 0;
  let needsReview = 0;
  let warnings = 0;

  // Count each issue type once per site (same rule on 3 pages = 1 issue type),
  // so the summary matches the grouped issue cards. Elements are counted in full.
  const seen = new Set<string>();
  for (const page of ok) {
    for (const issue of page.issues) {
      const key = `${issue.ruleId}:${issue.source}`;
      const first = !seen.has(key);
      seen.add(key);
      if (issue.source === "automated") {
        affectedElements += issue.nodes.length;
        if (!first) continue;
        totalIssues++;
        byImpact[issue.impact]++;
        byRelease[issue.releaseGroup]++;
        byDomain[issue.domain ?? "accessibility"]++;
      } else if (issue.source === "needs-review" && first) {
        needsReview++;
      } else if (issue.source === "warning" && first) {
        warnings++;
      } else if (issue.source === "observed") {
        journeyConcerns++;
        if (first) byDomain.journey++;
      }
    }
  }

  const avg = (d: Domain, list = ok) =>
    list.length ? Math.round(list.reduce((sum, p) => sum + (p.scores?.[d] ?? scorePage(p.issues, d)), 0) / list.length) : 0;
  const scores = Object.fromEntries(DOMAINS.map((d) => [d, avg(d)])) as Record<Domain, number>;
  // SEO only counts pages whose search details were read; if none were, there is no SEO score.
  const withSeo = ok.filter(seoRead);
  if (withSeo.length) scores.seo = avg("seo", withSeo);
  else delete (scores as Partial<typeof scores>).seo;
  const score = scores.accessibility;

  return {
    score,
    scores,
    byDomain,
    journeyConcerns,
    pagesScanned: ok.length,
    pagesFailed: pages.length - ok.length,
    totalIssues,
    affectedElements,
    needsReview,
    warnings,
    byImpact,
    byRelease,
  };
}

export function scoreBand(score: number): { label: string; tone: "good" | "fair" | "poor" } {
  if (score >= 90) return { label: "Good", tone: "good" };
  if (score >= 70) return { label: "Needs work", tone: "fair" };
  return { label: "Poor", tone: "poor" };
}

/** Was any speed figure read at all: ours during the scan, or Google's? */
export function speedMeasured(scan: Pick<Scan, "pages" | "publicData">): boolean {
  return (
    scan.publicData?.realSpeed?.status === "ok" ||
    scan.publicData?.lab?.status === "ok" ||
    scan.pages.some((p) => !p.error && Boolean(p.loadMs || p.vitals?.lcp || p.vitals?.fcp))
  );
}

/** The word shown beside the health score. A critical problem outranks a high score. */
export function verdict(score: number, critical: number): { label: string; tone: "good" | "fair" | "poor" } {
  if (critical > 0) return { label: critical === 1 ? "1 critical problem" : `${critical} critical problems`, tone: "poor" };
  return scoreBand(score);
}

// SEO uses Lighthouse's own checks and weights (v13), so a page scores the same as in
// PageSpeed Insights. Each check passes or fails; being blocked from search weighs most.
const SEO_AUDITS: { id: string; weight: number; rules: string[] }[] = [
  { id: "is-crawlable", weight: 93 / 23, rules: ["seo-noindex", "seo-robots-blocked"] },
  { id: "document-title", weight: 1, rules: ["seo-title-missing"] },
  { id: "meta-description", weight: 1, rules: ["seo-description-missing"] },
  { id: "http-status-code", weight: 1, rules: [] }, // pages with an error status are never scored
  { id: "link-text", weight: 1, rules: ["seo-link-text"] },
  { id: "crawlable-anchors", weight: 1, rules: ["seo-crawlable-links"] },
  { id: "robots-txt", weight: 1, rules: ["seo-robots-invalid"] },
  { id: "image-alt", weight: 1, rules: ["seo-image-alt"] },
  { id: "hreflang", weight: 1, rules: ["seo-hreflang"] },
  { id: "canonical", weight: 1, rules: ["seo-canonical-invalid"] },
];

function seoScore(issues: Issue[], notApplicable: string[]): number {
  const failed = new Set(issues.filter((i) => i.domain === "seo" && i.source === "automated").map((i) => i.ruleId));
  const audits = SEO_AUDITS.filter((a) => !notApplicable.includes(a.id));
  const total = audits.reduce((n, a) => n + a.weight, 0);
  const passed = audits.filter((a) => !a.rules.some((r) => failed.has(r))).reduce((n, a) => n + a.weight, 0);
  return Math.round((passed / total) * 100);
}

/** A page's scores, leaving out SEO when it could not be read (nothing found is not a pass). */
export function pageScores(issues: Issue[], seo: PageResult["seo"]): Record<Domain, number> {
  const scores = scoreAll(issues, seo?.notApplicable);
  if (!seoRead({ seo })) delete (scores as Partial<typeof scores>).seo;
  return scores;
}

/** All per-domain scores for a page. `seoNotApplicable`: see SeoFacts.notApplicable. */
export function scoreAll(issues: Issue[], seoNotApplicable: string[] = []): Record<Domain, number> {
  return Object.fromEntries(
    DOMAINS.map((d) => [d, d === "seo" ? seoScore(issues, seoNotApplicable) : scorePage(issues, d)]),
  ) as Record<Domain, number>;
}

/** Overall health = average of the three scored areas. Journey is never scored. */
export function overallHealth(scan: Pick<Scan, "summary">): number {
  const s = scan.summary!.scores;
  if (!s) return scan.summary!.score;
  return Math.round((s.accessibility + s.security + s.errors) / 3);
}
