"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { PublicScan, Scan, ScanErrorCode } from "@/lib/types";
import { overallHealth } from "./HealthPanels";
import { LeadGatePage } from "./LeadGate";
import { ScanResults } from "./ScanResults";
import { FixesProvider, TeamNote } from "./Team";

const POLL_MS = 2000;

/** Loads a scan and polls it until it finishes. */
const STALL_MS = 30_000;
const REQUEST_MS = 20_000;
const SLOW_MS = 4 * 60_000; // longer than a normal scan, so say so

export function useScan(id: string, initial: PublicScan | null = null) {
  const [scan, setScan] = useState(initial);
  const [missing, setMissing] = useState(false);
  const [stalled, setStalled] = useState(false); // nothing has arrived for too long
  const [attempt, setAttempt] = useState(0);
  const finished = missing || scan?.status === "done" || scan?.status === "failed";
  const loaded = scan !== null;

  useEffect(() => {
    if (finished) return;
    let stop = false;
    let asking = false; // never stack requests on a slow server
    // "Loading report…" must not stay for ever: after this, say so and offer to try again.
    const giveUp = loaded ? undefined : setTimeout(() => setStalled(true), STALL_MS);
    const tick = async () => {
      if (asking) return;
      asking = true;
      try {
        const res = await fetch(`/api/scans/${encodeURIComponent(id)}`, { cache: "no-store", signal: AbortSignal.timeout(REQUEST_MS) });
        if (stop) return;
        if (res.ok) setScan(await res.json());
        else if (res.status === 404) setMissing(true);
      } catch {
        /* network blip or slow reply: try again next tick */
      } finally {
        asking = false;
      }
    };
    if (!loaded) tick(); // nothing to show yet: don't wait for the first interval
    const timer = setInterval(tick, POLL_MS);
    return () => {
      stop = true;
      clearInterval(timer);
      clearTimeout(giveUp);
    };
  }, [id, finished, loaded, attempt]);

  const retry = () => {
    setStalled(false);
    setAttempt((n) => n + 1);
  };

  /** Fetch again: the full report once it has been unlocked. */
  const reload = async () => {
    const res = await fetch(`/api/scans/${encodeURIComponent(id)}`, { cache: "no-store" }).catch(() => null);
    if (!res?.ok) return window.location.reload();
    setScan(await res.json());
  };

  return { scan, missing, stalled: stalled && !loaded, retry, reload };
}

/** Full results page: shows each stage, then the complete report. */
export function ScanView({ initial }: { initial: PublicScan }) {
  const scan = useScan(initial.id, initial).scan ?? initial;
  if (scan.status === "failed") return <ScanFailed scan={scan} />;
  if (scan.status !== "done") return <Progress scan={scan} />;
  if (scan.locked) return <LeadGatePage scanId={scan.id} site={scan.site} brief={scan.brief} nameKnown={scan.locked.nameKnown} notChecked={scan.notChecked} preview={{ health: overallHealth(scan), critical: scan.locked.critical, top: scan.locked.top }} />;
  return (
    <FixesProvider value={scan.fixes}>
      {scan.fixes && (
        <div className="mb-5">
          <TeamNote />
        </div>
      )}
      <ScanResults scan={scan} />
    </FixesProvider>
  );
}

/** inPanel: shown beside the form on the home page, which already has the h1. */
export function Progress({ scan, inPanel }: { scan: Scan; inPanel?: boolean }) {
  const Heading = inPanel ? "h2" : "h1";
  const { pagesDone, pagesTotal } = scan.progress;
  const queued = scan.status === "queued";
  const [slow, setSlow] = useState(false);
  // Counted from when the scan was asked for (queue included), so a refresh doesn't restart the clock.
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), Math.max(0, Date.parse(scan.createdAt) + SLOW_MS - Date.now()));
    return () => clearTimeout(t);
  }, [scan.createdAt]);
  const opened = pagesDone > 0;
  const pagesRead = pagesTotal > 0 && pagesDone >= pagesTotal;
  const pageNote = pagesTotal > 1 ? `page ${Math.min(pagesDone + 1, pagesTotal)} of ${pagesTotal}` : "your page";
  // Every area is checked on each page together, so they share one status while the pages are read.
  const area = (label: string, note: string): Step => ({ label, status: pagesRead ? "done" : opened ? "running" : "pending", note: pagesRead ? note : opened ? pageNote : undefined });
  const steps: Step[] = [
    { label: "Opening your website", status: opened ? "done" : queued ? "pending" : "running", note: queued ? "Waiting for the scanner" : opened ? `${pagesTotal > 1 ? `${pagesTotal} pages found` : "Page loaded"}` : "Loading the first page" },
    area("Checking speed", "Google real-visitor data"),
    area("Checking broken links", "Links, images and files"),
    area("Checking accessibility", "Can everyone use it?"),
    area("Checking Google search basics", "Page titles and descriptions"),
    area("Checking security", "Secure connection and settings"),
    area("Checking ease of use", "Easy to read and click"),
    area("Checking your platform", "WordPress, Shopify, Next.js and more"),
    { label: "Building your report", status: pagesRead ? "running" : "pending" },
  ];
  const done = steps.filter((s) => s.status === "done").length;
  // Past the usual time: what is ready and what is still missing, in plain words.
  const state = queued
    ? "Your check is still waiting in line, so nothing is ready yet. Still to come: all the checks and your report."
    : pagesRead
      ? `Ready: ${pagesTotal === 1 ? "your page is" : `all ${pagesTotal} pages are`} checked. Still waiting: your report.`
      : pagesDone > 0
        ? `Ready: ${pagesDone} of ${pagesTotal} pages checked. Still waiting: the other ${pagesTotal - pagesDone} and your report.`
        : "Nothing is ready yet. Still waiting: your first page, then your report.";

  return (
    <div className="@container rounded-[20px] border border-[#f1dfb5] bg-linear-to-b from-[#fffaf0] to-white p-6 text-left sm:px-7">
      <Heading className="text-lg font-bold tracking-[-0.01em] break-all">Testing {scan.site}…</Heading>
      <p className="sr-only" aria-live="polite">
        {done} of {steps.length} steps done.
      </p>
      <ul className="mt-4 space-y-3">
        {steps.map((s) => (
          <li key={s.label} className="flex items-start gap-3">
            <StepIcon status={s.status} />
            <div>
              <p className={`text-sm font-medium ${s.status === "pending" ? "text-muted" : "text-ink"}`}>
                {s.label}
                <span className="sr-only">{s.status === "done" ? " (complete)" : s.status === "running" ? " (in progress)" : " (waiting)"}</span>
              </p>
              {s.note && <p className="font-mono text-xs text-muted">{s.note}</p>}
            </div>
          </li>
        ))}
      </ul>
      {slow ? (
        <p role="alert" className="mt-5 rounded-xl bg-gold-wash p-4 text-sm font-medium">
          This is taking longer than usual. {state} You can come back to this page later, or{" "}
          <Link href="/" className="underline underline-offset-4">
            start a new check
          </Link>
          .
        </p>
      ) : (
        <p className="mt-5 text-xs text-muted">Once your check starts it usually takes up to 4 minutes. Waiting in line adds to that. You can leave and come back.</p>
      )}
    </div>
  );
}

