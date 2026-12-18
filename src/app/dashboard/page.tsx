import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { listScans } from "@/lib/store";
import { detailsPending } from "@/lib/access";
import { currentOwner } from "@/lib/owner";
import type { ScanListItem } from "@/lib/types";
import { ToolNav } from "@/components/ToolNav";

export const metadata = { title: "Dashboard" };

export default function DashboardPage() {
  return (
    <div className="page-wide">
      <ToolNav current="scans" />
      <div className="mt-10 flex flex-wrap items-end justify-between gap-4">
        <h1 className="h-display text-[clamp(2rem,1.4rem+2vw,2.8rem)]">My scans</h1>
        <Link href="/" className="btn-gold">
          New scan
        </Link>
      </div>
      <Suspense fallback={<p className="mt-8 text-muted">Loading scans…</p>}>
        <ScanHistory />
      </Suspense>
    </div>
  );
}

const STATUS_LABEL: Record<ScanListItem["status"], string> = {
  queued: "Queued",
  running: "Scanning…",
  done: "Complete",
  failed: "Failed",
};

async function ScanHistory() {
  await connection();
  // Only this browser's own scans (see src/lib/owner.ts). Competitor scans are
  // benchmarks; they show on the scan they belong to, not here.
  const owner = await currentOwner();
  const mine = owner ? (await listScans({ owner })).filter((s) => s.role !== "competitor") : [];
  // No scores here either until they've given their details (see src/lib/access.ts).
  const pending = await detailsPending(owner);
  const scans = mine.map((s) => (pending(s) ? { ...s, summary: undefined } : s));

  if (!scans.length) {
    return (
      <div className="card mt-8 p-10 text-center">
        <h2 className="text-lg font-semibold">No scans yet</h2>
        <p className="mt-1 text-muted">
          Scans you run in this browser appear here. Scans shared with you by link stay open from that link.
        </p>
      </div>
    );
  }

  // Group by site, newest first, so each site shows its progress over time.
  const bySite = new Map<string, ScanListItem[]>();
  for (const s of scans) bySite.set(s.site, [...(bySite.get(s.site) ?? []), s]);

  return (
    <div className="mt-8 space-y-6">
      {mine.some(pending) && <p className="rounded-xl bg-gold-wash p-4">Some scores are hidden. Open the scan and confirm your details to see them.</p>}
      {[...bySite.entries()].map(([site, list]) => {
        const done = list.filter((s) => s.status === "done" && s.summary);
        const latest = done[0]?.summary;
        const previous = done[1]?.summary;
        const delta = latest && previous ? latest.score - previous.score : null;

        return (
          <section key={site} aria-labelledby={`site-${site}`} className="card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line p-5">
              <h2 id={`site-${site}`} className="text-lg font-semibold">
                {site}
              </h2>
              {latest && (
                <p className="text-sm">
                  Latest score <strong className="text-xl">{latest.score}</strong>
                  {delta !== null && delta !== 0 && (
                    <span className={`ml-2 font-semibold ${delta > 0 ? "text-green-800" : "text-red-700"}`}>
                      {delta > 0 ? "▲ +" : "▼ "}
                      {delta} since last scan
                    </span>
                  )}
                </p>
              )}
            </div>
            <div className="relative overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-white/60 text-muted">
                  <tr>
                    <th scope="col" className="px-5 py-2 font-medium">Date</th>
                    <th scope="col" className="px-5 py-2 font-medium">Page</th>
                    <th scope="col" className="px-5 py-2 font-medium">Status</th>
                    <th scope="col" className="px-5 py-2 font-medium">Score</th>
                    <th scope="col" className="px-5 py-2 font-medium">Blockers</th>
                    <th scope="col" className="px-5 py-2 font-medium">Issues</th>
                    <th scope="col" className="px-5 py-2 font-medium"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((s) => (
                    <tr key={s.id} className="border-t border-line">
                      <td className="px-5 py-3 whitespace-nowrap">{new Date(s.createdAt).toLocaleString()}</td>
                      <td className="max-w-xs break-words px-5 py-3">
                        {s.url}
                        {s.mode === "site" && <span className="ml-1 text-xs text-muted">(+ linked pages)</span>}
                      </td>
                      <td className="px-5 py-3">
                        {STATUS_LABEL[s.status]}
                        {s.trigger === "schedule" && <span className="ml-1 text-xs text-muted">(automatic re-scan)</span>}
                      </td>
                      <td className="px-5 py-3 font-semibold">{s.summary?.score ?? "—"}</td>
                      <td className="px-5 py-3">{s.summary?.byRelease.blocker ?? "—"}</td>
                      <td className="px-5 py-3">{s.summary?.totalIssues ?? "—"}</td>
                      <td className="px-5 py-3 whitespace-nowrap">
                        <Link href={pending(s) ? `/?scan=${s.id}` : `/scans/${s.id}`} className="font-medium text-gold-text underline">
                          View<span className="sr-only"> scan from {new Date(s.createdAt).toLocaleString()}</span>
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
    </div>
  );
}
