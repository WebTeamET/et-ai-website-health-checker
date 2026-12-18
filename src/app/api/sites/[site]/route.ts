// Read or update a site's settings (currently: the re-scan schedule).
// Only visitors who scanned the site may read or change them; responses never
// include watcher emails, owner ids or anyone else's private data.
import { NextRequest } from "next/server";
import { getOwnerSite, getSite, saveSite, siteView } from "@/lib/store";
import { currentOwner, isOwner } from "@/lib/owner";
import { serviceAccountEmail } from "@/lib/google";

export async function GET(_req: NextRequest, ctx: RouteContext<"/api/sites/[site]">) {
  const { site } = await ctx.params;
  const settings = await getSite(decodeURIComponent(site));
  const owner = await currentOwner();
  // Same answer for "doesn't exist" and "not yours", so site names can't be probed.
  if (!settings || !isOwner(settings.owners, owner)) return Response.json({ error: "Not found." }, { status: 404 });
  const mine = await getOwnerSite(owner!, settings.site);
  return Response.json(siteView(settings, owner, mine, serviceAccountEmail()), { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(req: NextRequest, ctx: RouteContext<"/api/sites/[site]">) {
  const { site } = await ctx.params;
  const settings = await getSite(decodeURIComponent(site));
  const owner = await currentOwner();
  if (!settings || !isOwner(settings.owners, owner)) return Response.json({ error: "Not found." }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  if (body.schedule === "weekly" || body.schedule === "monthly" || body.schedule === "off") {
    settings.schedule = body.schedule;
    // Count from now, so turning it on doesn't trigger an immediate re-scan.
    if (body.schedule !== "off") settings.lastScheduledAt = new Date().toISOString();
  }
  await saveSite(settings);
  const mine = await getOwnerSite(owner!, settings.site);
  return Response.json(siteView(settings, owner, mine, serviceAccountEmail()));
}
