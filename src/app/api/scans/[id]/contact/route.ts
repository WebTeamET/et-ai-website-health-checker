// The details asked for to open a full report (guided version, or a shared report).
import { NextRequest } from "next/server";
import { getScan } from "@/lib/store";
import { detailsPending } from "@/lib/access";
import { readContact, saveContact } from "@/lib/contact";
import { appUrl, EMAILS_PER_HOUR, leadNotifyEmail, sendEmail } from "@/lib/email";
import { currentOwner, ensureOwner, isOwner } from "@/lib/owner";
import { clientIp, rateLimited } from "@/lib/rate-limit";
import { runScansInBackground } from "@/lib/run-scans";

export const maxDuration = 300; // background work runs after the response

export async function POST(req: NextRequest, ctx: RouteContext<"/api/scans/[id]/contact">) {
  const { id } = await ctx.params;
  const contact = readContact(await req.json().catch(() => null));
  if (typeof contact === "string") return Response.json({ error: contact }, { status: 400 });
  const ip = clientIp(req.headers);

  const scan = await getScan(id);
  if (!scan) return Response.json({ error: "Scan not found." }, { status: 404 });
  const owner = await currentOwner();
  if (owner && isOwner(scan.owners, owner)) {
    if ((await detailsPending(owner))(scan)) {
      await saveContact(owner, scan, contact, ip);
      runScansInBackground(); // on Vercel, this sends the result email and team alert
    }
    return Response.json({ ok: true });
  }

  // Someone else's report, opened from a link.
  if (rateLimited(`contact:${ip}`, 1, 20)) return Response.json({ error: "Too many requests. Please try again in an hour." }, { status: 429 });
  const lead = await saveContact(await ensureOwner(), scan, contact, ip, true);
  const to = process.env.LEAD_NOTIFY_EMAIL;
  if (to && scan.summary && !rateLimited("email:all", 1, EMAILS_PER_HOUR)) {
    // The lead is already saved, so a failed alert must not block the visitor.
    await sendEmail({ ...leadNotifyEmail(scan, appUrl(req.nextUrl.origin), lead), to }).catch((err) => console.error("[contact] Lead alert failed", err));
  }
  return Response.json({ ok: true });
}
