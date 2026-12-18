// Remembers, for this browser tab only, which scan was started here and whether its result was
// shown. Refreshing a finished scan goes back to the empty form; a running scan is kept, and so
// are reports opened from a link (email, Leads, My scans).
const STARTED = "hc_started";
const SHOWN = "hc_shown";

/** Storage can be blocked (private mode, embeds). Then refresh just keeps the report. */
function attempt<T>(fn: () => T): T | undefined {
  try {
    return fn();
  } catch {
    return undefined;
  }
}

export const markStarted = (id: string) => attempt(() => sessionStorage.setItem(STARTED, id));

export const markShown = (id: string) =>
  attempt(() => {
    if (sessionStorage.getItem(STARTED) === id) sessionStorage.setItem(SHOWN, id);
  });

/** True once, if the page was refreshed while showing this finished scan. */
export const refreshedAfterResult = (id: string) =>
  attempt(() => {
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    if (nav?.type !== "reload" || sessionStorage.getItem(SHOWN) !== id) return false;
    // The navigation entry belongs to the document's first load. If that reload was of another
    // page (e.g. a problem's detail page) and the visitor came back to the report from there,
    // it is not a refresh of the report: keep it.
    if (!reloadedHere(nav.name, id)) return false;
    sessionStorage.removeItem(SHOWN);
    sessionStorage.removeItem(STARTED);
    return true;
  }) ?? false;

/** Was the reloaded address this report (the home page with ?scan=<id>)? */
function reloadedHere(navUrl: string, id: string): boolean {
  try {
    const u = new URL(navUrl);
    return u.pathname === window.location.pathname && u.searchParams.get("scan") === id;
  } catch {
    return true; // unknown: keep the old behaviour
  }
}
