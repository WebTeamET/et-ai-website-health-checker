// Scanner worker. Runs as its own process (`npm run worker`), separate from the
// web app: the app only queues scans and reads results. Not needed on Vercel,
// where the web app runs the scans itself (src/lib/run-scans.ts).
import "./env"; // must stay first: other modules read settings as they load
import { closeBrowser, current, runChores, runNextScan } from "./engine";
import { getScan, releaseScan, saveScan } from "../src/lib/store";

const POLL_MS = 1500;

async function main() {
  console.log("[worker] Waiting for scans…");
  for (;;) {
    await runChores();
    if (!(await runNextScan())) await new Promise((r) => setTimeout(r, POLL_MS));
  }
}

// On stop (Ctrl+C, `tsx watch` reload, container shutdown): put the scan in
// progress back in the queue and free its claim, so the next worker picks it up
// straight away instead of leaving it "Scanning…" forever.
async function shutdown(signal: string) {
  const scan = current;
  if (scan) {
    console.log(`[worker] ${signal}: re-queuing ${scan.id}`);
    const latest = (await getScan(scan.id).catch(() => null)) ?? scan;
    if (latest.status === "running") {
      latest.status = "queued";
      latest.pages = [];
      latest.progress = { stage: "Waiting for scanner", pagesDone: 0, pagesTotal: 0 };
      await saveScan(latest).catch(() => undefined);
    }
    await releaseScan(scan.id).catch(() => undefined);
  }
  await closeBrowser();
  process.exit(0);
}
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

main();
