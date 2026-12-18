// Passive security checks. Everything here is read from the normal page load
// (response headers, cookies, requests, page globals) or from one plain HTTP
// request and one TLS handshake per site. Nothing is probed or attacked.
import tls from "node:tls";
import type { BrowserContext, Page, Response } from "playwright";
import { evidence, finding, type RawIssue } from "./findings";
import type { PageSignals } from "./collect";

const MDN = "https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/";

/** Per-page checks: HTTPS, headers, cookies, mixed content, libraries, forms. */
export async function pageSecurity(
  page: Page,
  response: Response | null,
  context: BrowserContext,
  signals: PageSignals,
): Promise<RawIssue[]> {
  const pageUrl = page.url();
  const url = new URL(pageUrl);
  const https = url.protocol === "https:";
  const out: RawIssue[] = [];
  const add = (f: Omit<Parameters<typeof finding>[0], "domain" | "pageUrl">) =>
    out.push(finding({ ...f, domain: "security", pageUrl }));

  if (!https) {
    add({
      ruleId: "no-https",
      category: "https",
      impact: "critical",
      title: "Page is not served over HTTPS",
      description: "Data sent to and from this page can be read or changed by anyone on the network.",
      nodes: [evidence("URL", pageUrl)],
    });
  }

  // ---- Response headers (from the final document response) ----
  const headers = response ? await response.allHeaders() : {};
  const h = (name: string) => headers[name.toLowerCase()];
  const csp = h("content-security-policy") ?? "";

  if (https && !h("strict-transport-security")) {
    add({
      ruleId: "missing-hsts",
      category: "headers",
      impact: "moderate",
      title: "HTTPS is not enforced (no HSTS header)",
      description: "Browsers may still try the insecure http:// version first, which an attacker on public Wi-Fi can intercept.",
      helpUrl: `${MDN}Strict-Transport-Security`,
      nodes: [evidence("Strict-Transport-Security", "(header missing)")],
    });
  }
  if (!csp) {
    add({
      ruleId: "missing-csp",
      category: "headers",
      impact: "moderate",
      title: "No Content Security Policy",
      description: "Without a CSP, an injected script (e.g. from a compromised plugin) can run freely and steal form data.",
      helpUrl: `${MDN}Content-Security-Policy`,
      nodes: [evidence("Content-Security-Policy", "(header missing)")],
    });
  }
  if (!h("x-frame-options") && !/frame-ancestors/i.test(csp)) {
    add({
      ruleId: "missing-clickjacking-protection",
      category: "headers",
      impact: "moderate",
      title: "Page can be embedded by other sites (clickjacking)",
      description: "Another site can load this page in a hidden frame and trick visitors into clicking buttons.",
      helpUrl: `${MDN}X-Frame-Options`,
      nodes: [evidence("X-Frame-Options / frame-ancestors", "(both missing)")],
    });
  }
  if (h("x-content-type-options")?.toLowerCase() !== "nosniff") {
    add({
      ruleId: "missing-nosniff",
      category: "headers",
      impact: "minor",
      title: "Missing X-Content-Type-Options: nosniff",
      description: "Browsers may guess file types, which can turn an uploaded file into runnable script.",
      helpUrl: `${MDN}X-Content-Type-Options`,
      nodes: [evidence("X-Content-Type-Options", h("x-content-type-options") ?? "(header missing)")],
    });
  }
  if (!h("referrer-policy")) {
    add({
      ruleId: "missing-referrer-policy",
      category: "headers",
      impact: "minor",
      title: "No Referrer-Policy header",
      description: "Full page URLs (which can contain search terms or IDs) may be sent to every external site you link to.",
      helpUrl: `${MDN}Referrer-Policy`,
      nodes: [evidence("Referrer-Policy", "(header missing)")],
    });
  }

  // Version numbers in headers tell attackers exactly which exploits to try.
  const leaks = [
    ["server", h("server")],
    ["x-powered-by", h("x-powered-by")],
    ["x-aspnet-version", h("x-aspnet-version")],
  ].filter(([name, v]) => v && (name !== "server" || /\d/.test(v)));
  if (leaks.length) {
    add({
      ruleId: "version-disclosure",
      category: "info-leak",
      impact: "minor",
      title: "Server software versions are exposed",
      description: "Headers reveal the exact software and version, making it easy to look up known vulnerabilities.",
      nodes: leaks.map(([name, v]) => evidence(name!, `${name}: ${v}`)),
    });
  }

  // ---- Mixed content ----
  if (https && (signals.insecureRequests.size || signals.mixedContentWarnings.length)) {
    const urls = [...signals.insecureRequests].slice(0, 10);
    add({
      ruleId: "mixed-content",
      category: "https",
      impact: urls.some((u) => /\.js(\?|$)/i.test(u)) ? "critical" : "serious",
      title: "Secure page loads insecure (http://) files",
      description: "Browsers block or warn about these files, so parts of the page may break, and the padlock can show as not secure.",
      nodes: urls.length
        ? urls.map((u) => evidence(u, `GET ${u}`))
        : signals.mixedContentWarnings.slice(0, 5).map((w) => evidence("Console", w)),
    });
  }

  // ---- Cookies set by this site ----
  const host = url.hostname.replace(/^www\./, "");
  const cookies = (await context.cookies()).filter((c) => c.domain.replace(/^\./, "").replace(/^www\./, "").endsWith(host));
  const badCookies = cookies.filter((c) => {
    const sessionLike = /sess|auth|token|sid|login|jwt/i.test(c.name);
    return (https && !c.secure) || (sessionLike && !c.httpOnly) || (c.sameSite === "None" && !c.secure);
  });
  if (badCookies.length) {
    add({
      ruleId: "insecure-cookies",
      category: "cookies",
      impact: badCookies.some((c) => /sess|auth|token|sid|login|jwt/i.test(c.name) && !c.httpOnly) ? "serious" : "moderate",
      title: "Cookies are missing security flags",
      description: "Cookies without Secure can leak over plain HTTP; login cookies without HttpOnly can be stolen by injected scripts.",
      helpUrl: `${MDN}Set-Cookie`,
      nodes: badCookies.slice(0, 10).map((c) =>
        evidence(
          c.name,
          `${c.name}: Secure=${c.secure ? "yes" : "NO"}, HttpOnly=${c.httpOnly ? "yes" : "NO"}, SameSite=${c.sameSite}`,
        ),
      ),
    });
  }

  // ---- Page-level: libraries, CMS version, insecure forms ----
  const info = await page.evaluate(() => {
    const w = window as unknown as {
      jQuery?: { fn?: { jquery?: string } };
      angular?: { version?: { full?: string } };
    };
    const forms = Array.from(document.querySelectorAll("form"));
    return {
      jquery: w.jQuery?.fn?.jquery,
      angular: w.angular?.version?.full,
      generator: document.querySelector('meta[name="generator"]')?.getAttribute("content") ?? undefined,
      insecureForms: forms
        .filter((f) => (f.getAttribute("action") ?? "").startsWith("http:"))
        .map((f) => f.outerHTML.slice(0, 200)),
      passwordOnHttp: location.protocol === "http:" && !!document.querySelector('input[type="password"]'),
    };
  });

  const libs: string[] = [];
  if (info.jquery && versionLessThan(info.jquery, "3.5.0")) libs.push(`jQuery ${info.jquery} (XSS fixes landed in 3.5.0)`);
  if (info.angular) libs.push(`AngularJS ${info.angular} (end of life since Jan 2022, no security fixes)`);
  if (libs.length) {
    add({
      ruleId: "vulnerable-library",
      category: "libraries",
      impact: "serious",
      title: "Outdated JavaScript library with known vulnerabilities",
      description: "Publicly known security bugs exist for these versions.",
      nodes: libs.map((l) => evidence(l.split(" ")[0], l)),
    });
  }
  if (info.generator && /\d/.test(info.generator)) {
    add({
      ruleId: "cms-version-exposed",
      category: "info-leak",
      impact: "minor",
      title: "CMS version is shown in the page",
      description: "Bots scan for exact CMS versions to target known exploits. Hide it and keep the CMS updated.",
      nodes: [evidence('meta[name="generator"]', `<meta name="generator" content="${info.generator}">`)],
    });
  }
  if (info.passwordOnHttp || info.insecureForms.length) {
    add({
      ruleId: "insecure-form",
      category: "forms-security",
      impact: info.passwordOnHttp ? "critical" : "serious",
      title: info.passwordOnHttp ? "Password field on an insecure page" : "Form sends data over plain HTTP",
      description: "Anything typed here, including passwords and personal details, can be read in transit.",
      nodes: info.insecureForms.length
        ? info.insecureForms.map((html) => evidence("form", html))
        : [evidence("input[type=password]", pageUrl)],
    });
  }
  return out;
}

