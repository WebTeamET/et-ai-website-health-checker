// Guards against SSRF: the scanner loads any URL a visitor types, so it must
// never be pointed at our own server, cloud metadata or a private network.
// Used by the API (before queuing) and by the worker (on every browser request,
// which also covers redirects).
//
// Known gap: DNS rebinding (a host that resolves public on check, private on
// load). Run the worker in an isolated network/container in production.
import { lookup } from "node:dns/promises";
import net from "node:net";

export class UnsafeUrlError extends Error {}

/** Normalise user input into an http(s) URL, or throw a friendly error. */
export function normaliseUrl(input: string): URL {
  let raw = input.trim();
  if (!raw) throw new UnsafeUrlError("Enter a website address.");
  // Reject other schemes (ftp:, file:, javascript:) before defaulting to https.
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(raw)?.[1]?.toLowerCase();
  if (scheme && !["http", "https"].includes(scheme) && !/^[^/]+:\d+/.test(raw)) {
    throw new UnsafeUrlError("Only http and https addresses can be scanned.");
  }
  if (!/^https?:\/\//i.test(raw)) raw = `https://${raw}`;

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new UnsafeUrlError("That doesn't look like a valid web address.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new UnsafeUrlError("Only http and https addresses can be scanned.");
  }
  if (url.username || url.password) {
    throw new UnsafeUrlError("Addresses with login details can't be scanned.");
  }
  if (!url.hostname.includes(".") && !allowPrivate()) {
    throw new UnsafeUrlError("Enter a full public domain, such as example.com.");
  }
  url.hash = "";
  return url;
}

function allowPrivate(): boolean {
  // Local development only: lets you scan http://localhost sites.
  return process.env.ALLOW_PRIVATE_HOSTS === "true";
}

export function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b, c] = ip.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) || // carrier-grade NAT
      (a === 169 && b === 254) || // link-local, cloud metadata
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0 && (c === 0 || c === 2)) || // IETF protocol assignments, TEST-NET-1
      (a === 198 && b === 51 && c === 100) || // TEST-NET-2
      (a === 203 && b === 0 && c === 113) || // TEST-NET-3
      (a === 198 && (b === 18 || b === 19)) || // benchmarking
      a >= 224 // multicast + reserved
    );
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === "::" || lower === "::1") return true;
    if (lower.startsWith("::ffff:")) return isPrivateIp(lower.slice(7)); // IPv4-mapped
    // fc/fd unique-local, fe8–feb link-local, ff multicast; 64:ff9b NAT64 and 2002 6to4
    // embed an IPv4 address that could be private, so they're refused outright.
    return /^(fc|fd|fe8|fe9|fea|feb|ff|64:ff9b:|2002:)/.test(lower);
  }
  return true; // unknown format: treat as unsafe
}

const hostCache = new Map<string, { safe: boolean; at: number }>();
const CACHE_MS = 60_000;

/** Resolve the hostname and confirm every address is public. */
export async function isHostSafe(hostname: string): Promise<boolean> {
  if (allowPrivate()) return true;
  const host = hostname.replace(/^\[|\]$/g, "");
  const cached = hostCache.get(host);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.safe;

  let safe: boolean;
  if (net.isIP(host)) {
    safe = !isPrivateIp(host);
  } else if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    safe = false;
  } else {
    try {
      const addrs = await lookup(host, { all: true });
      safe = addrs.length > 0 && addrs.every((a) => !isPrivateIp(a.address));
    } catch {
      safe = false;
    }
  }
  hostCache.set(host, { safe, at: Date.now() });
  return safe;
}

export async function assertSafeUrl(input: string): Promise<URL> {
  const url = normaliseUrl(input);
  if (!(await isHostSafe(url.hostname))) {
    throw new UnsafeUrlError("We couldn't reach that address, or it points to a private network.");
  }
  return url;
}

const UA = "EncircleAccessCheck/1.0 (+https://www.encircletechnologies.com)";

/**
 * GET a public URL from the web app (not the worker), following up to 4 redirects,
 * each checked against private networks. Returns null if any hop is unsafe.
 */
export async function safeFetch(url: string, timeoutMs = 10_000): Promise<Response | null> {
  let current = url;
  for (let hop = 0; hop < 5; hop++) {
    const u = new URL(current);
    if (!/^https?:$/.test(u.protocol) || !(await isHostSafe(u.hostname))) return null;
    const res = await fetch(current, { redirect: "manual", headers: { "user-agent": UA }, signal: AbortSignal.timeout(timeoutMs) });
    const loc = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && loc) {
      current = new URL(loc, current).toString();
      continue;
    }
    return res;
  }
  return null;
}

/** Read at most `maxBytes` of a response body as text, so a huge page can't exhaust memory. */
export async function readCapped(res: Response, maxBytes = 1_000_000): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size < maxBytes) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.byteLength;
  }
  await reader.cancel().catch(() => undefined);
  return new TextDecoder().decode(Buffer.concat(chunks).subarray(0, maxBytes));
}
