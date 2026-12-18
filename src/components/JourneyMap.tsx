// Business journey map: Entry → Explore → Convert, built from scanned pages.
// Shown as observed usability concerns. It never claims lost sales.
import type { JourneyMap as Map, JourneyStage, PageType, Scan } from "@/lib/types";
import { JourneyFlow, type TrafficByUrl } from "./JourneyFlow";

const STAGES: { id: JourneyStage; title: string; hint: string }[] = [
  { id: "entry", title: "Entry", hint: "Where visitors arrive" },
  { id: "explore", title: "Explore", hint: "Services, products, pricing" },
  { id: "convert", title: "Convert", hint: "Contact, booking, checkout, forms" },
];

const TYPE_LABEL: Record<PageType, string> = {
  home: "Home",
  landing: "Landing page",
  service: "Service",
  product: "Product",
  pricing: "Pricing",
  contact: "Contact",
  booking: "Booking",
  checkout: "Checkout",
  about: "About",
  content: "Article",
  other: "Page",
};

function pathOf(url: string) {
  try {
    return new URL(url).pathname || "/";
  } catch {
    return url;
  }
}

export function JourneyMapView({ scan, traffic }: { scan: Scan; traffic?: TrafficByUrl }) {
  const map: Map | undefined = scan.journey;
  if (!map || !map.nodes.length) {
    return (
      <div className="card p-6 text-muted">
        No journey data for this scan. Run a new scan with &ldquo;Whole site&rdquo; to map the visitor journey.
      </div>
    );
  }
  const titleOf = (url: string) => map.nodes.find((n) => n.url === url)?.title || pathOf(url);
  const others = map.nodes.filter((n) => n.stage === "other");

  return (
    <section aria-labelledby="journey-map-heading" className="card p-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 id="journey-map-heading" className="text-lg font-medium">
            Business journey map
          </h2>
          <p className="text-sm text-muted">How a first-time visitor moves from arriving to taking action, based on the pages we scanned.</p>
        </div>
        <dl className="flex flex-wrap gap-6 text-sm">
          <div>
            <dt className="mono-label">Pages mapped</dt>
            <dd className="text-2xl font-medium">{map.nodes.length}</dd>
          </div>
          <div>
            <dt className="mono-label">Conversion points</dt>
            <dd className="text-2xl font-medium">{map.conversionPoints.length}</dd>
          </div>
          <div>
            <dt className="mono-label">Clicks to act</dt>
            <dd className="text-2xl font-medium">{map.clicksToConvert ?? "—"}</dd>
          </div>
        </dl>
      </div>

      <div className="mt-6">
        <JourneyFlow map={map} traffic={traffic} />
      </div>

      <details className="mt-6 rounded-xl border border-[#e4e6ea]">
        <summary className="cursor-pointer px-4 py-3 text-sm font-medium">Page-by-page details (text version of the diagram)</summary>
      <ol className="grid gap-4 p-4 @4xl:grid-cols-3">
        {STAGES.map((stage, si) => {
          const nodes = map.nodes.filter((n) => n.stage === stage.id);
          return (
            <li key={stage.id} className="relative min-w-0 rounded-xl bg-[#f6f7f9] p-4">
              <h3 className="flex items-baseline justify-between gap-2">
                <span className="font-medium">
                  <span className="mr-2 font-mono text-xs text-gold-text">0{si + 1}</span>
                  {stage.title}
                </span>
                <span className="text-xs text-muted">{stage.hint}</span>
              </h3>
              {si < 2 && (
                <span aria-hidden="true" className="absolute top-1/2 -right-3.5 z-10 hidden size-7 -translate-y-1/2 place-items-center rounded-full border border-[#e4e6ea] bg-white text-muted @4xl:grid">
                  →
                </span>
              )}
              {nodes.length === 0 ? (
                <p className="mt-3 rounded-lg border border-dashed border-[#d6d9de] p-4 text-sm text-muted">
                  {stage.id === "convert" ? "No enquiry, booking or checkout page found among scanned pages." : "No pages here."}
                </p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {nodes.map((n) => {
                    const out = map.edges.filter((e) => e.from === n.url);
                    return (
                      <li key={n.url} className="rounded-lg border border-[#e4e6ea] bg-white p-3">
                        <div className="flex items-center gap-2">
                          <span className="rounded-full bg-[#eef0f3] px-2 py-0.5 text-xs font-medium">{TYPE_LABEL[n.type]}</span>
                          {n.isConversionPoint && (
                            <span className="rounded-full bg-gold px-2 py-0.5 text-xs font-medium text-ink">Conversion point</span>
                          )}
                        </div>
                        <p className="mt-1.5 text-sm font-medium break-words">{n.title}</p>
                        <p className="font-mono text-xs break-all text-muted">{pathOf(n.url)}</p>
                        <p className={`mt-1.5 text-xs ${n.concerns ? "text-[#9a3412]" : "text-[#1f6b45]"}`}>
                          {n.concerns ? `⚠ ${n.concerns} concern${n.concerns === 1 ? "" : "s"}` : "✓ No concerns observed"}
                          {!n.hasCta && " · no clear next action"}
                        </p>
                        {out.length > 0 && (
                          <ul className="mt-2 space-y-0.5 border-t border-[#eceef1] pt-2 text-xs text-muted">
                            {out.slice(0, 3).map((e) => (
                              <li key={e.to} className="break-words">
                                → {titleOf(e.to)} <span className="text-ink/70">via &ldquo;{e.via}&rdquo;</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          );
        })}
      </ol>
      </details>
      {others.length > 0 && (
        <p className="mt-3 text-xs text-muted">
          Also scanned: {others.map((n) => pathOf(n.url)).join(", ")}
        </p>
      )}
      <p className="mt-4 rounded-lg bg-sky-50 p-3 text-sm text-sky-950">
        These are <strong className="font-medium">observed usability concerns</strong> from public pages, not measured
        drop-off or lost sales. Add your Google Analytics or Clarity data and the diagram sizes each page by real sessions.
      </p>
    </section>
  );
}
