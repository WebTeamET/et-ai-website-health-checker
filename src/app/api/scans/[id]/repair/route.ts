// "Get a repair plan": saves the request with its scan, then tells Encircle.
// The lead is saved first, so a request is never lost if the email fails.
import { NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { getScan, saveLead } from "@/lib/store";
import { appUrl, EMAIL_RE, EMAILS_PER_HOUR, repairNotifyEmail, sendEmail } from "@/lib/email";
import { clientIp, rateLimited } from "@/lib/rate-limit";
import { repairSummary } from "@/lib/repair";
import type { Lead } from "@/lib/types";

export async function POST(req: NextRequest, ctx: RouteContext<"/api/scans/[id]/repair">) {
  const { id } = await ctx.params;
  const body = await req.json().catch(() => null);
  const email = String(body?.email ?? "").trim().toLowerCase();
  const name = String(body?.name ?? "").trim().slice(0, 80);
  const phone = String(body?.phone ?? "").trim().slice(0, 40) || undefined;
  const message = String(body?.message ?? "").trim().slice(0, 2000) || undefined;
  if (!name) return Response.json({ error: "Enter your name." }, { status: 400 });
  if (!EMAIL_RE.test(email) || email.length > 200) return Response.json({ error: "Enter a valid email address." }, { status: 400 });

  // Counted after validation, so typos don't use up a visitor's attempts.
  if (rateLimited(`repair:${clientIp(req.headers)}`, 1, 5)) {
    return Response.json({ error: "Too many requests. Please try again in an hour." }, { status: 429 });
  }
  const scan = await getScan(id);
  if (!scan || scan.status !== "done" || !scan.summary) return Response.json({ error: "Scan not found." }, { status: 404 });

  const lead: Lead = {
    id: randomUUID(),
    kind: "repair",
    email,
    name,
    phone,
    message,
    contactOk: true, // sending this form is the request to be contacted
    watch: false,
    scanId: scan.id,
    site: scan.site,
    createdAt: new Date().toISOString(),
  };
  await saveLead(lead);

  // `notified` is false when no email went out, so the page can offer another way to reach us.
  let notified = false;
  const to = process.env.LEAD_NOTIFY_EMAIL;
  if (!to) console.warn("[repair] Lead saved, but LEAD_NOTIFY_EMAIL is not set, so nobody was emailed.");
  else if (rateLimited("email:all", 1, EMAILS_PER_HOUR)) console.warn("[repair] Lead saved, but the hourly email limit was reached.");
  else {
    try {
      const mail = repairNotifyEmail(scan, appUrl(req.nextUrl.origin), lead, repairSummary(scan));
      notified = (await sendEmail({ ...mail, to })).sent;
    } catch (err) {
      console.error("[repair] Lead saved, but the notification failed", err);
    }
  }
  return Response.json({ notified }, { status: 201 });
}
