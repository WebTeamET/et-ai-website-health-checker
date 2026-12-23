import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getScan } from "@/lib/store";
import { hasAccess, nameKnown, previewFor } from "@/lib/access";
import { teamFixes } from "@/lib/fixes";
import { groupIssues } from "@/lib/group";
import { ToolNav } from "@/components/ToolNav";
import { BackToReport } from "@/components/BackToReport";
import { LeadGatePage } from "@/components/LeadGate";
import { FixesProvider } from "@/components/Team";
import { IssueDetail } from "@/components/FixList";

export const metadata = { title: "Problem details", robots: { index: false } };

// One problem from a scan, on its own page: opened by "View more" in the report.
export default function IssuePage({ params }: PageProps<"/scans/[id]/issues/[issueId]">) {
  return (
    <div className="page-wide">
      <ToolNav />
      <Suspense fallback={<p className="mt-8 text-muted">Loading…</p>}>
        <Issue params={params} />
      </Suspense>
    </div>
  );
}

async function Issue({ params }: { params: PageProps<"/scans/[id]/issues/[issueId]">["params"] }) {
  await connection(); // scan data changes every request; never prerender it
  const { id, issueId } = await params;
  const scan = await getScan(id);
  if (!scan || scan.status !== "done") notFound();

  // Same lead gate as the full report: the detail is part of it.
  if (!(await hasAccess(scan))) return <LeadGatePage scanId={scan.id} site={scan.site} brief={scan.brief} nameKnown={await nameKnown()} preview={previewFor(scan)} />;

  // The segment may arrive still encoded ("vague-links%3Aautomated"), so compare both forms.
  let wanted = issueId;
  try {
    wanted = decodeURIComponent(issueId);
  } catch {
    /* keep it as given */
  }
  const all = scan.pages.flatMap((p) => p.issues);
  const issue = groupIssues(all).find((g) => g.id === wanted || g.id === issueId);
  if (!issue) notFound();

  const fixes = await teamFixes(all); // staff only; undefined for visitors

  return (
    <div className="mt-8 space-y-5">
      <p className="text-sm">
        <BackToReport scanId={scan.id} site={scan.site} />
      </p>
      <FixesProvider value={fixes}>
        <IssueDetail issue={issue} scanId={scan.id} helpHref={`/scans/${scan.id}/repair`} />
      </FixesProvider>
    </div>
  );
}
