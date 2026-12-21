// Ranked improvement roadmap. Turns grouped issues into Now / Next / Later,
// ordered by priority = severity × reach ÷ effort.
// Reach uses imported traffic when available (GA4, Clarity, Search Console, Ads),
// otherwise the number of pages and elements affected.
import { briefBoost, matchesGoal } from "./brief";
import type { DataImport, DataSource, ScanBrief } from "./types";
import type { GroupedIssue } from "./group";
import { IMPACT_WEIGHT } from "./scoring";
import { normalisePath, trafficFor } from "./imports";

export type Effort = "S" | "M" | "L";

// AI-speed estimates: Claude makes the change and a person on our team reviews, tests and
// deploys it. The low end is the figure shown everywhere (one number, no ranges); it includes
// that review, so it is well below hand-coding times. Still estimates: the repair plan and
// emails say so, and they are not quotes.
export const EFFORT_INFO: Record<Effort, { label: string; hours: [number, number] }> = {
  S: { label: "Quick fix (about 10 minutes)", hours: [0.15, 0.25] },
  M: { label: "About 30 minutes", hours: [0.5, 1] },
  L: { label: "About 2 hours", hours: [2, 4] },
};

const EFFORT_BY_RULE: Record<string, Effort> = {
  "html-has-lang": "S",
  "html-lang-valid": "S",
  "document-title": "S",
  "landmark-one-main": "S",
  "page-has-heading-one": "S",
  "select-name": "S",
  "button-name": "S",
  "link-name": "S",
  "frame-title": "S",
  "meta-viewport": "S",
  "empty-heading": "S",
  "image-alt": "M",
  "color-contrast": "M",
  label: "M",
  "heading-order": "M",
  "target-size": "M",
  "focus-visible": "M",
  "link-in-text-block": "S",
  region: "L",
  "keyboard-trap": "L",
  "scrollable-region-focusable": "S",
  // security
  "no-https": "M",
  "no-https-redirect": "S",
  "certificate-expiring": "S",
  "mixed-content": "M",
  "missing-hsts": "S",
  "missing-csp": "L",
  "missing-clickjacking-protection": "S",
  "missing-nosniff": "S",
  "missing-referrer-policy": "S",
  "version-disclosure": "S",
  "insecure-cookies": "M",
  "vulnerable-library": "L",
  "cms-version-exposed": "S",
  "insecure-form": "M",
  // errors
  "js-crash": "M",
  "console-errors": "M",
  "broken-resources": "S",
  "broken-links": "S",
  "slow-load": "L",
  // search
  "seo-title-missing": "S",
  "seo-noindex": "S",
  "seo-robots-blocked": "S",
  "seo-robots-invalid": "S",
  "seo-canonical-invalid": "S",
  "seo-link-text": "S",
  // extra accessibility
  "reflow-320": "M",
  "text-spacing": "M",
  "audio-autoplay": "S",
  // journey
  "no-next-step": "S",
  "cta-below-fold": "M",
  "long-form": "M",
  "contact-hard-to-find": "S",
  "conversion-far": "M",
  "cta-broken": "S",
  "vague-links": "S",
  "crowded-navigation": "M",
};

export function effortFor(issue: GroupedIssue): Effort {
  const base = EFFORT_BY_RULE[issue.ruleId] ?? "M";
  // Many affected elements usually means a template fix plus content clean-up.
  if (base === "S" && issue.totalNodes > 20) return "M";
  return base;
}

/** Rough hours for our team to fix a set of problems: the sum of each one's effort range. */
export function hoursFor(issues: GroupedIssue[]): [number, number] {
  return issues.reduce<[number, number]>(
    (acc, i) => {
      const h = EFFORT_INFO[effortFor(i)].hours;
      return [acc[0] + h[0], acc[1] + h[1]];
    },
    [0, 0],
  );
}

/** Our working day: 8 to 9 hours. Days are counted at 9, the low end of the time. */
const WORKDAY_HOURS = 9;

/**
 * One approximate time, from the low end of the estimate (no "5–6 days" ranges):
 * "approx. 20 minutes", "approx. 4 hours". Minutes under an hour (in 5s, at least 10),
 * hours up to two working days (18 hours), then days.
 */
export function timeLabel([lo]: [number, number]): string {
  if (lo < 1) {
    const m = Math.max(10, Math.round((lo * 60) / 5) * 5);
    return m >= 60 ? "approx. 1 hour" : `approx. ${m} minutes`;
  }
  if (lo < 2 * WORKDAY_HOURS) {
    const h = Math.max(1, Math.round(lo));
    return `approx. ${h} hour${h === 1 ? "" : "s"}`;
  }
  const d = Math.round(lo / WORKDAY_HOURS);
  return `approx. ${d} working days`;
}