/** Site-level checks, once per scan: certificate expiry and http → https redirect. */
export async function siteSecurity(startUrl: string): Promise<RawIssue[]> {
  const url = new URL(startUrl);
  const out: RawIssue[] = [];

  if (url.protocol === "https:") {
    const daysLeft = await certificateDaysLeft(url.hostname, Number(url.port) || 443).catch(() => null);
    if (daysLeft !== null && daysLeft < 21) {
      out.push(
        finding({
          ruleId: "certificate-expiring",
          domain: "security",
          category: "https",
          impact: daysLeft < 7 ? "critical" : "serious",
          title: `SSL certificate expires in ${daysLeft} day${daysLeft === 1 ? "" : "s"}`,
          description: "When it expires, every visitor sees a full-screen security warning and most will leave.",
          pageUrl: startUrl,
          nodes: [evidence(url.hostname, `Certificate valid for ${daysLeft} more days`)],
        }),
      );
    }

    // Does the plain http:// address redirect to https://?
    try {
      const res = await fetch(`http://${url.host}/`, { redirect: "manual", signal: AbortSignal.timeout(6000) });
      const location = res.headers.get("location") ?? "";
      if (res.status < 300 || res.status >= 400 || !location.startsWith("https:")) {
        out.push(
          finding({
            ruleId: "no-https-redirect",
            domain: "security",
            category: "https",
            impact: "serious",
            title: "http:// version does not redirect to HTTPS",
            description: "Visitors who type the address without https:// stay on an insecure connection.",
            pageUrl: startUrl,
            nodes: [evidence(`http://${url.host}/`, `HTTP ${res.status}${location ? ` → ${location}` : ""}`)],
          }),
        );
      }
    } catch {
      /* port 80 closed or unreachable: nothing insecure is being served */
    }
  }
  return out;
}

function certificateDaysLeft(host: string, port: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const socket = tls.connect({ host, port, servername: host, timeout: 6000 }, () => {
      const cert = socket.getPeerCertificate();
      socket.end();
      if (!cert?.valid_to) return reject(new Error("no certificate"));
      resolve(Math.floor((Date.parse(cert.valid_to) - Date.now()) / 86_400_000));
    });
    socket.on("error", reject);
    socket.on("timeout", () => {
      socket.destroy();
      reject(new Error("timeout"));
    });
  });
}

function versionLessThan(a: string, b: string): boolean {
  const pa = a.split(".").map((n) => parseInt(n, 10) || 0);
  const pb = b.split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) < (pb[i] ?? 0);
  return false;
}
