// Read-only Google Analytics 4 and Search Console data through a service account.
//
// How access works: the client adds our service account's email as a *Viewer* in
// GA4 (Admin → Property access management) and as a *Restricted* user in Search
// Console (Settings → Users and permissions). We never see their password, can't
// change anything, and they can remove access at any time.
//
// Credentials: GOOGLE_SERVICE_ACCOUNT_JSON (the key file's JSON, raw or base64) or
// GOOGLE_SERVICE_ACCOUNT_FILE (a path). Keep the key out of git: anyone holding it
// can read every connected client's analytics.
//
// No Google SDK: a signed JWT is exchanged for a short-lived token (RFC 7523),
// then plain fetch calls. Scopes are read-only.
import { createSign } from "node:crypto";
import { readFileSync } from "node:fs";
import { normalisePath } from "./imports";
import type { DataImport, PageMetrics } from "./types";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPES = [
  "https://www.googleapis.com/auth/analytics.readonly",
  "https://www.googleapis.com/auth/webmasters.readonly",
].join(" ");
const DAYS = 28;

export class GoogleError extends Error {
  constructor(
    public code: "not-configured" | "auth" | "no-access" | "mismatch" | "quota" | "failed",
    message: string,
  ) {
    super(message);
  }
}

// ---------------------------------------------------------------- credentials
interface ServiceAccount {
  client_email: string;
  private_key: string;
}
let cachedAccount: ServiceAccount | null | undefined;

function serviceAccount(): ServiceAccount | null {
  if (cachedAccount !== undefined) return cachedAccount;
  try {
    const raw =
      process.env.GOOGLE_SERVICE_ACCOUNT_JSON ||
      (process.env.GOOGLE_SERVICE_ACCOUNT_FILE ? readFileSync(process.env.GOOGLE_SERVICE_ACCOUNT_FILE, "utf8") : "");
    const text = raw.trim().startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
    const json = JSON.parse(text);
    cachedAccount = json.client_email && json.private_key ? { client_email: json.client_email, private_key: json.private_key } : null;
  } catch {
    cachedAccount = null;
  }
  return cachedAccount;
}

/** The email clients add as a Viewer. Undefined when Google isn't set up on this server. */
export const serviceAccountEmail = () => serviceAccount()?.client_email;

let token: { value: string; expires: number } | null = null;

async function accessToken(): Promise<string> {
  if (token && Date.now() < token.expires - 60_000) return token.value;
  const sa = serviceAccount();
  if (!sa) throw new GoogleError("not-configured", "Google connections aren't switched on for this server yet.");

  const now = Math.floor(Date.now() / 1000);
  const part = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const unsigned = `${part({ alg: "RS256", typ: "JWT" })}.${part({ iss: sa.client_email, scope: SCOPES, aud: TOKEN_URL, iat: now, exp: now + 3600 })}`;
  const signature = createSign("RSA-SHA256").update(unsigned).sign(sa.private_key).toString("base64url");

  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${signature}` }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    console.error("[google] token exchange failed", res.status, await res.text().catch(() => ""));
    {
    console.error("[google] Service account sign-in failed", res.status);
    throw new GoogleError("auth", "We couldn't connect to Google. Please try again later.");
  }
  }
  const json = (await res.json()) as { access_token: string; expires_in: number };
  token = { value: json.access_token, expires: Date.now() + json.expires_in * 1000 };
  return token.value;
}

async function call<T>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method: body ? "POST" : "GET",
    headers: { authorization: `Bearer ${await accessToken()}`, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30_000),
  });
  if (res.ok) return (await res.json()) as T;
  const detail = await res.text().catch(() => "");
  if (res.status === 403 || res.status === 404) {
    throw new GoogleError("no-access", `We don't have access yet. Add ${serviceAccountEmail()} as a Viewer, then try again.`);
  }
  if (res.status === 429) throw new GoogleError("quota", "Google's usage limit was reached. Please try again in a few minutes.");
  console.error("[google] request failed", res.status, url, detail.slice(0, 500));
  throw new GoogleError("failed", "Google returned an error. Please try again later.");
}

// ---------------------------------------------------------------- helpers
const bare = (host: string) => host.toLowerCase().replace(/^www\./, "");
const isoDay = (d: Date) => d.toISOString().slice(0, 10);
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000);

