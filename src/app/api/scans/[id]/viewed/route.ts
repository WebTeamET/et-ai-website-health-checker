// Notes which report section a visitor opened (see src/lib/interest.ts). Staff aren't recorded.
import { NextRequest } from "next/server";
import { hasAccess, lockedResponse } from "@/lib/access";
import { isAdmin } from "@/lib/admin";
import { isTrackedSection } from "@/lib/interest";
import { currentOwner } from "@/lib/owner";
import { clientIp, rateLimited } from "@/lib/rate-limit";
import { getVisitor, updateLead } from "@/lib/store";

const done = () => new Response(null, { status: 204 });

export async function POST(req: NextRequest, ctx: RouteContext<"/api/scans/[id]/viewed">) {
  const { id } = await ctx.params;
  const section = (await req.json().catch(() => null))?.section;
  if (!isTrackedSection(section)) return Response.json({ error: "Unknown section." }, { status: 400 });
  // Never worth an error for the visitor: over the limit, it just isn't counted.
  if ((await isAdmin()) || rateLimited(`viewed:${clientIp(req.headers)}`, 1, 100)) return done();
  if (!(await hasAccess(id))) return lockedResponse();
  const owner = await currentOwner();
  const visitor = owner && (await getVisitor(owner));
  if (visitor) await updateLead(visitor.leadId, (lead) => ({ ...lead, views: { ...lead.views, [section]: (lead.views?.[section] ?? 0) + 1 } }));
  return done();
}
