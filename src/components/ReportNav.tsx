"use client";

// "On this page" list under the scan form: jumps to the main report's numbered
// sections (MainReport) and highlights the one on screen.
import { useEffect, useState } from "react";
import type { PublicScan } from "@/lib/types";
import { overallHealth } from "./HealthPanels";
import { REPORT_ANCHORS } from "./MainReport";

export function ReportNav({ scan }: { scan: PublicScan }) {
  const [active, setActive] = useState<string>(REPORT_ANCHORS[0].id);
  // Only the sections on the page ("Get help" is left out when there's nothing to fix).
  const [present, setPresent] = useState<string[]>(REPORT_ANCHORS.map((a) => a.id));
  useEffect(() => {
    const els = REPORT_ANCHORS.map((a) => document.getElementById(a.id)).filter((e): e is HTMLElement => !!e);
    // After the report has drawn (so a late "Get help" band is counted).
    const t = setTimeout(() => setPresent(REPORT_ANCHORS.map((a) => a.id).filter((id) => document.getElementById(id))), 0);
    const io = new IntersectionObserver(
      (entries) => {
        const hit = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (hit) setActive(hit.target.id);
      },
      { rootMargin: "-15% 0px -70% 0px" },
    );
    els.forEach((e) => io.observe(e));
    return () => {
      clearTimeout(t);
      io.disconnect();
    };
  }, [scan.id]);
  const anchors = REPORT_ANCHORS.filter((a) => present.includes(a.id));

  return (
    <nav aria-label="On this page" className="ec-rise mt-4 hidden rounded-[20px] border border-[#ebe6da] bg-white p-5 [animation-delay:.2s] lg:sticky lg:top-6 lg:block">
      <p className="ec-eyebrow">On this page</p>
      <ol className="mt-3 space-y-0.5">
        {anchors.map((a, i) => {
          const on = active === a.id;
          return (
            <li key={a.id}>
              <a
                href={`#${a.id}`}
                aria-current={on ? "location" : undefined}
                className={`flex items-center gap-3 rounded-xl px-2.5 py-2 text-[15px] transition-colors ${
                  on ? "bg-[#faf7f0] font-semibold text-ink shadow-[inset_3px_0_0_var(--color-gold)]" : "text-[#3b3f45] hover:bg-[#faf7f0] hover:text-ink"
                }`}
              >
                <span aria-hidden="true" className={`w-5 font-mono text-xs font-semibold ${on ? "text-gold-text" : "text-[#a99f84]"}`}>
                  {String(i + 1).padStart(2, "0")}
                </span>
                <span className="flex-1">{a.label}</span>
                {a.id === "r-result" && <span className="font-mono text-xs text-gold-text">{overallHealth(scan)}</span>}
              </a>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
