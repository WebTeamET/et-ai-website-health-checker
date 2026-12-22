// On Vercel there is no worker process, so the web app runs the queued scans
// itself, after the response has been sent. Elsewhere this does nothing and
// `npm run worker` does the scanning.
import { after } from "next/server";

// Routes that call this set `maxDuration = 300` (seconds).
const STOP_PAGES_MS = 200_000; // a scan stops opening new pages after this
const START_SCAN_MS = 90_000; // no new scan is started after this

let busy = false; // one browser per server instance, to stay within memory

export function runScansInBackground() {
  if (!process.env.VERCEL) return;
  after(async () => {
    if (busy) return;
    busy = true;
    // Loaded only when needed, so reading a report doesn't load the browser code.
    const { closeBrowser, runChores, runNextScan } = await import("../../scanner/engine");
    const started = Date.now();
    try {
      await runChores();
      while (Date.now() - started < START_SCAN_MS && (await runNextScan(started + STOP_PAGES_MS)));
      await runChores(); // sends the reports for what was just scanned
    } catch (err) {
      console.error("[scan] failed", err);
    } finally {
      await closeBrowser();
      busy = false;
    }
  });
}
