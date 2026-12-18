// Items for the shared fix checklist (page and side panel use the same list).
import type { ChecklistItem } from "@/components/FixChecklist";
import { groupIssues, sortGrouped } from "./group";
import { DOMAIN_LABELS } from "./rules";
import type { Scan } from "./types";

const ORDER = ["automated", "warning", "observed"];

export function checklistItems(scan: Scan): ChecklistItem[] {
  const multiPage = scan.pages.length > 1;
  // Errors first, then warnings, then journey concerns; manual checks aren't "fixes".
  return sortGrouped(groupIssues(scan.pages.flatMap((p) => p.issues)))
    .filter((i) => ORDER.includes(i.source))
    .sort((a, b) => ORDER.indexOf(a.source) - ORDER.indexOf(b.source))
    .map((i) => ({
      key: i.id,
      ruleId: i.ruleId,
      title: i.title,
      area: DOMAIN_LABELS[i.domain ?? "accessibility"],
      kind: i.source === "automated" ? "error" : i.source === "warning" ? "warning" : "concern",
      impact: i.impact,
      where: multiPage ? `${i.pages.length} page${i.pages.length === 1 ? "" : "s"}` : `${i.totalNodes} place${i.totalNodes === 1 ? "" : "s"}`,
    }));
}
