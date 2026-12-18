import { Suspense } from "react";
import { ScanWorkspace, Workspace } from "@/components/ScanWorkspace";
import { ToolNav } from "@/components/ToolNav";

// Tool-first page: only the form until a scan starts, then the report beside it.
export default function Home() {
  const contact = process.env.NEXT_PUBLIC_REPAIR_URL || process.env.NEXT_PUBLIC_SITE_URL || "https://www.encircletechnologies.com";
  return (
    <div className="page-wide">
      <ToolNav current="scan" />
      {/* The scan id is read from the URL in the browser; until then show the plain form. */}
      <Suspense fallback={<Workspace scanId={null} />}>
        <ScanWorkspace />
      </Suspense>
      <p className="mt-16 text-center text-sm text-muted">
        Made by Encircle Technologies.{" "}
        <a href={contact} target="_top" className="font-medium text-ink underline underline-offset-2">
          Talk to an expert
        </a>
      </p>
    </div>
  );
}
