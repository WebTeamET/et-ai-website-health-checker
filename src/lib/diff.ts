// Compares two scans of the same site: what was fixed, what is new, what is still open.
// An issue is identified by rule + page path, so it survives re-scans.
import type { Scan } from "./types";

export interface ScanDiff {
  fromId: string;
  fromDate: string;
  scoreFrom: number;
  scoreTo: number;
  fixed: string[];
  added: string[];
  stillOpen: number;
}

function pathOf(url: string): string {
  try {
    return new URL(url).pathname || "/";
  } catch {
    return url;
  }
}

/** Keys of confirmed issues, with a readable label for each. */
function issueKeys(scan: Scan): Map<string, string> {
  const map = new Map<string, string>();
  for (const page of scan.pages) {
    for (const i of page.issues) {
      if (i.source !== "automated") continue;
      const p = pathOf(i.pageUrl);
      map.set(`${i.ruleId}@${p}`, `${i.title} (${p})`);
    }
  }
  return map;
}

export function diffScans(from: Scan, to: Scan): ScanDiff {
  const a = issueKeys(from);
  const b = issueKeys(to);
  return {
    fromId: from.id,
    fromDate: from.finishedAt ?? from.createdAt,
    scoreFrom: from.summary?.score ?? 0,
    scoreTo: to.summary?.score ?? 0,
    fixed: [...a.keys()].filter((k) => !b.has(k)).map((k) => a.get(k)!),
    added: [...b.keys()].filter((k) => !a.has(k)).map((k) => b.get(k)!),
    stillOpen: [...b.keys()].filter((k) => a.has(k)).length,
  };
}
