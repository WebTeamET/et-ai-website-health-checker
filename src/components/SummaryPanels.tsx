// Presentational panels shared by the results dashboard and the printable report.
import type { Domain, Issue, ReleaseGroup, Scan } from "@/lib/types";
import Link from "next/link";
import { scorePage, scoreBand } from "@/lib/scoring";
import { CATEGORY_LABELS, DOMAIN_CATEGORIES, DOMAIN_LABELS, MANUAL_CHECKLIST } from "@/lib/rules";
import { ScoreRing } from "./ScoreRing";

const SCORED: Domain[] = ["accessibility", "security", "errors", "seo"];

const DOMAIN_HINT: Record<Domain, string> = {
  accessibility: "WCAG 2.2 AA, desktop & mobile",
  security: "HTTPS, headers, cookies, libraries",
  errors: "Crashes, broken files & links, speed",
  seo: "Titles, descriptions, indexing",
  journey: "Observed concerns, not scored",
};

/** Four headline tiles. Clicking one opens that tab (when onOpen is given). */
export function ScoreStrip({ scan, onOpen }: { scan: Scan; onOpen?: (d: Domain) => void }) {
  const s = scan.summary!;
  const scores = s.scores ?? { accessibility: s.score, security: 0, errors: 0 };
  // Scans from before the SEO checks existed have no SEO score: leave that tile out.
  const tiles: Domain[] = [...SCORED.filter((d) => scores[d] !== undefined), "journey"];

  return (
    <ul className={`grid gap-3 @xl:grid-cols-2 ${tiles.length > 4 ? "@4xl:grid-cols-5" : "@5xl:grid-cols-4"}`}>
      {tiles.map((d) => {
        const body = (
          <>
            <div className="flex w-full items-center justify-between gap-2">
              <p className="min-w-0 font-medium text-ink @4xl:text-sm @5xl:text-base">{DOMAIN_LABELS[d]}</p>
              {d === "journey" ? (
                <span className="grid size-14 flex-none place-items-center rounded-full border-[6px] border-[#dbeafe] text-xl font-medium text-ink">
                  {s.byDomain?.journey ?? 0}
                </span>
              ) : (
                <ScoreRing score={scores[d]} size={56} compact />
              )}
            </div>
            <p className="mt-3 text-xs text-muted">{DOMAIN_HINT[d]}</p>
            {/* mt-auto pins the result line to the bottom, so it lines up across tiles. */}
            <div className="mt-auto w-full pt-3">
              <p className="border-t border-[#eceef1] pt-3 text-xs text-ink/75 @4xl:min-h-[50px]">
                {d === "journey"
                  ? `${s.byDomain?.journey ?? 0} concern${(s.byDomain?.journey ?? 0) === 1 ? "" : "s"}`
                  : `${s.byDomain?.[d] ?? 0} error${(s.byDomain?.[d] ?? 0) === 1 ? "" : "s"}${d === "accessibility" && s.warnings ? ` · ${s.warnings} warning${s.warnings === 1 ? "" : "s"}` : ""} · ${scoreBand(scores[d]).label}`}
              </p>
            </div>
          </>
        );
        return (
          <li key={d}>
            {onOpen ? (
              <button
                type="button"
                onClick={() => onOpen(d)}
                className="card flex h-full w-full flex-col items-start p-5 text-left @4xl:p-4 @5xl:p-5 transition-shadow hover:shadow-md"
              >
                {body}
                <span className="sr-only">: open {DOMAIN_LABELS[d]} tab</span>
              </button>
            ) : (
              <div className="card flex h-full flex-col items-start p-5 @4xl:p-4 @5xl:p-5">{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Score if every issue in the given release groups were fixed (Foresight-style "achievable score"). */
function scoreIfFixed(scan: Scan, groups: ReleaseGroup[]): number {
  const pages = scan.pages.filter((p) => !p.error);
  if (!pages.length) return 0;
  const total = pages.reduce((sum, p) => sum + scorePage(p.issues.filter((i) => !groups.includes(i.releaseGroup))), 0);
  return Math.round(total / pages.length);
}

export function ReleasePanel({ scan }: { scan: Scan }) {
  const s = scan.summary!;
  const release = [
    { label: "Launch blockers", hint: "Fix before going live", value: s.byRelease.blocker, style: s.byRelease.blocker ? "bg-[#9a1c1c] text-white" : "border border-[#cfe8d9] bg-[#f0faf4]", sub: s.byRelease.blocker ? "text-white/80" : "text-[#1f6b45]" },
    { label: "Fix soon", hint: "Plan for this sprint", value: s.byRelease["fix-soon"], style: "bg-ink text-white", sub: "text-white/75" },
    { label: "Can wait", hint: "Improvements for later", value: s.byRelease["can-wait"], style: "tile", sub: "text-muted" },
  ];
  const afterBlockers = scoreIfFixed(scan, ["blocker"]);
  const afterSoon = scoreIfFixed(scan, ["blocker", "fix-soon"]);

  return (
    <section aria-labelledby="release-heading" className="card p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="release-heading" className="text-lg font-medium">
            Release readiness
          </h2>
          <p className="text-sm text-muted">Confirmed issues across accessibility, security and errors, by what to fix first.</p>
        </div>
        {s.byRelease.blocker + s.byRelease["fix-soon"] > 0 && (
          <p className="rounded-full border border-gold/50 bg-gold-wash px-3 py-1 text-sm">
            <span className="spark mr-1.5 align-[-1px]" aria-hidden="true" />
            Achievable accessibility score: <strong>{s.score} → {s.byRelease.blocker ? afterBlockers : afterSoon}</strong>
            {s.byRelease.blocker > 0 && ` after blockers, ${afterSoon} after fix-soon`}
          </p>
        )}
      </div>
      <ul className="mt-4 grid gap-3 @xl:grid-cols-3">
        {release.map((r) => (
          <li key={r.label} className={`rounded-xl p-5 ${r.style}`}>
            <span className="block text-4xl font-medium tracking-[-0.04em]">{r.value}</span>
            <span className="mt-1 block font-medium">{r.label}</span>
            <span className={`text-sm ${r.sub}`}>{r.hint}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function HonestyNote({ scan }: { scan: Scan }) {
  const s = scan.summary!;
  return (
    <div className="flex gap-3 rounded-xl border border-[#e4e6ea] bg-white p-4 text-sm" role="note">
      <span aria-hidden="true" className="mt-0.5 grid size-6 flex-none place-items-center rounded-full border border-gold-deep font-mono text-xs text-gold-text">
        i
      </span>
      <p>
        <strong className="font-medium">About these results.</strong>{" "}
        {(s.warnings ?? 0) > 0 && `${s.warnings} accessibility warning${s.warnings === 1 ? "" : "s"} (not scored). `}
        {s.needsReview > 0 && `${s.needsReview} item${s.needsReview === 1 ? " needs" : "s need"} a manual check. `}
        <span className="text-muted">
          Automated tools catch only part of WCAG 2.2 AA, so this can&apos;t confirm the site is fully compliant. Security
          checks are passive (headers, cookies, libraries), not a penetration test. Journey findings are observed usability
          concerns, not measured lost sales.
        </span>
      </p>
    </div>
  );
}

/** Per-area category chips for one domain. */
/** Per-area boxes for one domain: errors in red, warnings in amber, journey concerns in blue. */
export function CategoryBreakdown({ issues, domain }: { issues: Issue[]; domain: Domain }) {
  const errors = new Map<string, number>();
  const warnings = new Map<string, number>();
  const seen = new Set<string>();
  for (const i of issues) {
    if ((i.domain ?? "accessibility") !== domain) continue;
    const isError = domain === "journey" ? i.source === "observed" : i.source === "automated";
    const isWarning = domain !== "journey" && i.source === "warning";
    if (!isError && !isWarning) continue;
    const key = `${i.ruleId}:${i.source}`;
    if (seen.has(key)) continue; // count each rule once per site
    seen.add(key);
    const map = isError ? errors : warnings;
    map.set(i.category, (map.get(i.category) ?? 0) + 1);
  }
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

  return (
    <ul
      // Columns follow the number of boxes, so a row isn't left with an empty gap.
      className={`grid grid-cols-2 gap-2 ${{ 4: "@4xl:grid-cols-4", 5: "@xl:grid-cols-3 @4xl:grid-cols-5", 6: "@xl:grid-cols-3 @4xl:grid-cols-6" }[DOMAIN_CATEGORIES[domain].length] ?? "@xl:grid-cols-3 @4xl:grid-cols-4"}`}
      aria-label={`${DOMAIN_LABELS[domain]} areas checked`}
    >
      {DOMAIN_CATEGORIES[domain].map((cat) => {
        const e = errors.get(cat) ?? 0;
        const w = warnings.get(cat) ?? 0;
        // Box colour follows the worst result: error (red) > concern (blue) > warning (amber) > pass (green).
        const box =
          e && domain === "journey"
            ? "border border-sky-200 bg-sky-50"
            : e
              ? "border border-[#f3b9b9] bg-[#fdf3f3]"
              : w
                ? "border border-[#f5cf9a] bg-[#fffaf2]"
                : "tile";
        return (
          <li key={cat} className={`rounded-xl p-3 text-sm ${box}`}>
            <span className="block font-medium">{CATEGORY_LABELS[cat]}</span>
            {e === 0 && w === 0 ? (
              <span className="text-[#1f6b45]">✓ {domain === "journey" ? "No concerns" : "No errors"}</span>
            ) : (
              <span className="flex flex-wrap gap-x-2">
                {e > 0 && (
                  <span className={`font-medium ${domain === "journey" ? "text-sky-900" : "text-[#9a1c1c]"}`}>
                    {domain === "journey" ? "" : "✕ "}
                    {plural(e, domain === "journey" ? "concern" : "error")}
                  </span>
                )}
                {w > 0 && <span className="text-[#8a4b00]">⚠ {plural(w, "warning")}</span>}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function ManualChecklist() {
  return (
    <section aria-labelledby="manual-heading" className="card p-6">
      <h2 id="manual-heading" className="text-lg font-medium">
        Manual review checklist
      </h2>
      <p className="text-sm text-muted">Automated tools can&apos;t check these. A person needs to test them.</p>
      <ul className="mt-4 grid gap-3 @2xl:grid-cols-2">
        {MANUAL_CHECKLIST.map((item) => (
          <li key={item.title} className="tile p-4">
            <p className="font-medium">
              {item.title} <span className="text-xs font-normal text-muted">WCAG {item.wcag}</span>
            </p>
            <p className="mt-1 text-sm text-muted">{item.detail}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function PagesTable({ scan }: { scan: Scan }) {
  return (
    <section aria-labelledby="pages-heading" className="card overflow-hidden">
      <h2 id="pages-heading" className="px-6 pt-6 pb-3 text-lg font-medium">
        Pages scanned
      </h2>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="font-mono text-xs tracking-[0.08em] text-muted uppercase">
            <tr>
              <th scope="col" className="px-6 py-2 font-normal">Page</th>
              <th scope="col" className="px-4 py-2 font-normal">Accessibility</th>
              <th scope="col" className="px-4 py-2 font-normal">Security</th>
              <th scope="col" className="px-4 py-2 font-normal">Errors</th>
              <th scope="col" className="px-4 py-2 font-normal">Load</th>
            </tr>
          </thead>
          <tbody>
            {scan.pages.map((p) => (
              <tr key={p.url} className="border-t border-[#eceef1]">
                <td className="max-w-sm px-6 py-3">
                  <span className="block break-words font-medium">{p.title}</span>
                  <span className="block break-all text-xs text-muted">{p.url}</span>
                </td>
                {p.error ? (
                  <td colSpan={4} className="px-4 py-3 text-[#9a1c1c]">
                    Couldn&apos;t scan: {p.error}
                  </td>
                ) : (
                  <>
                    <td className="px-4 py-3 font-medium">{p.scores?.accessibility ?? p.score}</td>
                    <td className="px-4 py-3 font-medium">{p.scores?.security ?? "—"}</td>
                    <td className="px-4 py-3 font-medium">{p.scores?.errors ?? "—"}</td>
                    <td className="px-4 py-3 text-muted">{p.loadMs ? `${(p.loadMs / 1000).toFixed(1)}s` : "—"}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function RepairCta({ scanId }: { scanId: string }) {
  return (
    <section className="no-print flex flex-col items-start justify-between gap-4 rounded-[18px] bg-ink p-7 text-white @xl:flex-row @xl:items-center">
      <div>
        <h2 className="text-2xl font-medium tracking-[-0.02em]">Want Encircle to fix these?</h2>
        <p className="mt-1 text-white/75">
          Get a fixed-price repair plan from Encircle. Keep the report either way, or share it with your own team.
        </p>
      </div>
      <Link href={`/scans/${scanId}/repair`} className="btn-gold">
        Get a repair plan
      </Link>
    </section>
  );
}
