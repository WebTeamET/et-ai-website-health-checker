// Confirm or stop monthly re-scan emails (links in every report / alert email).
//
// GET only shows a page with a button; the change happens on POST. Email security
// scanners open links automatically, and a GET that changed something would
// confirm or unsubscribe people without them ever clicking.
import { NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { getSite, saveSite } from "@/lib/store";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const page = (title: string, text: string, form = "") =>
  new Response(
    `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<body style="font-family:-apple-system,Segoe UI,sans-serif;background:#f5f6f8;display:grid;place-items:center;min-height:90vh;margin:0">
<main style="background:#fff;border-radius:16px;padding:32px;max-width:420px;text-align:center"><h1 style="font-size:22px">${esc(title)}</h1><p style="color:#5f6670">${esc(text)}</p>${form}</main>`,
    { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
  );

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

async function find(siteName: string, token: string) {
  const site = await getSite(siteName);
  const watcher = site?.watchers?.find((w) => same(w.token, token));
  return site && watcher ? { site, watcher } : null;
}

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const siteName = q.get("site") ?? "";
  const token = q.get("token") ?? "";
  const confirm = q.get("action") === "confirm";
  const found = await find(siteName, token);
  if (!found) return page("Link not valid", "This link has expired or was already used.");

  const button = (label: string) =>
    `<form method="post"><input type="hidden" name="site" value="${esc(siteName)}"><input type="hidden" name="token" value="${esc(token)}"><input type="hidden" name="action" value="${confirm ? "confirm" : "unsubscribe"}"><button style="background:#f0b429;border:0;border-radius:10px;padding:12px 22px;font-weight:600;font-size:16px;cursor:pointer">${label}</button></form>`;
  return confirm
    ? page("Confirm monthly emails", `We'll re-scan ${found.site.site} every month and email you what changed.`, button("Yes, send me monthly emails"))
    : page("Stop monthly emails?", `You won't get monthly emails about ${found.site.site} any more.`, button("Unsubscribe"));
}

export async function POST(req: NextRequest) {
  const form = await req.formData().catch(() => null);
  const siteName = String(form?.get("site") ?? "");
  const token = String(form?.get("token") ?? "");
  const found = await find(siteName, token);
  if (!found) return page("Link not valid", "This link has expired or was already used.");
  const { site, watcher } = found;

  if (form?.get("action") === "confirm") {
    watcher.confirmed = true;
    if (site.schedule === "off") {
      site.schedule = "monthly";
      site.lastScheduledAt = new Date().toISOString(); // first re-scan a month from now
    }
    await saveSite(site);
    return page("You're signed up", `We'll re-scan ${site.site} every month and email you what changed. Every email has an unsubscribe link.`);
  }

  site.watchers = site.watchers!.filter((w) => w !== watcher);
  // Nobody left watching: stop the monthly re-scans that watching switched on.
  if (!site.watchers.some((w) => w.confirmed !== false) && site.schedule === "monthly") site.schedule = "off";
  await saveSite(site);
  return page("You're unsubscribed", `You won't get monthly emails about ${site.site} any more.`);
}
