// Change a lead's status or follow-up date, or delete it (for example when someone asks us to). Team only.
import { NextRequest } from "next/server";
import { deleteLead, getLead, saveLead } from "@/lib/store";
import { isAdmin } from "@/lib/admin";
import { LEAD_STATUSES } from "@/lib/types";

export async function PATCH(req: NextRequest, ctx: RouteContext<"/api/leads/[id]">) {
  if (!(await isAdmin())) return Response.json({ error: "Please sign in again." }, { status: 401 });
  const lead = await getLead((await ctx.params).id);
  if (!lead) return Response.json({ error: "Lead not found." }, { status: 404 });
  const body = await req.json().catch(() => null);
  if (body?.status !== undefined) {
    const status = LEAD_STATUSES.find((s) => s === body.status);
    if (!status) return Response.json({ error: "Unknown status." }, { status: 400 });
    lead.status = status;
  }
  if (body?.followUpOn !== undefined) {
    const day = String(body.followUpOn);
    // Empty clears the date.
    if (day && (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day)))) return Response.json({ error: "Enter a valid date." }, { status: 400 });
    lead.followUpOn = day || undefined;
  }
  await saveLead(lead);
  return Response.json({ ok: true });
}

export async function DELETE(_req: NextRequest, ctx: RouteContext<"/api/leads/[id]">) {
  if (!(await isAdmin())) return Response.json({ error: "Please sign in again." }, { status: 401 });
  await deleteLead((await ctx.params).id);
  return Response.json({ ok: true });
}
