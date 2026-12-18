import { Suspense } from "react";
import { GuidedWorkspace } from "@/components/GuidedWorkspace";
import { ToolNav } from "@/components/ToolNav";

// Second version of the tool: questions first, then the website. Not in search engines
// while both versions exist, because the home page offers the same tool.
export const metadata = { title: "Guided website check", robots: { index: false } };

export default function GuidedPage() {
  return (
    <div className="page-wide">
      <ToolNav />
      {/* The scan id is read from the URL in the browser. */}
      <Suspense fallback={<p className="mt-20 text-center text-muted">Loading…</p>}>
        <GuidedWorkspace />
      </Suspense>
    </div>
  );
}
