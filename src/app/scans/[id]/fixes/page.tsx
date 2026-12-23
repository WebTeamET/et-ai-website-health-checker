import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getChecklist, getScan } from "@/lib/store";
import { hasAccess, nameKnown, previewFor } from "@/lib/access";
import { teamFixes } from "@/lib/fixes";
import { checklistItems } from "@/lib/checklist";
import { ToolNav } from "@/components/ToolNav";
import { LeadGatePage } from "@/components/LeadGate";
import { TeamNote } from "@/components/Team";
import { FixChecklist } from "@/components/FixChecklist";

export const metadata = { title: "Fix checklist", robots: { index: false } };

export default function FixesPage({ params }: PageProps<"/scans/[id]/fixes">) {
  return (
    <div className="page-wide">
      <ToolNav />
      <Suspense fallback={<p className="mt-8 text-muted">Loading checklist…</p>}>
        <Fixes params={params} />
      </Suspense>
    </div>
  );
}

async function Fixes({ params }: { params: PageProps<"/scans/[id]/fixes">["params"] }) {
  await connection();
  const { id } = await params;
  const scan = await getScan(id);
  if (!scan || scan.status !== "done") notFound();

  if (!(await hasAccess(scan))) return <LeadGatePage scanId={scan.id} site={scan.site} brief={scan.brief} nameKnown={await nameKnown()} preview={previewFor(scan)} />;

  const fixes = await teamFixes(scan.pages.flatMap((p) => p.issues));
  const items = checklistItems(scan).map((i) => ({ ...i, action: fixes?.[i.ruleId]?.action }));

  return (
    <div className="mt-8 space-y-6">
      <header>
        <p className="mono-label">Fix checklist</p>
        <h1 className="text-[clamp(1.6rem,1.2rem+1.4vw,2.25rem)] font-medium tracking-[-0.03em]">{scan.site}</h1>
        <p className="text-muted">
          From the scan on {new Date(scan.finishedAt ?? scan.createdAt).toLocaleDateString()} ·{" "}
          <Link href={`/scans/${scan.id}`} className="text-gold-text underline underline-offset-4">
            Open the full report
          </Link>
        </p>
      </header>
      {fixes && <TeamNote />}
      {items.length ? (
        <FixChecklist scanId={scan.id} items={items} initial={await getChecklist(scan.id)} />
      ) : (
        <p className="card p-8 text-center text-muted">Nothing to fix from this scan. Nice work.</p>
      )}
    </div>
  );
}
