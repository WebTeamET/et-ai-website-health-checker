// Prove you control a site before connecting its Google data.
//
// Why: our service account may already have access to a client's GA4 / Search
// Console. Without this step, anyone could scan that client's domain and pull
// their analytics. Same idea as Google's own HTML-tag verification.
//   POST { action: "start" } → returns the meta tag to add to the home page
//   POST { action: "check" } → fetches the home page and looks for the tag
import { NextRequest } from "next/server";
import { randomBytes } from "node:crypto";
import { saveOwnerSite } from "@/lib/store";
import { ownedSite, hasVerificationTag, META_NAME } from "@/lib/site-access";
import { readCapped, safeFetch } from "@/lib/url-safety";
import { clientIp, rateLimited } from "@/lib/rate-limit";

export async function POST(req: NextRequest, ctx: RouteContext<"/api/sites/[site]/verify">) {
  const { site: rawSite } = await ctx.params;
  const found = await ownedSite(rawSite);
  if (!found) return Response.json({ error: "Scan this site first." }, { status: 404 });
  const { owner, mine, site } = found;
  const body = await req.json().catch(() => ({}));

  if (body.action === "start") {
    mine.verification ??= { token: randomBytes(16).toString("hex") };
    await saveOwnerSite(owner, mine);
    return Response.json({ token: mine.verification.token, tag: `<meta name="${META_NAME}" content="${mine.verification.token}">` });
  }

  if (body.action === "check") {
    if (!mine.verification) return Response.json({ error: "Start verification first." }, { status: 400 });
    if (rateLimited(`verify:${clientIp(req.headers)}`, 1, 20)) {
      return Response.json({ error: "Too many checks. Please wait a few minutes." }, { status: 429 });
    }
    // Check the home page of the exact site that was scanned (https first, then http).
    let html = "";
    for (const url of [`https://${site.site}/`, `http://${site.site}/`]) {
      const res = await safeFetch(url).catch(() => null);
      if (res?.ok) {
        html = await readCapped(res);
        break;
      }
    }
    if (!hasVerificationTag(html, mine.verification.token)) {
      return Response.json(
        { verified: false, error: `We couldn't find the tag on ${site.site}'s home page yet. If you use a cache or CDN, clear it and try again.` },
        { status: 422 },
      );
    }
    mine.verification.verifiedAt = new Date().toISOString();
    await saveOwnerSite(owner, mine);
    return Response.json({ verified: true });
  }

  return Response.json({ error: "Unknown action." }, { status: 400 });
}
