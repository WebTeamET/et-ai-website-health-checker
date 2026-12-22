"use client";

// Home page tool. Idle: only the form. After a scan starts: form on the left,
// progress and then a short report on the right, without leaving the page.
// The scan id and open section live in the URL (/?scan=…&view=…), so links and Back work.
// Refreshing after the result starts again with the empty form (see src/lib/tab-scan.ts).
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { PublicScan } from "@/lib/types";
import { QuickReport } from "./QuickReport";
import { ResultBackdrop } from "./ResultLook";
import { ScanContact } from "./ScanContact";
import { ScanForm } from "./ScanForm";
import { FixesProvider, TeamNote } from "./Team";
import { Progress, ScanFailed, useScan } from "./ScanView";
import { markShown, markStarted, refreshedAfterResult } from "@/lib/tab-scan";

const ASK_AFTER_MS = 6000;

/** Full width: what was asked on the left and the report on the right, starting at the same height. Used by both versions. */
export const SPLIT = "mt-8 grid items-start gap-6 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)] xl:gap-8";

export function ScanWorkspace() {
  const params = useSearchParams();
  return <Workspace scanId={params.get("scan")} view={params.get("view")} />;
}

export function Workspace({ scanId, view = null }: { scanId: string | null; view?: string | null }) {
  // Only move focus for scans started here, not when a saved link is opened.
  const [startedId, setStartedId] = useState<string | null>(null);

  function onStarted(id: string) {
    setStartedId(id);
    markStarted(id);
    window.history.pushState(null, "", `?scan=${id}`);
  }

  const [scanning, setScanning] = useState(false);
  // The latest scan shown, so the "On this page" list can appear under the form.
  const [shown, setShown] = useState<PublicScan | null>(null);
  const open = Boolean(scanId);
  // Before a scan and while it runs: one centred start screen, as on the reference. While scanning the
  // address stays in the box, the button reads "Checking…", a gold line sweeps the screen and the two
  // cards give way to the checklist. The report layout (form and page list on the left) comes with the result.
  const resultReady = Boolean(
    shown && shown.id === scanId && (shown.status === "failed" || (shown.status === "done" && !shown.askContact)),
  );
  if (!open || !resultReady) {
    // Lock the form only while a scan is really queued or running (SidePanel reports it), not just because
    // the address has ?scan=… in it: an old or missing scan must still let people start a new one.
    const running = scanning;
    return (
      <div className="-mx-4 -mt-32 sm:-mx-6 lg:-mx-10">
        <ResultBackdrop />
        {running && (
          <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-10 overflow-hidden print:hidden">
            <div className="ec-scan-line" />
          </div>
        )}
        <section aria-labelledby="tool-heading" className="ec-start relative isolate overflow-hidden px-5 pt-44 pb-24 text-center lg:pt-48 lg:pb-28">
          <StartRings />
          <h1
            id="tool-heading"
            className="ec-rise mx-auto max-w-[560px] text-[clamp(2.5rem,1.6rem+3vw,3.6rem)] leading-[1.04] font-extrabold tracking-[-0.045em]"
          >
            How healthy is your <span className="ec-gold">website</span>?
          </h1>
          <p className="ec-rise mx-auto mt-5 max-w-[560px] text-[17px] leading-[1.6] text-muted [animation-delay:.12s]">
            Check speed, broken links, accessibility, SEO, security and mobile in one easy-to-read report, with clear steps to fix what matters.
          </p>
          <div className="ec-rise mt-9 [animation-delay:.24s]">
            <ScanForm variant="hero" onStarted={onStarted} scanning={running} scanUrl={shown?.id === scanId ? shown?.url : undefined} />
          </div>
        </section>

        {open && scanId ? (
          // The checklist (or the contact popup / failure message) where the cards were.
          <div className="mx-auto -mt-4 max-w-[640px] px-5 pb-10">
            <SidePanel key={scanId} id={scanId} view={view} takeFocus={scanId === startedId} onScan={onStarted} onRunning={setScanning} onUpdate={setShown} />
          </div>
        ) : (
          /* What you get (true for this tool, per the spec comparison). */
          <ul data-stagger className="mx-auto -mt-4 grid max-w-[780px] gap-5 px-5 pb-10 text-left sm:grid-cols-2">
            {[
              ["01", "◎", "Industry-standard", "Accessibility is tested with axe-core, the engine inside Google Lighthouse. SEO follows Lighthouse's checks, and speed uses Google's real-visitor data."],
              ["02", "⤓", "Download as PDF", "Share a professional report with your team or your developer."],
            ].map(([n, icon, title, text], i) => (
              <li
                key={n}
                className="ec-lift ec-rise relative rounded-[20px] border border-[#f1dfb5] bg-linear-to-b from-[#fffaf0] to-white p-6"
                style={{ animationDelay: `${0.36 + i * 0.12}s` }}
              >
                <span aria-hidden="true" className="absolute top-5 right-6 font-mono text-xs text-gold-text">{n}</span>
                <span aria-hidden="true" className="ec-icon grid size-10 place-items-center rounded-xl border border-[#f1dfb5] bg-white text-gold-text">{icon}</span>
                <h2 className="mt-5 text-lg font-bold tracking-[-0.01em]">{title}</h2>
                <p className="mt-2 text-[15px] leading-[1.55] text-muted">{text}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  // The result: one centred column, like the reference report ("Test another site" replaces the side form).
  return (
    <div className="mt-8">
      <h1 id="tool-heading" className="sr-only">
        Website Health Check
      </h1>
      <ResultBackdrop />
      {scanId && <SidePanel key={scanId} id={scanId} view={view} takeFocus={scanId === startedId} onScan={onStarted} onRunning={setScanning} onUpdate={setShown} />}
    </div>
  );
}

/** Progress, the details popup, then the report. Also used by the guided version. */
export function SidePanel({
  id,
  view,
  takeFocus,
  onScan,
  onRunning,
  onUpdate,
}: {
  id: string;
  view: string | null;
  takeFocus: boolean;
  onScan: (id: string) => void;
  /** Told when the scan starts and stops running. */
  onRunning?: (running: boolean) => void;
  /** Gets the scan each time it's loaded. */
  onUpdate?: (scan: PublicScan) => void;
}) {
  const { scan, missing, reload } = useScan(id);
  const running = scan?.status === "queued" || scan?.status === "running";
  // Visitors give or confirm their details partway through each scan (the server holds the result back too).
  const mustAsk = Boolean(scan?.askContact) && scan?.status !== "failed";
  // A scan started here counts as running before its first update arrives.
  const busy = running || (!scan && !missing && takeFocus);
  useEffect(() => {
    onRunning?.(busy);
    return () => onRunning?.(false);
  }, [busy, onRunning]);
  useEffect(() => {
    if (scan) onUpdate?.(scan);
  }, [scan, onUpdate]);
  const resultShown = scan?.status === "failed" || (scan?.status === "done" && !mustAsk);
  useEffect(() => {
    // Waits a moment so the Next.js router is ready to notice the address change.
    const t = setTimeout(() => {
      if (refreshedAfterResult(id)) window.history.replaceState(null, "", window.location.pathname);
    }, 0);
    return () => clearTimeout(t);
  }, [id]);
  useEffect(() => {
    if (resultShown) markShown(id);
  }, [id, resultShown]);
  const half = !running || scan.progress.pagesDone >= scan.progress.pagesTotal / 2;
  const [waited, setWaited] = useState(false);
  const started = scan?.status === "running";
  useEffect(() => {
    if (!started) return;
    // A one-page scan has no page count to go by, so also open after a few seconds.
    const t = setTimeout(() => setWaited(true), ASK_AFTER_MS);
    return () => clearTimeout(t);
  }, [started]);
  const ask = mustAsk && scan?.status !== "queued" && (half || waited);
  const ref = useRef<HTMLElement>(null);
  const focusedRef = useRef(false); // once only: not again when coming back from the full report

  // Bring the panel into view on phones (it sits under the form) and tell
  // screen reader users where the result appears.
  useEffect(() => {
    if (!takeFocus || focusedRef.current) return;
    focusedRef.current = true;
    ref.current?.focus({ preventScroll: true });
    if (window.matchMedia("(max-width: 1023px)").matches) ref.current?.scrollIntoView({ block: "start" });
  }, [takeFocus]);

  // Opening or closing a section swaps the panel's content: start reading at its top.
  const viewRef = useRef(view);
  useEffect(() => {
    if (viewRef.current === view) return;
    viewRef.current = view;
    ref.current?.focus({ preventScroll: true });
    const top = ref.current?.getBoundingClientRect().top ?? 0;
    if (top < 0 || top > window.innerHeight / 2) ref.current?.scrollIntoView({ block: "start" });
  }, [view]);

  function openView(next: string | null) {
    window.history.pushState(null, "", next ? `?scan=${id}&view=${next}` : `?scan=${id}`);
  }

  return (
    <section ref={ref} tabIndex={-1} aria-label="Your report" className="min-w-0 scroll-mt-4 rounded-[18px] focus:outline-none focus-visible:shadow-none">
      <p role="status" className="sr-only">
        {scan?.status === "done" && !mustAsk ? "Your report is ready." : ""}
      </p>
      {missing ? (
        <div className="card p-7">
          <h2 className="text-xl font-medium">We couldn&apos;t find this report</h2>
          <p className="mt-1 text-muted">Run a new scan using the form.</p>
        </div>
      ) : !scan ? (
        <p className="card p-7 text-muted">Loading report…</p>
      ) : scan.status === "failed" ? (
        <ScanFailed scan={scan} inPanel />
      ) : mustAsk ? (
        // Same wrapper before and after the popup opens; tall enough for the popup on phones.
        <div className={`relative ${ask ? "min-h-[640px] sm:min-h-[540px]" : ""}`}>
          <div inert={ask} className={ask ? "pointer-events-none max-h-[560px] overflow-hidden rounded-[18px] blur-[6px] select-none" : ""}>
            <Progress scan={scan} inPanel />
          </div>
          {ask && (
            <div className="absolute inset-0 flex items-start justify-center p-4 pt-10 sm:pt-16">
              <ScanContact
                scanId={id}
                known={scan.knownContact}
                onSaved={async () => {
                  await reload();
                  ref.current?.focus({ preventScroll: true }); // the popup is gone: keep keyboard users in place
                }}
              />
            </div>
          )}
        </div>
      ) : scan.status === "done" ? (
        <FixesProvider value={scan.fixes}>
          {scan.fixes && (
            <div className="mb-4">
              <TeamNote />
            </div>
          )}
          <QuickReport scan={scan} view={view} onView={openView} onScan={onScan} onUnlock={reload} />
        </FixesProvider>
      ) : (
        <Progress scan={scan} inPanel />
      )}
    </section>
  );
}

/** Two thin rings behind the start screen and a gold dot circling the outer one.
 *  Placed low enough that the header doesn't cover the top of the outer ring. */
function StartRings() {
  return (
    // overflow-x-clip: the turning box must not add sideways scrolling on phones.
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 -z-10 overflow-x-clip print:hidden">
      <span className="absolute top-[124px] left-1/2 size-[560px] -translate-x-1/2 rounded-full border border-gold/25" />
      <span className="absolute top-[204px] left-1/2 size-[400px] -translate-x-1/2 rounded-full border border-gold/30" />
      {/* Same box as the outer ring, so turning it carries the dot along the ring. */}
      <span className="ec-ring-dot absolute top-[124px] left-1/2 size-[560px] -translate-x-1/2">
        <span className="absolute top-[38px] left-[124px] size-2.5 rounded-full bg-gold shadow-[0_0_0_4px_rgb(237_168_0/0.18)]" />
      </span>
    </div>
  );
}
