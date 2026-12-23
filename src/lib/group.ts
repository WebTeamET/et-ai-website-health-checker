// Groups the same rule found on several pages into one card, so a 10-page scan
// shows "Images need alt text · 4 pages" once instead of four times.
import type { Issue, IssueNode } from "./types";

export interface GroupedIssue extends Issue {
  pages: { url: string; nodes: IssueNode[] }[];
  totalNodes: number;
}

export function groupIssues(issues: Issue[]): GroupedIssue[] {
  const map = new Map<string, GroupedIssue>();
  for (const issue of issues) {
    const key = `${issue.ruleId}:${issue.source}`;
    const g = map.get(key);
    if (!g) {
      map.set(key, {
        ...issue,
        id: key,
        pages: [{ url: issue.pageUrl, nodes: issue.nodes }],
        totalNodes: issue.nodes.length,
      });
      continue;
    }
    g.pages.push({ url: issue.pageUrl, nodes: issue.nodes });
    g.totalNodes += issue.nodes.length;
    for (const v of issue.viewports) if (!g.viewports.includes(v)) g.viewports.push(v);
  }
  return [...map.values()];
}

/** Confirmed serious problems. These are shown first, and a site that has one is never called "good". */
export const isCritical = (i: Pick<Issue, "source" | "impact">) => i.source === "automated" && (i.impact === "critical" || i.impact === "serious");

const GROUP_ORDER = { blocker: 0, "fix-soon": 1, "can-wait": 2 };
const IMPACT_ORDER = { critical: 0, serious: 1, moderate: 2, minor: 3 };

/** Blockers first, then by severity, then by how much of the site is affected. */
export function sortGrouped(issues: GroupedIssue[]): GroupedIssue[] {
  return [...issues].sort(
    (a, b) =>
      GROUP_ORDER[a.releaseGroup] - GROUP_ORDER[b.releaseGroup] ||
      IMPACT_ORDER[a.impact] - IMPACT_ORDER[b.impact] ||
      b.pages.length - a.pages.length ||
      b.totalNodes - a.totalNodes,
  );
}

/** How many problems fall under each key. */
export function countBy<K extends string>(issues: GroupedIssue[], key: (i: GroupedIssue) => K): Partial<Record<K, number>> {
  const out: Partial<Record<K, number>> = {};
  for (const i of issues) out[key(i)] = (out[key(i)] ?? 0) + 1;
  return out;
}
