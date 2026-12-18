// Opens full reports for this browser once the visitor has answered the questions.
// The email usually comes from the popup during the scan, so it isn't asked for twice.
// It isn't checked with a code (that step was removed to keep this short).
import { NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { getLead, getScan, getVisitor, grantAccess, linkVisitor, saveLead } from "@/lib/store";
import { ensureOwner, isOwner } from "@/lib/owner";
import { accessNotifyEmail, appUrl, EMAIL_RE, EMAILS_PER_HOUR, sendEmail } from "@/lib/email";
import { addScanId } from "@/lib/contact";
import { readAnswers } from "@/lib/lead-questions";
import { clientIp, rateLimited } from "@/lib/rate-limit";
import { repairSummary } from "@/lib/repair";
import { overallHealth } from "@/lib/scoring";
import type { Lead } from "@/lib/types";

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
  const name = String(body?.name ?? "").trim().slice(0, 80) || known?.name;
  if (!name) return Response.json({ needName: true, error: "Enter your name." }, { status: 400 });
  const typed = String(body?.email ?? "").trim().toLowerCase();
  const email = typed || known?.email;
  if (!email) return Response.json({ needEmail: true, error: "Enter your email." }, { status: 400 });
  if (!EMAIL_RE.test(email) || email.length > 200) return Response.json({ error: "Enter a valid email address." }, { status: 400 });
  if (rateLimited(`access:${clientIp(req.headers)}`, 1, 20)) {
    return Response.json({ error: "Too many requests. Please try again in an hour." }, { status: 429 });
  }

  const lead: Lead = {
    ...known,
    id: known?.id ?? randomUUID(),
    createdAt: known?.createdAt ?? new Date().toISOString(),
    kind: "access",
    email,
    name,
    phone: String(body?.phone ?? "").trim().slice(0, 40) || known?.phone,
    answers,
    // Asked on the same screen as the email, so it belongs to whichever email was used.
    contactOk: typed ? body?.contactOk === true : known?.contactOk === true,
    watch: known?.watch ?? false,
    scanId: scan.id,
    scanIds: isOwner(scan.owners, owner) ? addScanId(known?.scanIds, scan.id) : known?.scanIds,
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
  return Response.json({ ok: true });
}
