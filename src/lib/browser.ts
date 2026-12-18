// Starts the browser used for scans (worker) and for making PDF files (web app).
import { chromium, type Browser } from "playwright";

/** Playwright's own Chromium if installed, otherwise the computer's Google Chrome. */
export async function launchBrowser(): Promise<Browser> {
  const channel = process.env.SCAN_BROWSER_CHANNEL;
  try {
    return await chromium.launch(channel ? { channel } : {});
  } catch (err) {
    if (channel) throw err;
    return chromium.launch({ channel: "chrome" });
  }
}
