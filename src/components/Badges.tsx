import type { Impact, IssueSource, ReleaseGroup } from "@/lib/types";
import { RELEASE_LABELS } from "@/lib/rules";

// Text + colour, never colour alone, so severity is clear without colour vision.
export const IMPACT_STYLE: Record<Impact, string> = {
  critical: "bg-red-50 text-red-800 ring-red-200",
  serious: "bg-orange-50 text-orange-800 ring-orange-200",
  moderate: "bg-amber-50 text-amber-900 ring-amber-200",
  minor: "bg-slate-100 text-slate-700 ring-slate-200",
};

const IMPACT_ICON: Record<Impact, string> = {
  critical: "▲▲",
  serious: "▲",
  moderate: "●",
  minor: "○",
};

export function ImpactBadge({ impact }: { impact: Impact }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ring-1 ring-inset ${IMPACT_STYLE[impact]}`}
    >
      <span aria-hidden="true">{IMPACT_ICON[impact]}</span>
      {impact}
    </span>
  );
}

const SOURCE: Record<IssueSource, { label: string; style: string }> = {
  automated: { label: "Error · confirmed", style: "bg-[#fdecec] text-[#9a1c1c] ring-[#f3b9b9]" },
  warning: { label: "Warning · best practice", style: "bg-[#fff4e5] text-[#8a4b00] ring-[#f5cf9a]" },
  "needs-review": { label: "Needs manual check", style: "bg-gold-wash text-gold-text ring-gold/60" },
  observed: { label: "Observed usability concern", style: "bg-sky-50 text-sky-900 ring-sky-200" },
  ai: { label: "AI suggestion", style: "bg-fuchsia-50 text-fuchsia-800 ring-fuchsia-200" },
};

export function SourceBadge({ source }: { source: IssueSource }) {
  const s = SOURCE[source];
  return (
    <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${s.style}`}>
      {s.label}
    </span>
  );
}

const RELEASE_STYLE: Record<ReleaseGroup, string> = {
  blocker: "bg-[#9a1c1c] text-white",
  "fix-soon": "bg-ink text-white",
  "can-wait": "border border-ink/15 bg-white/80 text-muted",
};

export function ReleaseBadge({ group }: { group: ReleaseGroup }) {
  return (
    <span className={`inline-flex rounded-full px-2.5 py-0.5 font-mono text-xs tracking-[0.06em] uppercase ${RELEASE_STYLE[group]}`}>
      {RELEASE_LABELS[group]}
    </span>
  );
}
