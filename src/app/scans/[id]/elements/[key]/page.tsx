import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getScan } from "@/lib/store";
import { hasAccess, nameKnown, previewFor } from "@/lib/access";
import { buildElementReport } from "@/lib/element-report";
import { ToolNav } from "@/components/ToolNav";
import { BackToReport } from "@/components/BackToReport";
import { LeadGatePage } from "@/components/LeadGate";
import { ElementDetail } from "@/components/ElementReport";

export const metadata = { title: "Accessibility details", robots: { index: false } };

// One Accessibility (Element report) item on its own page: opened by "View more".
export default function ElementPage({ params }: PageProps<"/scans/[id]/elements/[key]">) {
  return (
    <div className="page-wide">
      <ToolNav />
      <Suspense fallback={<p className="mt-8 text-muted">Loading…</p>}>
        <Element params={params} />
      </Suspense>
    </div>
  );
}

async function Element({ params }: { params: PageProps<"/scans/[id]/elements/[key]">["params"] }) {
  await connection(); // scan data changes every request; never prerender it
  const { id, key } = await params;
  const scan = await getScan(id);
  if (!scan || scan.status !== "done") notFound();

  // Same lead gate as the full report: the detail is part of it.
  if (!(await hasAccess(scan))) return <LeadGatePage scanId={scan.id} site={scan.site} brief={scan.brief} nameKnown={await nameKnown()} preview={previewFor(scan)} />;

  let wanted = key;
  try {
    wanted = decodeURIComponent(key);
  } catch {
    /* keep it as given */
  }
  // All pages together, as the report's default "All pages" view.
  const row = buildElementReport(scan.pages.filter((p) => !p.error)).rows.find((r) => r.key === wanted);
  if (!row) notFound();

  return (
    <div className="mt-8 space-y-5">
      <p className="text-sm">
        <BackToReport scanId={scan.id} site={scan.site} />
      </p>
      <ElementDetail row={row} scanId={scan.id} helpHref={`/scans/${scan.id}/repair`} />
    </div>
  );
}
