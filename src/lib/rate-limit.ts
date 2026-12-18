// Simple in-memory limits. Reset on restart and per-instance; replace with
// Redis/Supabase once accounts exist or the app runs on more than one server.
import { isAdmin } from "./admin";

const HOUR = 60 * 60 * 1000;
const SCANS_PER_HOUR = Number(process.env.SCANS_PER_HOUR ?? 10);
const hits = new Map<string, number[]>();
let lastSweep = Date.now();

/**
 * `key` can be prefixed (e.g. "email:1.2.3.4") to give an action its own budget.
 * Returns true when the request should be refused.
 */
export function rateLimited(key: string, cost: number, limit: number, windowMs = HOUR): boolean {
  const now = Date.now();
  sweep(now);
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length + cost > limit) {
    hits.set(key, recent);
    return true;
  }
  for (let i = 0; i < cost; i++) recent.push(now);
  hits.set(key, recent);
  return false;
}

/** Drop keys with no recent hits so the map can't grow forever. Longest window used is a day. */
function sweep(now: number) {
  if (now - lastSweep < 10 * 60 * 1000) return;
  lastSweep = now;
  for (const [key, times] of hits) if (!times.some((t) => now - t < 24 * HOUR)) hits.delete(key);
}

/**
 * Scans cost server time, so each visitor gets a few per hour (a competitor counts as one).
 * No limit for signed-in staff, or on a developer's own computer.
 */
export async function scanLimited(headers: Headers, cost: number): Promise<Response | null> {
  if (process.env.NODE_ENV === "development" || (await isAdmin())) return null;
  if (!rateLimited(clientIp(headers), cost, SCANS_PER_HOUR)) return null;
  return Response.json({ error: `You can check up to ${SCANS_PER_HOUR} websites an hour, including competitors. Please try again in an hour.` }, { status: 429 });
}

// How many proxies in front of the app add themselves to X-Forwarded-For.
//   1 (default): one load balancer / Vercel / nginx with proxy_add_x_forwarded_for
//   2: e.g. Cloudflare → nginx → app
// The visitor can put anything at the START of the header, so we count from the
// END: the entry our nearest trusted proxy saw is the real client address.
const PROXY_HOPS = Math.max(0, Number(process.env.TRUSTED_PROXY_HOPS ?? 1));

export function clientIp(headers: Headers): string {
  // Behind Cloudflare, its header is set by Cloudflare itself and can't be forged
  // (only enable this when the origin accepts traffic from Cloudflare only).
  if (process.env.TRUST_CF_CONNECTING_IP === "true") {
    const cf = headers.get("cf-connecting-ip")?.trim();
    if (cf) return cf;
  }
  if (PROXY_HOPS === 0) return "direct"; // no proxy: the header is fully client-controlled, so ignore it
  const chain = (headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return chain[Math.max(0, chain.length - PROXY_HOPS)] || "local";
}
