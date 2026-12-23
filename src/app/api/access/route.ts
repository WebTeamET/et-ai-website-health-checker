// Opens full reports for this browser once the visitor has answered the questions.
// Returning visitors aren't asked for their email twice.
// It isn't checked with a code (that step was removed to keep this short).
import { NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { getLead, getScan, getVisitor, grantAccess, linkVisitor, saveLead } from "@/lib/store";
import { ensureOwner, isOwner } from "@/lib/owner";
import { accessNotifyEmail, appUrl, EMAIL_RE, EMAILS_PER_HOUR, sendEmail } from "@/lib/email";
import { addScanId, readContact, saveContact } from "@/lib/contact";
import { detailsPending } from "@/lib/access";
import { runScansInBackground } from "@/lib/run-scans";
import { readAnswers } from "@/lib/lead-questions";
import { clientIp, rateLimited } from "@/lib/rate-limit";
import { repairSummary } from "@/lib/repair";
import { overallHealth } from "@/lib/scoring";
import type { Lead } from "@/lib/types";

export const maxDuration = 300; // background work runs after the response

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const answers = readAnswers(body?.answers);
  if (!answers) return Response.json({ error: "Please answer all the questions." }, { status: 400 });
  const scan = await getScan(String(body?.scanId ?? ""));
  if (!scan) return Response.json({ error: "Scan not found." }, { status: 404 });

  const owner = await ensureOwner();
  // Only this browser's own lead is ever updated: typing someone else's address must not
  // change what we know about them.
  const visitor = await getVisitor(owner);
  const known = visitor ? await getLead(visitor.leadId) : null;
  let name = String(body?.name ?? "").trim().slice(0, 80) || known?.name;
  if (!name) return Response.json({ needName: true, error: "Enter your name." }, { status: 400 });
  const typed = String(body?.email ?? "").trim().toLowerCase();
  const email = typed || known?.email;
  if (!email) return Response.json({ needEmail: true, error: "Enter your email." }, { status: 400 });
  if (!EMAIL_RE.test(email) || email.length > 200) return Response.json({ error: "Enter a valid email address." }, { status: 400 });
  const ip = clientIp(req.headers);
  if (rateLimited(`access:${ip}`, 1, 20)) {
    return Response.json({ error: "Too many requests. Please try again in an hour." }, { status: 429 });
  }
  // Asked on the same screen as the email, so it belongs to whichever email was used.
  const contactOk = typed ? body?.contactOk === true : known?.contactOk === true;

  // First time they give details for their own scan: save them as the lead for it, which also
  // emails them the result and tells the team.
  let base = known;
  if (isOwner(scan.owners, owner) && (await detailsPending(owner))(scan)) {
    const contact = readContact({ name, email, company: known?.company, contactOk });
    if (typeof contact === "string") return Response.json({ error: contact }, { status: 400 });
    base = await saveContact(owner, scan, contact, ip);
    name = contact.name; // cleaned, as it goes into an email
  }

  const lead: Lead = {
    ...base,
    id: base?.id ?? randomUUID(),
    createdAt: base?.createdAt ?? new Date().toISOString(),
    kind: "access",
    email,
    name,
    phone: String(body?.phone ?? "").trim().slice(0, 40) || base?.phone,
    answers,
    contactOk,
    watch: base?.watch ?? false,
    scanId: scan.id,
    scanIds: isOwner(scan.owners, owner) ? addScanId(base?.scanIds, scan.id) : base?.scanIds,
    site: scan.site,
    health: scan.summary ? overallHealth(scan) : undefined,
    top: repairSummary(scan).top,
  };
  await saveLead(lead);
  await linkVisitor(owner, lead.id);
  await grantAccess(owner);

  const to = process.env.LEAD_NOTIFY_EMAIL;
  if (to && scan.summary && !rateLimited("email:all", 1, EMAILS_PER_HOUR)) {
    // The lead is already saved, so a failed alert must not block the visitor.
    await sendEmail({ ...accessNotifyEmail(scan, appUrl(req.nextUrl.origin), lead), to }).catch((err) => console.error("[access] Lead alert failed", err));
  }
  runScansInBackground(); // on Vercel, this sends the result email and team alert
  return Response.json({ ok: true });
}
