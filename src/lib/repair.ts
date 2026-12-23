// What a repair request is about: the top fixes and rough effort for one scan.
// Shared by the request page and the email to Encircle, so both show the same thing.
import { groupIssues, isCritical } from "./group";
import { plainTitle } from "./guidance";
import { buildRoadmap } from "./roadmap";
import type { Scan } from "./types";

export interface RepairSummary {
  top: string[];
  /** How many issues the hours cover (errors + journey concerns). */
  total: number;
  hours: [number, number];
}

export function repairSummary(scan: Scan): RepairSummary {
  const r = buildRoadmap(groupIssues(scan.pages.flatMap((p) => p.issues)), {}, scan.brief);
  // Critical problems first, so emails name them before anything else.
  const all = [...r.now, ...r.next, ...r.later].sort((a, b) => Number(isCritical(b.issue)) - Number(isCritical(a.issue)));
  return {
    top: all.slice(0, 3).map((i) => plainTitle(i.issue.ruleId, i.issue.title)),
    total: all.length,
    hours: [Math.round(r.hours[0]), Math.round(r.hours[1])],
  };
}
