// Listeners attached before the page loads. They record what the browser saw
// (console errors, crashes, failed files, insecure requests) at no extra cost:
// it's the same page load the accessibility scan uses.
import type { Page } from "playwright";

export interface PageSignals {
  consoleErrors: string[];
  pageErrors: string[];
  failedResources: { url: string; type: string; problem: string }[];
  insecureRequests: Set<string>;
  mixedContentWarnings: string[];
}

const NOISE = /favicon\.ico|google-analytics|googletagmanager|doubleclick|facebook\.net|hotjar|clarity\.ms/i;

export function attachCollectors(page: Page): PageSignals {
  const signals: PageSignals = {
    consoleErrors: [],
    pageErrors: [],
    failedResources: [],
    insecureRequests: new Set(),
    mixedContentWarnings: [],
  };
  const pageIsHttps = () => page.url().startsWith("https:");

  page.on("console", (msg) => {
    const text = msg.text();
    if (/Mixed Content/i.test(text)) signals.mixedContentWarnings.push(text);
    else if (msg.type() === "error" && signals.consoleErrors.length < 20 && !/Failed to load resource/i.test(text)) {
      signals.consoleErrors.push(text);
    }
  });
  page.on("pageerror", (err) => {
    if (signals.pageErrors.length < 20) signals.pageErrors.push(err.message.split("\n")[0]);
  });
  page.on("request", (req) => {
    if (pageIsHttps() && req.url().startsWith("http:")) signals.insecureRequests.add(req.url());
  });
  page.on("response", (res) => {
    const req = res.request();
    // Only sub-resources; the page's own status is handled by the navigation.
    if (req.isNavigationRequest() || res.status() < 400 || res.status() === 429 || NOISE.test(req.url())) return;
    signals.failedResources.push({ url: req.url(), type: req.resourceType(), problem: `HTTP ${res.status()}` });
  });
  page.on("requestfailed", (req) => {
    const reason = req.failure()?.errorText ?? "failed";
    // Aborted by our own SSRF guard or cancelled by the page: not the site's fault.
    if (/ERR_ABORTED|BLOCKED_BY_CLIENT/i.test(reason) || NOISE.test(req.url())) return;
    signals.failedResources.push({ url: req.url(), type: req.resourceType(), problem: reason });
  });
  return signals;
}
