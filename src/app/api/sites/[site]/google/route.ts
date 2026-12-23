// Connect (POST), refresh (POST action "sync") or disconnect (DELETE) read-only
// Google Analytics 4 and Search Console data for a site.
// Requires: the visitor scanned the site AND proved they control it (verify route).
import { NextRequest } from "next/server";
import { saveOwnerSite } from "@/lib/store";
import { ownedSite } from "@/lib/site-access";
import { checkGa4Property, findGscProperty, ga4Report, gscReport, GoogleError, parsePropertyId } from "@/lib/google";
import { clientIp, rateLimited } from "@/lib/rate-limit";
import type { OwnerSiteData } from "@/lib/types";
import { SORRY } from "@/lib/messages";

/** Pull fresh numbers for whatever is connected. Errors are saved so the UI can show them. */
async function sync(mine: OwnerSiteData): Promise<string[]> {
  const g = mine.google!;
  const errors: string[] = [];
  const tasks: Promise<void>[] = [];
  if (g.ga4PropertyId) {
    tasks.push(
      ga4Report(g.ga4PropertyId, mine.site)
        .then((d) => void (mine.imports.ga4 = d))
        .catch((e) => {
          console.error("[google] Analytics sync failed", e);
          errors.push(`Analytics: ${e instanceof GoogleError ? e.message : SORRY}`);
        }),
    );
  }
  if (g.gscSiteUrl) {
    tasks.push(
      gscReport(g.gscSiteUrl, mine.site)
        .then((d) => void (mine.imports.gsc = d))
        .catch((e) => {
          console.error("[google] Search Console sync failed", e);
          errors.push(`Search Console: ${e instanceof GoogleError ? e.message : SORRY}`);
        }),
    );
  }
  await Promise.all(tasks);
  g.lastSyncAt = new Date().toISOString();
  g.lastError = errors.join(" ") || undefined;
  return errors;
}

export async function POST(req: NextRequest, ctx: RouteContext<"/api/sites/[site]/google">) {
  const { site: rawSite } = await ctx.params;
  const found = await ownedSite(rawSite);
  if (!found) return Response.json({ error: "Scan this site first." }, { status: 404 });
  const { owner, mine } = found;
  if (!mine.verification?.verifiedAt) {
    return Response.json({ error: "Verify that you own this site first." }, { status: 403 });
  }
  if (rateLimited(`google:${clientIp(req.headers)}`, 1, 30)) {
    return Response.json({ error: "Too many requests. Please try again later." }, { status: 429 });
  }
  const body = await req.json().catch(() => ({}));

  try {
    if (body.action === "sync") {
      if (!mine.google) return Response.json({ error: "Nothing is connected yet." }, { status: 400 });
    } else {
      // Connect: check access and that each property really belongs to this site.
      const google: NonNullable<OwnerSiteData["google"]> = { ...mine.google, connectedAt: new Date().toISOString() };
      if (body.ga4PropertyId) {
        const id = parsePropertyId(String(body.ga4PropertyId));
        if (!id) return Response.json({ error: "The GA4 property ID is a number, e.g. 312345678 (Admin → Property settings)." }, { status: 400 });
        await checkGa4Property(id, mine.site);
        google.ga4PropertyId = id;
      }
      if (body.gsc === true) google.gscSiteUrl = await findGscProperty(mine.site);
      if (!google.ga4PropertyId && !google.gscSiteUrl) {
        return Response.json({ error: "Enter a GA4 property ID or connect Search Console." }, { status: 400 });
      }
      mine.google = google;
    }
    const errors = await sync(mine);
    await saveOwnerSite(owner, mine);
    return Response.json({ ok: !errors.length, errors });
  } catch (err) {
    if (err instanceof GoogleError) {
      return Response.json({ error: err.message }, { status: err.code === "not-configured" ? 503 : 400 });
    }
    throw err;
  }
}

export async function DELETE(_req: NextRequest, ctx: RouteContext<"/api/sites/[site]/google">) {
  const { site: rawSite } = await ctx.params;
  const found = await ownedSite(rawSite);
  if (!found) return Response.json({ error: "Not found." }, { status: 404 });
  const { owner, mine } = found;
  // Remove the connection and the numbers it brought in (CSV uploads stay).
  if (mine.imports.ga4?.via === "api") delete mine.imports.ga4;
  if (mine.imports.gsc?.via === "api") delete mine.imports.gsc;
  delete mine.google;
  await saveOwnerSite(owner, mine);
  return Response.json({ ok: true });
}
