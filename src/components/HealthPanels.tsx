// Overview panels: overall health + first move, speed, tracking, pages read, stuck points.
import { groupIssues, isCritical, type GroupedIssue } from "@/lib/group";
import type { RoadmapItem } from "@/lib/roadmap";
import type { Scan } from "@/lib/types";
import { DOMAIN_LABELS } from "@/lib/rules";
import { overallHealth, scoreBand, verdict } from "@/lib/scoring";
import { ScoreRing } from "./ScoreRing";

export { overallHealth };

export function HealthHero({ scan, firstMove, onOpen }: { scan: Scan; firstMove?: RoadmapItem; onOpen?: () => void }) {
  const s = scan.summary!;
  const health = overallHealth(scan);
  const critical = groupIssues(scan.pages.flatMap((p) => p.issues)).filter(isCritical).length;
  const band = verdict(health, critical);
  return (
    <section aria-labelledby="health-heading" className="card grid gap-6 p-6 @4xl:grid-cols-[auto_1fr_minmax(0,360px)] @4xl:items-center">
      <ScoreRing score={health} size={132} word={band} />
      <div>
        <h2 id="health-heading" className="text-2xl font-medium tracking-[-0.02em]">
          Website health: {band.label.toLowerCase()}
        </h2>
        <p className="mt-1 text-muted">
          {scan.notChecked && <span className="block font-medium text-ink">{scan.notChecked.join(" ")}</span>}
          Average of accessibility, security and critical errors across {s.pagesScanned} page{s.pagesScanned === 1 ? "" : "s"}.
        </p>
        <ul className="mt-4 flex flex-wrap gap-2 text-sm">
          <Stat value={s.totalIssues} label="errors" tone="red" />
          <Stat value={s.warnings ?? 0} label="warnings" tone="amber" />
          <Stat value={s.needsReview} label="manual checks" tone="gold" />
          <Stat value={s.byDomain?.journey ?? 0} label="journey concerns" tone="blue" />
        </ul>
      </div>
      <div className="rounded-2xl bg-ink p-5 text-white">
        <p className="font-mono text-xs tracking-[0.1em] text-gold uppercase">Your first move</p>
        {firstMove ? (
          <>
            <p className="mt-2 text-lg leading-snug font-medium">{firstMove.issue.title}</p>
            <p className="mt-1 text-sm text-white/70">
              {DOMAIN_LABELS[firstMove.issue.domain ?? "accessibility"]} · {firstMove.issue.pages.length} page
              {firstMove.issue.pages.length === 1 ? "" : "s"}
              {firstMove.quickWin ? " · quick win" : ""}
            </p>
            {onOpen && (
              <button type="button" onClick={onOpen} className="mt-3 text-sm font-medium text-gold underline underline-offset-4">
                See the fix order →
              </button>
            )}
          </>
        ) : (
          <p className="mt-2 text-white/80">No urgent fixes found. Check the warnings and manual items next.</p>
        )}
      </div>
    </section>
  );
}

function Stat({ value, label, tone }: { value: number; label: string; tone: "red" | "amber" | "gold" | "blue" }) {
  const cls = {
    red: "bg-[#fdecec] text-[#9a1c1c]",
    amber: "bg-[#fff4e5] text-[#8a4b00]",
    gold: "bg-gold-wash text-gold-text",
    blue: "bg-sky-50 text-sky-900",
  }[tone];
  return (
    <li className={`rounded-full px-3 py-1 ${cls}`}>
      <strong className="font-semibold">{value}</strong> {label}
    </li>
  );
}

// Google's Core Web Vitals thresholds (good / poor).
export const VITALS = [
  { key: "lcp", label: "Largest paint", good: 2500, poor: 4000, fmt: (v: number) => `${(v / 1000).toFixed(1)} s`, hint: "When the main content appears" },
  { key: "fcp", label: "First paint (FCP)", good: 1800, poor: 3000, fmt: (v: number) => `${(v / 1000).toFixed(1)} s`, hint: "When anything first appears" },
  { key: "ttfb", label: "Server response (TTFB)", good: 800, poor: 1800, fmt: (v: number) => `${(v / 1000).toFixed(2)} s`, hint: "How fast the server answers" },
  { key: "cls", label: "Layout shift", good: 0.1, poor: 0.25, fmt: (v: number) => v.toFixed(2), hint: "How much the page jumps" },
] as const;