/** The same single time for places that showed "X–Y hours": "approx. 4 hours". */
export const hoursLabel = (hours: [number, number]) => timeLabel(hours);

export interface RoadmapItem {
  issue: GroupedIssue;
  effort: Effort;
  priority: number;
  /** Traffic reaching affected pages, if data was imported. */
  reach: { value: number; label: string } | null;
  /** Extra evidence from imported behaviour/ads data. */
  signals: string[];
  quickWin: boolean;
}

export interface Roadmap {
  now: RoadmapItem[];
  next: RoadmapItem[];
  later: RoadmapItem[];
  hours: [number, number];
  usesTraffic: boolean;
}

const RELEASE_FACTOR = { blocker: 3, "fix-soon": 2, "can-wait": 1 };
const EFFORT_FACTOR: Record<Effort, number> = { S: 1, M: 2, L: 4 };
// Categories where Clarity rage/dead clicks are likely related to the issue.
const CLICK_RELATED = new Set(["links-buttons", "forms", "keyboard", "aria", "focus"]);

function sumMetric(imp: DataImport | undefined, paths: string[], metric: string): number {
  if (!imp) return 0;
  return imp.rows.filter((r) => paths.includes(r.path)).reduce((s, r) => s + (r.metrics[metric] ?? 0), 0);
}

export function buildRoadmap(
  issues: GroupedIssue[],
  imports: Partial<Record<DataSource, DataImport>> = {},
  /** Guided version: put what the visitor cares about first. */
  brief?: ScanBrief,
): Roadmap {
  const usesTraffic = Object.keys(imports).length > 0;
  const items: RoadmapItem[] = issues
    // Confirmed issues plus observed journey concerns (never "needs review" guesses).
    // Image alt text is listed under Accessibility too: plan (and count the hours for) one fix.
    .filter((i) => (i.source === "automated" || i.source === "observed") && i.ruleId !== "seo-image-alt")
    .map((issue) => {
      const effort = effortFor(issue);
      const paths = issue.pages.map((p) => normalisePath(p.url));

      // Reach: total traffic over affected pages, using the first page's metric label.
      const hits = issue.pages.map((p) => trafficFor(imports, p.url)).filter((t) => t !== null);
      const reach: RoadmapItem["reach"] = hits.length
        ? { value: hits.reduce((sum, t) => sum + t.value, 0), label: hits[0].label }
        : null;
      const reachFactor = reach
        ? 1 + Math.log10(1 + reach.value)
        : 1 + Math.log2(issue.pages.length) + Math.log10(1 + issue.totalNodes);

      const signals: string[] = [];
      if (CLICK_RELATED.has(issue.category)) {
        const rage = sumMetric(imports.clarity, paths, "rage clicks");
        const dead = sumMetric(imports.clarity, paths, "dead clicks");
        if (rage || dead) signals.push(`Clarity: ${rage} rage clicks and ${dead} dead clicks on affected pages`);
      }
      const cost = sumMetric(imports.ads, paths, "cost");
      if (cost) signals.push(`Google Ads: ${cost.toLocaleString()} in ad cost lands on affected pages`);
      const searchClicks = sumMetric(imports.gsc, paths, "clicks");
      if (searchClicks) signals.push(`Search Console: ${searchClicks.toLocaleString()} search clicks to affected pages`);

      const priority =
        (briefBoost(issue, brief) * IMPACT_WEIGHT[issue.impact] * RELEASE_FACTOR[issue.releaseGroup] * reachFactor * (signals.length ? 1.25 : 1)) /
        EFFORT_FACTOR[effort];
      const quickWin = effort === "S" && issue.releaseGroup !== "can-wait";
      return { issue, effort, priority, reach, signals, quickWin };
    })
    .sort((a, b) => b.priority - a.priority);

  // Problems that affect the visitor's goal always lead, whatever their size: that's what
  // they asked for. Launch blockers in other areas come straight after.
  const goal = items.filter((i) => matchesGoal(i.issue, brief));
  const rest = items.filter((i) => !goal.includes(i));
  if (goal.length) rest.sort((a, b) => Number(b.issue.releaseGroup === "blocker") - Number(a.issue.releaseGroup === "blocker"));
  const now = [...goal, ...rest.filter((i) => i.issue.releaseGroup === "blocker" || i.quickWin)];
  const next = items.filter((i) => !now.includes(i) && i.issue.releaseGroup === "fix-soon");
  const later = items.filter((i) => !now.includes(i) && !next.includes(i));
  const hours = items.reduce<[number, number]>(
    (acc, i) => [acc[0] + EFFORT_INFO[i.effort].hours[0], acc[1] + EFFORT_INFO[i.effort].hours[1]],
    [0, 0],
  );
  return { now, next, later, hours, usesTraffic };
}
