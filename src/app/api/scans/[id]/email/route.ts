// "Email me this report": sends the report link to the visitor, tells Encircle
// about the lead, and (optionally) signs the visitor up for monthly re-scans.
import { NextRequest } from "next/server";
import { randomBytes, randomUUID } from "node:crypto";
import { hasAccess, lockedResponse } from "@/lib/access";
import { getScan, getSite, saveLead, saveSite, upsertSite } from "@/lib/store";
import { appUrl, EMAIL_RE, EMAILS_PER_HOUR, emailConfigured, leadNotifyEmail, reportEmail, sendEmail } from "@/lib/email";
import { clientIp, rateLimited } from "@/lib/rate-limit";

const DAY = 24 * 60 * 60 * 1000;

export async function POST(req: NextRequest, ctx: RouteContext<"/api/scans/[id]/email">) {
  const { id } = await ctx.params;
  if (!(await hasAccess(id))) return lockedResponse();
  if (rateLimited(`email:${clientIp(req.headers)}`, 1, 5)) {
    return Response.json({ error: "Too many requests. Please try again in an hour." }, { status: 429 });
  }
  const scan = await getScan(id);
  if (!scan || scan.status !== "done" || !scan.summary) return Response.json({ error: "Scan not found." }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  const email = String(body.email ?? "").trim().toLowerCase();
  const name = String(body.name ?? "").trim().slice(0, 80) || undefined;
  if (!EMAIL_RE.test(email) || email.length > 200) return Response.json({ error: "Enter a valid email address." }, { status: 400 });
  // Anyone can type any address, so cap what one inbox can receive, and the total.
  if (rateLimited(`email-to:${email}`, 1, 3, DAY)) {
    return Response.json({ error: "This address has already been sent several reports today. Please try again tomorrow." }, { status: 429 });
  }
  if (rateLimited("email:all", 1, EMAILS_PER_HOUR)) {
    return Response.json({ error: "We're sending a lot of emails right now. Please try again later." }, { status: 429 });
  }
  const watch = body.watch === true;
  const contactOk = body.contactOk === true;

  const base = appUrl(req.nextUrl.origin);
  let confirm: string | undefined;
  let alreadyWatching = false;

  if (watch) {
    // Monthly re-scans of this site, emailed to everyone watching it. The person must
    // confirm from their inbox first, so nobody can sign someone else up.
    const site =
      (await getSite(scan.site)) ??
      (await upsertSite({ site: scan.site, url: scan.url, mode: scan.mode, maxPages: scan.maxPages, viewports: scan.viewports }));
    site.watchers ??= [];
    let watcher = site.watchers.find((w) => w.email === email);
    if (!watcher) {
      watcher = { email, token: randomBytes(18).toString("hex"), since: new Date().toISOString(), confirmed: false };
      site.watchers.push(watcher);
      await saveSite(site);
    }
    alreadyWatching = watcher.confirmed !== false;
    // Monthly re-scans are switched on when the person confirms (see /api/watch).
    if (!alreadyWatching) confirm = `${base}/api/watch?site=${encodeURIComponent(site.site)}&token=${watcher.token}&action=confirm`;
  }

  await saveLead({ id: randomUUID(), kind: "report", email, name, contactOk, watch, scanId: scan.id, site: scan.site, createdAt: new Date().toISOString() });

  try {
    const mail = reportEmail(scan, base, { name, watch, confirm, alreadyWatching });
    const { sent } = await sendEmail({ ...mail, to: email });
    const notify = process.env.LEAD_NOTIFY_EMAIL;
    if (notify) await sendEmail({ ...leadNotifyEmail(scan, base, { email, name, contactOk, watch }), to: notify }).catch(() => undefined);
    // watching = confirmed already; pendingConfirm = we sent a confirm link.
    return Response.json({ sent, watching: watch && alreadyWatching, pendingConfirm: !!confirm, configured: emailConfigured() });
  } catch (err) {
    console.error("[email] send failed", err);
    return Response.json({ error: "We couldn't send the email right now. Please try again later." }, { status: 502 });
  }
}
