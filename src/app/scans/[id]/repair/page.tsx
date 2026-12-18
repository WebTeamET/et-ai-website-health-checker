import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getScan } from "@/lib/store";
import { repairSummary } from "@/lib/repair";
import { timeLabel } from "@/lib/roadmap";
import { overallHealth } from "@/components/HealthPanels";
import { RepairForm } from "@/components/RepairForm";
import { ToolNav } from "@/components/ToolNav";

export const metadata = { title: "Get a repair plan", robots: { index: false } };

export default function RepairPage({ params }: PageProps<"/scans/[id]/repair">) {
  return (
    <div className="page-wide">
      <ToolNav />
      <Suspense fallback={<p className="mt-8 text-muted">Loading…</p>}>
        <Repair params={params} />
      </Suspense>
    </div>
  );
}

async function Repair({ params }: { params: PageProps<"/scans/[id]/repair">["params"] }) {
  await connection();
  const { id } = await params;
  const scan = await getScan(id);
  if (!scan || scan.status !== "done" || !scan.summary) notFound();
  const { top, total, hours } = repairSummary(scan);

  return (
    <div className="mt-8 space-y-6">
      <header>
        <p className="mono-label">Repair plan</p>
        <h1 className="text-[clamp(1.6rem,1.2rem+1.4vw,2.25rem)] font-medium tracking-[-0.03em] break-words">
          Get a repair plan for {scan.site}
        </h1>
        <p className="text-muted">
          Your scan results are attached, so you don&apos;t need to explain the issues.{" "}
          <Link href={`/scans/${scan.id}`} className="text-gold-text underline underline-offset-4">
            Back to the report
          </Link>
        </p>
      </header>
      <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr] lg:items-start">
        <section aria-labelledby="attached-heading" className="card p-6">
          <h2 id="attached-heading" className="text-lg font-medium">
            What we&apos;ll look at
          </h2>
          <p className="mt-2">
            Website health: <strong>{overallHealth(scan)}/100</strong>
          </p>
          {top.length ? (
            <>
              <h3 className="mt-4 text-sm font-medium text-muted">Top things to fix</h3>
              <ol className="mt-1 list-decimal space-y-1 pl-5">
                {top.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ol>
              <p className="mt-4 text-sm text-muted">
                Rough effort for all {total} item{total === 1 ? "" : "s"}: {timeLabel(hours)}. This is an automatic estimate, not a quote.
              </p>
            </>
          ) : (
            <p className="mt-2 text-muted">No confirmed issues were found. We can still help with the manual checks.</p>
          )}
        </section>
        <RepairForm
          scanId={scan.id}
          contactUrl={process.env.NEXT_PUBLIC_REPAIR_URL || process.env.NEXT_PUBLIC_SITE_URL || "https://www.encircletechnologies.com"}
        />
      </div>
    </div>
  );
}
