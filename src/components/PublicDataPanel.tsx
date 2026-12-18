// "Found automatically": real public data about the site. No CSV, login or plugin needed.
import type { PublicData, RealSpeedMetric } from "@/lib/types";

const RATING: Record<RealSpeedMetric["rating"], { label: string; cls: string }> = {
  good: { label: "Good", cls: "bg-[#f0faf4] text-[#1f6b45]" },
  "needs-improvement": { label: "Needs work", cls: "bg-gold-wash text-gold-text" },
  poor: { label: "Poor", cls: "bg-[#fdecec] text-[#9a1c1c]" },
};

const METRICS = [
  { key: "lcp", label: "Main content shows (LCP)", fmt: (v: number) => `${(v / 1000).toFixed(1)} s` },
  { key: "inp", label: "Responds to taps (INP)", fmt: (v: number) => `${Math.round(v)} ms` },
  { key: "cls", label: "Layout stability (CLS)", fmt: (v: number) => v.toFixed(2) },
  { key: "ttfb", label: "Server response (TTFB)", fmt: (v: number) => `${(v / 1000).toFixed(2)} s` },
] as const;

function popularityBand(rank: number): string {
  if (rank <= 1_000) return "One of the most visited sites in the world";
  if (rank <= 10_000) return "Very high traffic";
  if (rank <= 100_000) return "High traffic";
  if (rank <= 500_000) return "Moderate traffic";
  return "Established audience";
}

/** Age as of when the data was collected (keeps saved reports stable). */
function yearsSince(iso: string, asOf: string): string {
  const years = (Date.parse(asOf) - Date.parse(iso)) / (365.25 * 864e5);
  return years < 1 ? `${Math.max(1, Math.round(years * 12))} months` : `${Math.floor(years)} year${Math.floor(years) === 1 ? "" : "s"}`;
}

