// Shared fix checklist: anyone with the (unguessable) scan link can tick items.
import { NextRequest } from "next/server";
import { hasAccess, lockedResponse } from "@/lib/access";
import { getChecklist, getScan, saveChecklist } from "@/lib/store";
import { clientIp, rateLimited } from "@/lib/rate-limit";

export async function GET(_req: NextRequest, ctx: RouteContext<"/api/scans/[id]/checklist">) {
  const { id } = await ctx.params;
  if (!(await hasAccess(id))) return lockedResponse();
  if (!(await getScan(id))) return Response.json({ error: "Scan not found." }, { status: 404 });
  return Response.json(await getChecklist(id), { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(req: NextRequest, ctx: RouteContext<"/api/scans/[id]/checklist">) {
  const { id } = await ctx.params;
  if (!(await hasAccess(id))) return lockedResponse();
  if (rateLimited(`checklist:${clientIp(req.headers)}`, 1, 300)) return Response.json({ error: "Too many changes." }, { status: 429 });
  const scan = await getScan(id);
  if (!scan) return Response.json({ error: "Scan not found." }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  const key = String(body.key ?? "");
  // Only keys of issues that exist in this scan (rule:source), so the file can't be filled with junk.
  const valid = scan.pages.some((p) => p.issues.some((i) => `${i.ruleId}:${i.source}` === key));
  if (!valid) return Response.json({ error: "Unknown item." }, { status: 400 });

  const list = await getChecklist(id);
  list.items[key] = { done: body.done === true, at: new Date().toISOString() };
  await saveChecklist(id, list);
  return Response.json(list);
}
