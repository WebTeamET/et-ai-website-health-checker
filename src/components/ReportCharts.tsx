"use client";

// Two small graphs beside the score: how urgent the problems are, and the score over time
// (or, on a first scan, where the problems are). Every bar carries its name and number as text.
import { useState } from "react";
import { DOMAIN_LABELS } from "@/lib/rules";
import type { Domain, ReleaseGroup } from "@/lib/types";

const URGENCY: { id: ReleaseGroup; label: string; color: [light: string, full: string] }[] = [
  { id: "blocker", label: "Fix now", color: ["#f6a57f", "#c2410c"] },
  { id: "fix-soon", label: "Fix soon", color: ["#fbdc8a", "#eda800"] },
  { id: "can-wait", label: "Can wait", color: ["#cfd4db", "#7a828e"] },
];
const AREAS: Domain[] = ["accessibility", "security", "errors", "seo", "journey"];
const MAX_POINTS = 10;

export interface ScorePoint {
  id: string;
  createdAt: string;
  health: number;
}

export function ReportCharts({ urgency, areas, history }: { urgency: Record<ReleaseGroup, number>; areas: Partial<Record<Domain, number>>; history: ScorePoint[] }) {
  return (
    <div className="grid min-w-0 gap-3 @xl:grid-cols-2">
      <Bars title="How urgent are they?" rows={URGENCY.map((u) => ({ label: u.label, value: urgency[u.id], color: u.color }))} />
      {history.length > 1 ? (
        <ScoreLine points={history.slice(-MAX_POINTS)} />
      ) : (
        <Bars title="Where are they?" rows={AREAS.map((d) => ({ label: DOMAIN_LABELS[d], value: areas[d] ?? 0, color: ["#8d95a1", "#141414"] as [string, string] })).filter((r) => r.value > 0)} />
      )}
    </div>
  );
}

const tile = "min-w-0 rounded-xl border border-[#e4e6ea] bg-[#fafafb] p-4";

function Bars({ title, rows }: { title: string; rows: { label: string; value: number; color: [light: string, full: string] }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <section className={tile}>
      <h3 className="text-sm font-medium">{title}</h3>
      {rows.length === 0 && <p className="mt-2 text-sm text-muted">No problems found.</p>}
      <dl className="mt-3 space-y-2.5 text-sm">
        {rows.map((r) => (
          <div key={r.label} className="grid grid-cols-[7.5rem_1fr] items-center gap-3">
            <dt className="text-muted">{r.label}</dt>
            <dd className="flex items-center gap-2 font-medium tabular-nums">
              {r.value > 0 && <span aria-hidden="true" className="h-3 rounded-r-[4px]" style={{ width: `${(r.value / max) * 82}%`, background: `linear-gradient(to right, ${r.color[0]}, ${r.color[1]})` }} />}
              {r.value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

function ScoreLine({ points }: { points: ScorePoint[] }) {
  const [active, setActive] = useState<number | null>(null);
  // Not from zero: a line shows change, and the two labels on the left say where it starts.
  const low = Math.max(0, Math.floor((Math.min(...points.map((p) => p.health)) - 5) / 10) * 10);
  const x = (i: number) => (i / (points.length - 1)) * 100;
  const y = (v: number) => 100 - ((v - low) / (100 - low || 1)) * 100;
  const last = points.length - 1;
  const shown = active ?? last;
  return (
    <section className={tile}>
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-medium">Score over time</h3>
        <p className="text-sm text-muted tabular-nums" aria-hidden="true">
          {day(points[shown].createdAt)}: <strong className="font-medium text-ink">{points[shown].health}</strong>
        </p>
      </div>
      <div aria-hidden="true" className="mt-3 grid grid-cols-[1.75rem_1fr] gap-2">
        <div className="flex flex-col justify-between text-right text-xs leading-none text-muted tabular-nums">
          <span>100</span>
          <span>{low}</span>
        </div>
        <div
          className="relative h-20 border-y border-[#e4e6ea]"
          onPointerMove={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            setActive(Math.min(last, Math.max(0, Math.round(((e.clientX - box.left) / box.width) * last))));
          }}
          onPointerLeave={() => setActive(null)}
        >
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
            {active !== null && <line x1={x(active)} x2={x(active)} y1="0" y2="100" stroke="#b8bec8" strokeWidth="1" vectorEffect="non-scaling-stroke" />}
            <polyline points={points.map((p, i) => `${x(i)},${y(p.health)}`).join(" ")} fill="none" stroke="#141414" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </svg>
          <span className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink ring-2 ring-[#fafafb]" style={{ left: `${x(shown)}%`, top: `${y(points[shown].health)}%` }} />
        </div>
        <div className="col-start-2 flex justify-between text-xs text-muted">
          <span>{day(points[0].createdAt)}</span>
          <span>{day(points[last].createdAt)}</span>
        </div>
      </div>
      <ul className="sr-only">
        {points.map((p) => (
          <li key={p.id}>
            {day(p.createdAt)}: {p.health} out of 100
          </li>
        ))}
      </ul>
    </section>
  );
}
