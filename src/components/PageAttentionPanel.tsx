// Which pages visitors likely see most / miss, why, and what's wrong on them.
// Compact ranked table + a "pages visitors can't reach" block.
import { pageAttention } from "@/lib/attention";
import type { Scan } from "@/lib/types";
import type { TrafficByUrl } from "./JourneyFlow";

const LEVEL = {
  high: { label: "Easy to find", bar: "bg-[#1f7a4d]", text: "text-[#1f6b45]" },
  medium: { label: "Some visitors", bar: "bg-gold", text: "text-gold-text" },
  low: { label: "Likely missed", bar: "bg-[#c2410c]", text: "text-[#9a1c1c]" },
} as const;

const pathOf = (url: string) => {
  try {
    return new URL(url).pathname || "/";
  } catch {
    return url;
  }
};

export function PageAttentionPanel({ scan, traffic }: { scan: Scan; traffic?: TrafficByUrl }) {
  const { pages, usesRealData, hidden } = pageAttention(scan, traffic);
  if (pages.length < 2) return null;
  const count = (l: keyof typeof LEVEL) => pages.filter((p) => p.level === l).length;
  const max = Math.max(...pages.map((p) => p.value), 1);

  return (
    <section aria-labelledby="attention-heading" className="card overflow-hidden">
      <div className="p-6 pb-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="attention-heading" className="text-lg font-medium">
              Which pages visitors see, and which they miss
            </h2>
            <p className="mt-0.5 max-w-2xl text-sm text-muted">
              {usesRealData
                ? "Ranked by real visits from your imported analytics."
                : "Estimated from how pages link to each other (menu, home-page links, clicks needed). Add GA4 or Clarity data to rank by real visits."}
            </p>
          </div>
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${usesRealData ? "bg-[#f0faf4] text-[#1f6b45]" : "bg-sky-50 text-sky-900"}`}>
            {usesRealData ? "Real visits" : "Estimate"}
          </span>
        </div>

        {/* Summary */}
        <dl className="mt-4 grid grid-cols-2 gap-2 @xl:grid-cols-4">
          <Summary label="Easy to find" value={count("high")} tone="text-[#1f6b45]" />
          <Summary label="Some visitors" value={count("medium")} tone="text-gold-text" />
          <Summary label="Likely missed" value={count("low")} tone="text-[#9a1c1c]" />
          <Summary label="Unlinked sitemap pages" value={hidden?.total ?? "—"} tone={hidden?.total ? "text-[#9a1c1c]" : "text-muted"} />
        </dl>
      </div>

      {/* Ranked pages */}
      <div className="overflow-x-auto border-t border-[#eceef1]">
        <table className="w-full min-w-[720px] print:min-w-0 text-left text-sm">
          <thead className="font-mono text-xs tracking-[0.08em] text-muted uppercase">
            <tr>
              <th scope="col" className="px-6 py-2.5 font-normal">Page</th>
              <th scope="col" className="w-44 px-3 py-2.5 font-normal">{usesRealData ? "Visits" : "Attention"}</th>
              <th scope="col" className="px-3 py-2.5 font-normal">Why</th>
              <th scope="col" className="px-6 py-2.5 font-normal">Problems on the page</th>
            </tr>
          </thead>
          <tbody>
            {pages.map((p) => {
              const lv = LEVEL[p.level];
              // Show the two most telling reasons; the start page needs only one.
              const why = p.reasons.filter((r) => !/^Linked from \d+ of/.test(r) || p.level !== "high").slice(0, 2);
              return (
                <tr key={p.url} className="border-t border-[#eceef1] align-top">
                  <th scope="row" className="max-w-[260px] px-6 py-3 font-normal">
                    <span className="block break-words font-medium">{p.title}</span>
                    <span className="block break-all font-mono text-xs text-muted">{pathOf(p.url)}</span>
                  </th>
                  <td className="px-3 py-3">
                    <div className="h-1.5 rounded-full bg-[#eceef1]" aria-hidden="true">
                      <div className={`h-full rounded-full ${lv.bar}`} style={{ width: `${Math.max(6, (p.value / max) * 100)}%` }} />
                    </div>
                    <span className={`mt-1 block text-xs font-medium ${lv.text}`}>
                      {p.real ? `${p.real.value.toLocaleString()} ${p.real.label}` : lv.label}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-xs text-muted">{why.join(" · ")}</td>
                  <td className="px-6 py-3">
                    {p.problems.length ? (
                      <ul className="flex flex-wrap gap-1">
                        {p.problems.slice(0, 2).map((x) => (
                          <li key={x} className="rounded-md bg-[#fdf3f3] px-1.5 py-0.5 text-xs text-[#9a1c1c]">
                            {x}
                          </li>
                        ))}
                        {p.problems.length > 2 && (
                          <li className="px-1 py-0.5 text-xs text-muted" title={p.problems.slice(2).join(", ")}>
                            +{p.problems.length - 2} more
                          </li>
                        )}
                      </ul>
                    ) : (
                      <span className="text-xs text-[#1f6b45]">✓ None found</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Pages visitors can't click to */}
      {hidden && hidden.total > 0 && (
        <div className="border-t border-[#f5cf9a] bg-[#fffaf2] px-6 py-5">
          <p className="font-medium">
            {hidden.total} of {hidden.sitemapPages} sitemap pages can&apos;t be reached by clicking from the pages we read
          </p>
          <p className="mt-1 max-w-3xl text-sm text-muted">
            Visitors only find them through search or a direct link.
             If they matter (services, locations, products), link them from the menu, footer or a related page.
          </p>
          <details className="mt-3">
            <summary className="cursor-pointer text-sm font-medium text-gold-text">Show examples ({Math.min(hidden.urls.length, hidden.total)} of {hidden.total})</summary>
            <ul className="mt-2 grid gap-1 @xl:grid-cols-2">
              {hidden.urls.map((u) => (
                <li key={u} className="break-all font-mono text-xs text-ink/80">
                  {pathOf(u)}
                </li>
              ))}
            </ul>
          </details>
        </div>
      )}
    </section>
  );
}

function Summary({ label, value, tone }: { label: string; value: number | string; tone: string }) {
  return (
    <div className="rounded-xl bg-[#f6f7f9] px-4 py-3">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={`text-2xl font-medium ${tone}`}>{value}</dd>
    </div>
  );
}
