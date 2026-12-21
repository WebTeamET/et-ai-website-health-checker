// "Score climb": how the overall health score rises as fixes are done, against hours of work.
// Uses the scanner's own scoring (scoreAll + the overallHealth average), so the projection is
// the score a re-scan would show if those problems were gone, not a guess.
// Hours are the low end of each fix's effort (same basis as timeLabel / "approx. 7 hours").
import type { GroupedIssue } from "./group";
import { EFFORT_INFO, effortFor, type Effort } from "./roadmap";
import { scoreAll } from "./scoring";
import type { PageResult } from "./types";

const keyOf = (i: { ruleId: string; source: string }) => `${i.ruleId}:${i.source}`;

/** Overall health with the given problems removed, computed like summarise() + overallHealth(). */
function healthWithout(pages: PageResult[], fixed: Set<string>): number {
  const ok = pages.filter((p) => !p.error);
  if (!ok.length) return 0;
  const per = ok.map((p) => scoreAll(p.issues.filter((i) => !fixed.has(keyOf(i))), p.seo?.notApplicable ?? []));
  // Each area is averaged and rounded first, as summarise() does.
  const avg = (d: "accessibility" | "security" | "errors") => Math.round(per.reduce((n, s) => n + s[d], 0) / ok.length);
  return Math.round((avg("accessibility") + avg("security") + avg("errors")) / 3);
}

export interface ClimbStep {
  issue: GroupedIssue;
  effort: Effort;
  /** Hours for this fix (low end of its effort range). */
  hours: number;
  /** Total hours when this fix is done. */
  at: number;
  /** Overall health after this fix (and all before it). */
  score: number;
}

export interface Climb {
  steps: ClimbStep[];
  /** Points each problem adds on its own (0 for SEO, journey and warnings: they aren't in overall health). */
  gain: Map<string, number>;
  start: number;
  /** Highest score reachable, and the hours needed to get there in this order. */
  best: number;
  bestAt: number;
  totalHours: number;
}

/**
 * Orders the fixes by points per hour (biggest score gain for the time first; ties keep the given
 * priority order), then works out the score after each one. `current` is the score the report shows;
 * projections are added to it as differences, so rounding in stored page scores can't make them disagree.
 */
export function scoreClimb(pages: PageResult[], issues: GroupedIssue[], current: number): Climb {
  const base = healthWithout(pages, new Set());
  const gain = new Map<string, number>();
  for (const i of issues) gain.set(i.id, Math.max(0, healthWithout(pages, new Set([keyOf(i)])) - base));

  const hoursOf = (i: GroupedIssue) => EFFORT_INFO[effortFor(i)].hours[0];
  const ordered = issues
    .map((issue, n) => ({ issue, n, rate: (gain.get(issue.id) ?? 0) / hoursOf(issue) }))
    .sort((a, b) => b.rate - a.rate || a.n - b.n)
    .map((x) => x.issue);

  const fixed = new Set<string>();
  const clamp = (n: number) => Math.max(0, Math.min(100, n));
  let at = 0;
  let best = current;
  let bestAt = 0;
  const steps: ClimbStep[] = ordered.map((issue) => {
    fixed.add(keyOf(issue));
    const hours = hoursOf(issue);
    at += hours;
    const score = clamp(current + healthWithout(pages, fixed) - base);
    if (score > best) {
      best = score;
      bestAt = at;
    }
    return { issue, effort: effortFor(issue), hours, at, score };
  });
  return { steps, gain, start: current, best, bestAt, totalHours: at };
}

/** Short time for chips and chart labels: "15 min", "45 min", "1.5 h", "7 h". */
export function shortTime(hours: number): string {
  if (hours < 1) return `${Math.max(5, Math.round((hours * 60) / 5) * 5)} min`;
  return `${Number.isInteger(hours) ? hours : hours.toFixed(1)} h`;
}

/** One time for one fix, no range: the low end of its effort, as the main total uses ("15 min", "1 h", "4 h"). */
export function effortTime(effort: Effort): string {
  return shortTime(EFFORT_INFO[effort].hours[0]);
}
