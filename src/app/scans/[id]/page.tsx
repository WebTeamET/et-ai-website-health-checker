import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getScan } from "@/lib/store";
import { scanForVisitor } from "@/lib/access";
import { LoadingReport } from "@/components/LoadingReport";
import { ScanView } from "@/components/ScanView";
import { ToolNav } from "@/components/ToolNav";

export const metadata = { title: "Scan results" };

export default function ScanPage({ params }: PageProps<"/scans/[id]">) {
  return (
    <div className="page-wide">
      <ToolNav />
      <div className="mt-8" />
      <Suspense fallback={<LoadingReport />}>
        <ScanLoader params={params} />
      </Suspense>
    </div>
  );
}

async function ScanLoader({ params }: { params: PageProps<"/scans/[id]">["params"] }) {
  await connection(); // scan data changes every request; never prerender it
  const { id } = await params;
  const scan = await getScan(id);
  if (!scan) notFound();
  return <ScanView initial={await scanForVisitor(scan)} />;
}