type Step = { label: string; status: "done" | "running" | "pending"; note?: string };

/** Green tick when done, gold spinner while running (still for reduced motion), empty ring while waiting. */
function StepIcon({ status }: { status: Step["status"] }) {
  if (status === "done")
    return (
      <span aria-hidden="true" className="mt-0.5 grid size-[18px] flex-none place-items-center text-[15px] leading-none font-bold text-[#16a34a]">
        ✔
      </span>
    );
  if (status === "running")
    return <span aria-hidden="true" className="mt-0.5 size-[18px] flex-none rounded-full border-2 border-[#f1e6cc] border-t-gold motion-safe:animate-spin" />;
  return <span aria-hidden="true" className="mt-0.5 size-[18px] flex-none rounded-full border-2 border-[#e6e0d2]" />;
}

// Help text for each failure reason. Older scans have no errorCode, so fall back to the message.
const FAILURE_HELP: Record<ScanErrorCode, { title: string; steps: string[] }> = {
  "bot-protection": {
    title: "This site's firewall blocked the scan",
    steps: [
      "The site uses bot protection (for example Cloudflare). It shows automated visitors a “checking your browser” page, so our scanner never reaches the real content. This is a setting on the site, not a fault in the site.",
      "If you manage the site on Cloudflare: under Security → WAF → Custom rules, add a rule that skips the challenge for our scanner (ask Encircle for the scanner's IP address), then scan again. If the free “Bot Fight Mode” is on, rules can't skip it: switch it off for the few minutes of the scan.",
      "Alternatively, scan a staging or preview address that isn't behind the firewall.",
      "Not your site? Ask the owner to allow the scanner, or book a manual review with Encircle.",
    ],
  },
  "not-found": { title: "That page doesn't exist", steps: ["The address returned “page not found” (404). Check the URL, or start from the home page."] },
  dns: { title: "We couldn't find this domain", steps: ["Check the spelling of the address, including .com / .in."] },
  timeout: {
    title: "The page took too long to load",
    steps: ["It didn't finish loading in time. Check the site loads normally, then try again. Very slow sites can also be a finding in themselves."],
  },
  http: {
    title: "The site refused the request",
    steps: ["The server answered with an error instead of the page. Check that the address is public (no login or IP restriction) and loads in a normal browser."],
  },
  other: { title: "We couldn't scan this site", steps: ["Check that the address is public and loads in a normal browser, then try again."] },
};

export function ScanFailed({ scan, inPanel }: { scan: Scan; inPanel?: boolean }) {
  const Heading = inPanel ? "h2" : "h1";
  const code: ScanErrorCode = scan.errorCode ?? (/firewall blocked/.test(scan.error ?? "") ? "bot-protection" : "other");
  const help = FAILURE_HELP[code];
  const expert = process.env.NEXT_PUBLIC_REPAIR_URL || process.env.NEXT_PUBLIC_SITE_URL || "https://www.encircletechnologies.com";
  return (
    <div className="card p-8" role="alert">
      <p className="mono-label">{scan.site}</p>
      <Heading className="mt-2 text-2xl font-medium tracking-[-0.02em]">{help.title}</Heading>
      <p className="mt-2 text-muted">{scan.error ?? "The page could not be loaded."}</p>
      <ul className="mt-5 space-y-3 text-sm">
        {help.steps.map((s) => (
          <li key={s} className="tile p-4">
            {s}
          </li>
        ))}
      </ul>
      <div className="mt-6 flex flex-wrap gap-2">
        {/* In the panel the form is right beside it. */}
        {!inPanel && (
          <Link href="/" className="btn-gold">
            Try another address
          </Link>
        )}
        {code === "bot-protection" && (
          <a href={expert} target="_top" className="btn-ghost">
            Talk to an expert
          </a>
        )}
      </div>
    </div>
  );
}
