"use client";

// "Back to the report" on a detail page. Returns to the exact report address the visitor
// came from (home page or the guided /audit-v2 page with ?scan=…&view=…, or /scans/<id>). When the
// previous history entry is that report, it steps back, so the tab and scroll are kept.
// Opened directly (shared link, new tab), it falls back to the home page report.
import Link from "next/link";
import { useRouter } from "next/navigation";

const RETURN_KEY = "report-return";

/** Call when leaving the report for a detail page: remembers the report address for "Back". */
export function markReportReturn() {
  try {
    sessionStorage.setItem(RETURN_KEY, window.location.href);
  } catch {
    /* storage blocked: Back falls back to the plain link */
  }
}

/** The remembered report address, only if it is for this scan and on this site. */
function storedReport(scanId: string): string | null {
  try {
    const from = sessionStorage.getItem(RETURN_KEY);
    if (!from) return null;
    const u = new URL(from);
    const forScan =
      u.searchParams.get("scan") === scanId ||
      u.pathname === `/scans/${scanId}`;
    return u.origin === window.location.origin && forScan
      ? u.pathname + u.search
      : null;
  } catch {
    return null;
  }
}

/** True when the browser's previous history entry is `path` (Navigation API; Chrome and Edge). */
function previousIs(path: string): boolean {
  const nav = (
    window as unknown as {
      navigation?: {
        currentEntry?: { index: number };
        entries(): { url: string | null }[];
      };
    }
  ).navigation;
  const i = nav?.currentEntry?.index;
  if (!nav || i === undefined || i < 1) return false;
  const prev = nav.entries()[i - 1]?.url;
  if (!prev) return false;
  const u = new URL(prev);
  return u.pathname + u.search === path;
}

export function BackToReport({
  scanId,
  site,
}: {
  scanId: string;
  site: string;
}) {
  const router = useRouter();
  const fallback = `/?scan=${scanId}`;
  return (
    <Link
      href={fallback}
      onClick={(e) => {
        // Read on click: sessionStorage only exists in the browser.
        const report = storedReport(scanId);
        if (!report) return; // no remembered report: the plain link to the home page report
        e.preventDefault();
        if (previousIs(report))
          router.back(); // same report, same tab and scroll position
        else router.push(report); // the exact report page the visitor came from
      }}
      className="text-gold-text underline underline-offset-4"
    >
      ← Back to the report for {site}
    </Link>
  );
}