export const median = (xs: number[]) => {
  const a = [...xs].sort((x, y) => x - y);
  return a.length ? a[Math.floor(a.length / 2)] : undefined;
};

export function SpeedPanel({ scan }: { scan: Scan }) {
  const pages = scan.pages.filter((p) => p.vitals);
  if (!pages.length) return null;
  return (
    <section aria-labelledby="speed-heading" className="card p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="speed-heading" className="text-lg font-medium">
          Speed
        </h2>
        <p className="text-xs text-muted">Median of {pages.length} page{pages.length === 1 ? "" : "s"} · one {pages[0].viewports[0] === "mobile" ? "mobile-size" : "desktop"} load on our fast connection, not real-visitor data. PageSpeed simulates a slow phone, so its numbers are usually slower</p>
      </div>
      <ul className="mt-4 grid gap-3 @xl:grid-cols-2 @4xl:grid-cols-4">
        {VITALS.map((v) => {
          const value = median(pages.map((p) => p.vitals?.[v.key]).filter((x): x is number => typeof x === "number"));
          const rating = value === undefined ? null : value <= v.good ? "Good" : value <= v.poor ? "Needs work" : "Poor";
          const tone = rating === "Good" ? "bg-[#1f7a4d]" : rating === "Needs work" ? "bg-gold" : rating ? "bg-[#c2410c]" : "bg-[#d6d9de]";
          const pct = value === undefined ? 0 : Math.min(100, (value / (v.poor * 1.25)) * 100);
          return (
            <li key={v.key} className="tile p-4">
              <p className="text-sm font-medium">{v.label}</p>
              <p className="text-xs text-muted">{v.hint}</p>
              <p className="mt-3 text-2xl font-medium">{value === undefined ? "—" : v.fmt(value)}</p>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#e7e9ed]" aria-hidden="true">
                <div className={`h-full rounded-full ${tone}`} style={{ width: `${Math.max(pct, 4)}%` }} />
              </div>
              <p className="mt-1.5 text-xs text-muted">{rating ?? "Not measured"}</p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const ALL_TAGS = ["Google Analytics 4", "Google Tag Manager", "Google Ads", "Meta Pixel", "Microsoft Clarity", "Hotjar", "LinkedIn Insight", "TikTok Pixel"];

export function TrackingPanel({ scan }: { scan: Scan }) {
  const pages = scan.pages.filter((p) => p.tracking);
  if (!pages.length) return null;
  const count = (tag: string) => pages.filter((p) => p.tracking!.includes(tag)).length;
  const found = ALL_TAGS.filter((t) => count(t) > 0);
  const noAnalytics = !found.some((t) => /Analytics|Tag Manager|Clarity|Hotjar/.test(t));
  return (
    <section aria-labelledby="tracking-heading" className="card p-6">
      <h2 id="tracking-heading" className="text-lg font-medium">
        Tracking we found
      </h2>
      <p className="text-sm text-muted">Analytics and ad tags on the pages we read. Without them, you can&apos;t measure where visitors drop off.</p>
      <ul className="mt-4 flex flex-wrap gap-2">
        {ALL_TAGS.map((t) => {
          const n = count(t);
          return (
            <li key={t} className={`rounded-full border px-3 py-1.5 text-sm ${n ? "border-[#cfe8d9] bg-[#f0faf4] text-[#1f6b45]" : "border-[#e4e6ea] bg-white text-muted"}`}>
              {n ? "✓" : "–"} {t}
              {n > 0 && n < pages.length && <span className="text-xs"> ({n}/{pages.length} pages)</span>}
            </li>
          );
        })}
      </ul>
      {noAnalytics && (
        <p className="mt-3 rounded-lg bg-[#fff4e5] p-3 text-sm text-[#8a4b00]">
          No analytics found. You can&apos;t see how many visitors arrive or where they leave. Adding GA4 or Clarity is a quick win.
        </p>
      )}
    </section>
  );
}

export function PagesRead({ scan }: { scan: Scan }) {
  return (
    <section aria-labelledby="pages-read-heading" className="card overflow-hidden">
      <h2 id="pages-read-heading" className="px-6 pt-6 text-lg font-medium">
        The pages we read
      </h2>
      <p className="px-6 text-sm text-muted">Each page&apos;s headline and the main action it offers a visitor.</p>
      <ol className="mt-4 divide-y divide-[#eceef1] border-t border-[#eceef1]">
        {scan.pages.map((p, i) => {
          // Prefer the page's own buttons over menu links, then what's visible first.
          const own = p.journey?.ctas.filter((c) => !c.inNav) ?? [];
          const cta = own.find((c) => c.aboveFold) ?? own[0] ?? p.journey?.ctas[0];
          return (
            <li key={p.url} className="grid gap-2 px-6 py-4 @xl:grid-cols-[2rem_1fr_auto] @4xl:grid-cols-[2rem_1fr_minmax(0,240px)_auto] @4xl:items-center">
              <span className="font-mono text-xs text-gold-text">{String(i + 1).padStart(2, "0")}</span>
              <div className="min-w-0">
                <p className="font-medium break-words">{p.journey?.h1 || p.title}</p>
                <p className="text-xs break-all text-muted">{p.url}</p>
              </div>
              <p className="text-sm break-words @xl:col-start-2 @xl:row-start-2 @4xl:col-start-3 @4xl:row-start-1">
                {p.error ? (
                  <span className="text-[#9a1c1c]">Couldn&apos;t scan</span>
                ) : cta ? (
                  <>
                    <span className="text-muted">Main action: </span>“{cta.text}”{!cta.aboveFold && <span className="text-xs text-[#8a4b00]"> (below the fold)</span>}
                  </>
                ) : (
                  <span className="text-[#8a4b00]">No clear next step</span>
                )}
              </p>
              {!p.error && (
                <span className="flex gap-1.5 self-start text-xs @xl:col-start-3 @xl:row-start-1 @4xl:col-start-4 @4xl:self-center">
                  <Score label="A11y" v={p.scores?.accessibility ?? p.score} />
                  <Score label="Sec" v={p.scores?.security} />
                  <Score label="Err" v={p.scores?.errors} />
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function Score({ label, v }: { label: string; v?: number }) {
  if (v === undefined) return null;
  const tone = scoreBand(v).tone;
  const cls = tone === "good" ? "bg-[#f0faf4] text-[#1f6b45]" : tone === "fair" ? "bg-gold-wash text-gold-text" : "bg-[#fdecec] text-[#9a1c1c]";
  return (
    <span className={`rounded-md px-1.5 py-0.5 ${cls}`}>
      {label} <strong>{v}</strong>
    </span>
  );
}

const STAGE_ORDER: Record<string, number> = { entry: 0, explore: 1, convert: 2, other: 1 };

/** Journey concerns in the order a visitor meets them (entry → explore → convert). */
export function StuckPoints({ scan, issues, onOpen }: { scan: Scan; issues: GroupedIssue[]; onOpen?: () => void }) {
  const stageOf = (url: string) => scan.journey?.nodes.find((n) => n.url === url)?.stage ?? "other";
  const list = issues
    .filter((i) => i.source === "observed")
    .sort((a, b) => STAGE_ORDER[stageOf(a.pages[0]?.url)] - STAGE_ORDER[stageOf(b.pages[0]?.url)]);
  return (
    <section aria-labelledby="stuck-heading" className="card p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="stuck-heading" className="text-lg font-medium">
          Where visitors could get stuck
        </h2>
        {onOpen && (
          <button type="button" onClick={onOpen} className="text-sm font-medium text-gold-text underline">
            See the journey map
          </button>
        )}
      </div>
      <p className="text-sm text-muted">In the order a visitor meets them. Observed on the page, not measured drop-off.</p>
      {list.length === 0 ? (
        <p className="mt-4 rounded-lg bg-[#f0faf4] p-3 text-sm text-[#1f6b45]">✓ No journey concerns on the pages we read.</p>
      ) : (
        <ol className="mt-4 space-y-2">
          {list.slice(0, 5).map((i, n) => (
            <li key={i.id} className="flex items-start gap-3 rounded-xl border border-[#e4e6ea] p-3">
              <span className="grid size-7 flex-none place-items-center rounded-full bg-sky-50 font-mono text-xs text-sky-900">{n + 1}</span>
              <div className="min-w-0">
                <p className="font-medium">{i.title}</p>
                <p className="break-words text-xs text-muted">
                  {stageOf(i.pages[0]?.url) === "other" ? "Page" : stageOf(i.pages[0]?.url).replace(/^./, (c) => c.toUpperCase())} ·{" "}
                  {i.pages.length} page{i.pages.length === 1 ? "" : "s"}
                </p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
