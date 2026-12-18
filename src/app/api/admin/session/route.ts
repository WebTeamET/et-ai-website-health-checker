// Sign in to and out of the Leads page.
import { NextRequest } from "next/server";
import { endAdminSession, passwordMatches, startAdminSession } from "@/lib/admin";
import { forgetOwner } from "@/lib/owner";
import { clientIp, rateLimited } from "@/lib/rate-limit";

export async function POST(req: NextRequest) {
  // Per visitor, plus a total in case someone tries from many addresses.
  if (rateLimited(`admin:${clientIp(req.headers)}`, 1, 10) || rateLimited("admin:all", 1, 60)) {
    return Response.json({ error: "Too many tries. Please wait an hour." }, { status: 429 });
  }
  const body = await req.json().catch(() => null);
  if (!passwordMatches(String(body?.password ?? ""))) return Response.json({ error: "That password isn't right." }, { status: 401 });
  await startAdminSession();
  // Start as a new visitor, so an earlier email in this browser doesn't skip the email popup
  // if this session runs out without anyone clicking Sign out.
  await forgetOwner();
  return Response.json({ ok: true });
}

export async function DELETE() {
  await endAdminSession();
  // The visitor cookie can have full-report access of its own (if the questions were answered
  // in this browser before), so without this reports would stay open after signing out.
  await forgetOwner();
  return Response.json({ ok: true });
}
