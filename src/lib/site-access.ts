// Shared checks for routes that touch one visitor's private data about a site.
import { getOwnerSite, getSite } from "./store";
import { currentOwner, isOwner } from "./owner";
import type { OwnerSiteData, SiteSettings } from "./types";

/** The site and this visitor's private data for it, or null if they never scanned it. */
export async function ownedSite(rawSite: string): Promise<{ site: SiteSettings; owner: string; mine: OwnerSiteData } | null> {
  const site = await getSite(decodeURIComponent(rawSite));
  const owner = await currentOwner();
  if (!site || !owner || !isOwner(site.owners, owner)) return null;
  const mine = (await getOwnerSite(owner, site.site)) ?? { site: site.site, imports: {} };
  return { site, owner, mine };
}

export const META_NAME = "encircle-site-verification";

/** True if the HTML has <meta name="encircle-site-verification" content="TOKEN"> (any attribute order). */
export function hasVerificationTag(html: string, token: string): boolean {
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const attr = (name: string) => new RegExp(`\\b${name}\\s*=\\s*["']?([^"'\\s>]+)`, "i").exec(tag)?.[1];
    if (attr("name")?.toLowerCase() === META_NAME && attr("content") === token) return true;
  }
  return false;
}