function hostOf(value: string): string {
  try {
    return bare(new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`).hostname);
  } catch {
    return "";
  }
}

function toRows(byPath: Map<string, Record<string, number>>): PageMetrics[] {
  return [...byPath.entries()].map(([path, metrics]) => ({ path, metrics }));
}

// ---------------------------------------------------------------- Google Analytics 4
/** Property IDs are digits only (Admin → Property settings). Accepts "properties/123" too. */
export function parsePropertyId(input: string): string | null {
  const m = /^(?:properties\/)?(\d{5,15})$/.exec(input.trim());
  return m ? m[1] : null;
}

/**
 * Confirm the property is ours to read and tracks this site. Without the site
 * check, a visitor could pull another site's analytics into their report.
 */
export async function checkGa4Property(propertyId: string, site: string): Promise<void> {
  const r = await call<{ dataStreams?: { webStreamData?: { defaultUri?: string } }[] }>(
    `https://analyticsadmin.googleapis.com/v1beta/properties/${propertyId}/dataStreams`,
  );
  const hosts = (r.dataStreams ?? []).map((s) => hostOf(s.webStreamData?.defaultUri ?? "")).filter(Boolean);
  if (!hosts.includes(bare(site))) {
    throw new GoogleError(
      "mismatch",
      hosts.length
        ? `This GA4 property tracks ${hosts.join(", ")}, not ${site}. Check the property ID.`
        : "This GA4 property has no website data stream.",
    );
  }
}

interface Ga4Report {
  rows?: { dimensionValues: { value: string }[]; metricValues: { value: string }[] }[];
  totals?: { metricValues: { value: string }[] }[];
}

/** Views, sessions and users per page for the last 28 days, for this site's hostname only. */
export async function ga4Report(propertyId: string, site: string): Promise<DataImport> {
  const host = bare(site);
  const metrics = ["screenPageViews", "sessions", "totalUsers"];
  const names = ["views", "sessions", "users"];
  const r = await call<Ga4Report>(`https://analyticsdata.googleapis.com/v1beta/properties/${propertyId}:runReport`, {
    dateRanges: [{ startDate: `${DAYS}daysAgo`, endDate: "yesterday" }],
    dimensions: [{ name: "pagePath" }],
    metrics: metrics.map((name) => ({ name })),
    // Only this site: a property can track several domains.
    dimensionFilter: {
      orGroup: {
        expressions: [host, `www.${host}`].map((value) => ({ filter: { fieldName: "hostName", stringFilter: { matchType: "EXACT", value } } })),
      },
    },
    metricAggregations: ["TOTAL"],
    orderBys: [{ metric: { metricName: "screenPageViews" }, desc: true }],
    limit: 5000,
  });

  const byPath = new Map<string, Record<string, number>>();
  for (const row of r.rows ?? []) {
    const p = normalisePath(row.dimensionValues[0]?.value ?? "/");
    const m = byPath.get(p) ?? {};
    names.forEach((n, i) => (m[n] = (m[n] ?? 0) + Number(row.metricValues[i]?.value ?? 0)));
    byPath.set(p, m);
  }
  // Use Google's own totals: summing users or sessions per page would double-count people.
  const totals = Object.fromEntries(names.map((n, i) => [n, Number(r.totals?.[0]?.metricValues[i]?.value ?? 0)]));
  return {
    source: "ga4",
    fileName: "Google Analytics (connected)",
    importedAt: new Date().toISOString(),
    rows: toRows(byPath),
    columns: names,
    via: "api",
    totals,
    period: `${isoDay(daysAgo(DAYS))} to ${isoDay(daysAgo(1))}`,
  };
}

// ---------------------------------------------------------------- Search Console
/**
 * The Search Console property for this site that we've been given access to.
 * Prefers a Domain property (covers http/https, www and subdomains).
 */
export async function findGscProperty(site: string): Promise<string> {
  const r = await call<{ siteEntry?: { siteUrl: string; permissionLevel: string }[] }>("https://www.googleapis.com/webmasters/v3/sites");
  const usable = (r.siteEntry ?? []).filter((e) => e.permissionLevel !== "siteUnverifiedUser");
  const host = bare(site);
  const domain = usable.find((e) => {
    const d = e.siteUrl.startsWith("sc-domain:") ? e.siteUrl.slice(10).toLowerCase() : "";
    return d && (host === d || host.endsWith(`.${d}`));
  });
  if (domain) return domain.siteUrl;
  const prefix = usable.find((e) => /^https?:\/\//.test(e.siteUrl) && hostOf(e.siteUrl) === host);
  if (prefix) return prefix.siteUrl;
  throw new GoogleError(
    "no-access",
    `Search Console doesn't show ${site} to us yet. Add ${serviceAccountEmail()} as a user (Restricted is enough), then try again.`,
  );
}

interface GscQuery {
  rows?: { keys?: string[]; clicks: number; impressions: number }[];
}

/** Search clicks and impressions per page for 28 days. Search Console data lags ~3 days. */
export async function gscReport(siteUrl: string, site: string): Promise<DataImport> {
  const end = isoDay(daysAgo(3));
  const start = isoDay(daysAgo(3 + DAYS - 1));
  const url = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`;
  const [pages, total] = await Promise.all([
    call<GscQuery>(url, { startDate: start, endDate: end, dimensions: ["page"], type: "web", rowLimit: 5000 }),
    call<GscQuery>(url, { startDate: start, endDate: end, type: "web" }),
  ]);

  const host = bare(site);
  const byPath = new Map<string, Record<string, number>>();
  for (const row of pages.rows ?? []) {
    const page = row.keys?.[0] ?? "";
    if (hostOf(page) !== host) continue; // a Domain property also covers other subdomains
    const p = normalisePath(page);
    const m = byPath.get(p) ?? {};
    m.clicks = (m.clicks ?? 0) + row.clicks;
    m.impressions = (m.impressions ?? 0) + row.impressions;
    byPath.set(p, m);
  }
  return {
    source: "gsc",
    fileName: "Search Console (connected)",
    importedAt: new Date().toISOString(),
    rows: toRows(byPath),
    columns: ["clicks", "impressions"],
    via: "api",
    totals: { clicks: total.rows?.[0]?.clicks ?? 0, impressions: total.rows?.[0]?.impressions ?? 0 },
    period: `${start} to ${end}`,
  };
}
