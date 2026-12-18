// Small helper so security / error checks build findings in one consistent shape.
import { releaseGroupFor } from "../src/lib/rules";
import type { Domain, Impact, Issue, IssueCategory, IssueNode } from "../src/lib/types";

export type RawIssue = Omit<Issue, "id">;

export function finding(input: {
  ruleId: string;
  domain: Domain;
  category: IssueCategory;
  impact: Impact;
  title: string;
  description: string;
  pageUrl: string;
  nodes: IssueNode[];
  helpUrl?: string;
  source?: "automated" | "needs-review" | "warning" | "observed";
  wcag?: string[];
}): RawIssue {
  return {
    ruleId: input.ruleId,
    domain: input.domain,
    engine: "encircle",
    title: input.title,
    description: input.description,
    helpUrl: input.helpUrl,
    impact: input.impact,
    source: input.source ?? "automated",
    category: input.category,
    releaseGroup: releaseGroupFor(input.impact, input.source === "warning"),
    wcag: input.wcag ?? [],
    bestPractice: input.source === "warning",
    viewports: ["desktop"],
    pageUrl: input.pageUrl,
    nodes: input.nodes,
  };
}

/** Evidence row for a non-element finding (a header, a URL, a cookie…). */
export function evidence(target: string, detail: string, summary?: string): IssueNode {
  return { target, html: detail.length > 400 ? `${detail.slice(0, 400)}…` : detail, failureSummary: summary };
}