export function PublicDataPanel({ data, site }: { data?: PublicData; site: string }) {
  if (!data) {
    return (
      <section className="card p-6 text-sm text-muted">
        Public data wasn&apos;t collected for this scan. Re-scan to see real-visitor speed, popularity and search setup.
      </section>
    );
  }
  const speed = data.realSpeed;
  const pop = data.popularity;
  const expiresSoon = data.domain?.expires && Date.parse(data.domain.expires) - Date.parse(data.fetchedAt) < 45 * 864e5;

  return (
    <section aria-labelledby="public-heading" className="card p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 id="public-heading" className="text-lg font-medium">
            Real data about {site}
          </h2>
          <p className="text-sm text-muted">Found automatically from public sources. No login, CSV or plugin needed.</p>
        </div>
        <p className="text-xs text-muted">Updated {new Date(data.fetchedAt).toLocaleDateString("en-GB", { timeZone: "UTC" })}</p>
      </div>

      {/* Real-visitor speed */}
      <div className="mt-5 rounded-xl border border-[#e4e6ea] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-medium">Real visitors&apos; speed</p>
            <p className="text-xs text-muted">
              Google Chrome UX Report · real phone visits over 28 days
              {speed?.scope === "site" && " · whole site (this page has too few visits on its own)"}
            </p>
          </div>
          {speed?.status === "ok" && speed.passesCoreWebVitals !== undefined && (
            <span
              className={`rounded-full px-3 py-1 text-sm font-semibold ${speed.passesCoreWebVitals ? "bg-[#f0faf4] text-[#1f6b45]" : "bg-[#fdecec] text-[#9a1c1c]"}`}
            >
              {speed.passesCoreWebVitals ? "✓ Passes Core Web Vitals" : "✕ Fails Core Web Vitals"}
            </span>
          )}
        </div>
        {speed?.status === "ok" && speed.metrics ? (
          <ul className="mt-4 grid gap-3 @xl:grid-cols-2 @4xl:grid-cols-4">
            {METRICS.map((m) => {
              const v = speed.metrics?.[m.key];
              return (
                <li key={m.key} className="tile p-3">
                  <p className="text-xs text-muted">{m.label}</p>
                  <p className="mt-1 text-xl font-medium">{v ? m.fmt(v.p75) : "—"}</p>
                  {v && <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${RATING[v.rating].cls}`}>{RATING[v.rating].label}</span>}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-3 rounded-lg bg-[#f6f7f9] p-3 text-sm text-muted">
            {speed?.status === "no-data"
              ? "Google doesn't publish real-visitor data for this site yet: it needs a steady number of Chrome visitors. This is normal for smaller and newer sites. Our own speed test is in the Speed section."
              : "Real-visitor speed is unavailable right now (Google's free data limit). It will appear on the next scan."}
          </p>
        )}
        {speed?.period && <p className="mt-2 text-xs text-muted">Data period: {speed.period}. Values are the 75th percentile, as Google uses for ranking.</p>}
      </div>

      <ul className="mt-4 grid gap-3 @xl:grid-cols-2 @4xl:grid-cols-4">
        {/* Popularity */}
        <li className="tile p-4">
          <p className="text-xs text-muted">Popularity worldwide</p>
          {pop?.rank ? (
            <>
              <p className="mt-1 text-xl font-medium">#{pop.rank.toLocaleString("en-US")}</p>
              <p className="text-sm">{popularityBand(pop.rank)}</p>
              {!!pop.change30d && (
                <p className={`mt-1 text-xs ${pop.change30d > 0 ? "text-[#1f6b45]" : "text-[#9a1c1c]"}`}>
                  {pop.change30d > 0 ? "▲" : "▼"} {Math.abs(pop.change30d).toLocaleString("en-US")} places in 30 days
                </p>
              )}
            </>
          ) : pop ? (
            <>
              <p className="mt-1 text-xl font-medium">Not in top 1M</p>
              <p className="text-sm text-muted">Normal for local and small businesses.</p>
            </>
          ) : (
            <p className="mt-1 text-sm text-muted">Unavailable</p>
          )}
          <p className="mt-2 text-xs text-muted">Tranco research ranking, not a visit count</p>
        </li>

        {/* Domain */}
        <li className="tile p-4">
          <p className="text-xs text-muted">Domain age</p>
          {data.domain?.registered ? (
            <>
              <p className="mt-1 text-xl font-medium">{yearsSince(data.domain.registered, data.fetchedAt)}</p>
              <p className="text-sm text-muted">Registered {new Date(data.domain.registered).toLocaleDateString("en-GB", { timeZone: "UTC" })}</p>
              {data.domain.expires && (
                <p className={`mt-1 text-xs ${expiresSoon ? "font-semibold text-[#9a1c1c]" : "text-muted"}`}>
                  {expiresSoon ? "⚠ Expires " : "Renews "}
                  {new Date(data.domain.expires).toLocaleDateString("en-GB", { timeZone: "UTC" })}
                </p>
              )}
            </>
          ) : (
            <p className="mt-1 text-sm text-muted">Not published by the registry</p>
          )}
        </li>

        {/* Search engines */}
        <li className={`tile p-4 ${data.robots?.blocksAll ? "!border-[#f3b9b9] !bg-[#fdf3f3]" : ""}`}>
          <p className="text-xs text-muted">Search engine setup</p>
          {data.sitemap?.found ? (
            <>
              <p className="mt-1 text-xl font-medium">{(data.sitemap.pages ?? 0).toLocaleString("en-US")} pages</p>
              <p className="text-sm text-muted">
                listed in the sitemap{data.sitemap.lastModified && `, updated ${data.sitemap.lastModified}`}
              </p>
            </>
          ) : (
            <>
              <p className="mt-1 text-xl font-medium">No sitemap</p>
              <p className="text-sm text-[#8a4b00]">Search engines find new pages more slowly.</p>
            </>
          )}
          <p className={`mt-1 text-xs ${data.robots?.blocksAll ? "font-semibold text-[#9a1c1c]" : "text-muted"}`}>
            {data.robots?.blocksAll
              ? "✕ robots.txt blocks all search engines"
              : data.robots?.found
                ? "✓ robots.txt allows search engines"
                : "No robots.txt"}
          </p>
        </li>

        {/* Built with */}
        <li className="tile p-4">
          <p className="text-xs text-muted">Built with</p>
          {data.tech?.length ? (
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {data.tech.map((t) => (
                <li key={t} className="rounded-full border border-[#e4e6ea] bg-white px-2 py-0.5 text-xs">
                  {t}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-sm text-muted">Custom or not recognised</p>
          )}
        </li>
      </ul>
    </section>
  );
}
