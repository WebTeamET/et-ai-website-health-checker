// Starts the browser used for scans (worker) and for making PDF files (web app).
import { chromium, type Browser } from "playwright";

/** Playwright's own Chromium if installed, otherwise the computer's Google Chrome. */
export async function launchBrowser(): Promise<Browser> {
  if (process.env.VERCEL) {
    // Vercel has no installed browser: use a Chromium built for serverless functions.
    const { default: serverless } = await import("@sparticuz/chromium");
    return chromium.launch({
      // Single-process mode crashes when one of several browser contexts is closed.
      args: serverless.args.filter((a) => a !== "--single-process"),
      executablePath: await serverless.executablePath(),
    });
  }
  const channel = process.env.SCAN_BROWSER_CHANNEL;
  try {
    return await chromium.launch(channel ? { channel } : {});
  } catch (err) {
    if (channel) throw err;
    return chromium.launch({ channel: "chrome" });
  }
}
