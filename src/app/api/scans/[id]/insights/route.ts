// Everything around one scan that refines the analysis: progress since the
// baseline and the previous scan, competitor benchmarks, and site settings
// (imported data, schedule).
import { hasAccess, lockedResponse } from "@/lib/access";
import { getOwnerSite, getScan, getSite, listScans, siteView } from "@/lib/store";
import { overallHealth } from "@/lib/scoring";
import { diffScans } from "@/lib/diff";
import { currentOwner, isOwner } from "@/lib/owner";
import { serviceAccountEmail } from "@/lib/google";

export async function GET(_req: Request, ctx: RouteContext<"/api/scans/[id]/insights">) {
  const { id } = await ctx.params;
  const scan = await getScan(id);
  if (!scan) return Response.json({ error: "Scan not found." }, { status: 404 });

  if (!(await hasAccess(id))) return lockedResponse();

  // The site's own finished scans, oldest first (competitor benchmarks excluded).
  const history = (await listScans({ site: scan.site }))
    .filter((s) => s.role !== "competitor" && s.status === "done" && s.summary)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const idx = history.findIndex((h) => h.id === scan.id);
  const earlier = idx > 0 ? history.slice(0, idx) : [];

  const [baseline, previous] = await Promise.all([
    earlier[0] ? getScan(earlier[0].id) : null,
    earlier.length > 1 ? getScan(earlier[earlier.length - 1].id) : null,
  ]);

  // At most 2 competitors, so loading their full records (for public data) is cheap.
  const competitors = scan.groupId
    ? (
        await Promise.all(
          (await listScans({ groupId: scan.groupId })).filter((s) => s.role === "competitor").map((s) => getScan(s.id)),
        )
      )
        .filter((s) => s !== null)
        .map(({ id, url, site, status, summary, error, publicData }) => ({ id, url, site, status, summary, error, publicData }))
    : [];

  const site = await getSite(scan.site);
  // Private data (imports, Google connection) belongs to the visitor, not the domain.
  const owner = await currentOwner();
  const mine = owner ? await getOwnerSite(owner, scan.site) : null;

  return Response.json(
    {
      history: history.map(({ id, createdAt, summary, trigger }) => ({ id, createdAt, score: summary!.score, health: overallHealth({ summary }), trigger })),
      baseline: baseline ? diffScans(baseline, scan) : null,
      previous: previous ? diffScans(previous, scan) : null,
      competitors,
      site: site ? siteView(site, owner, mine, serviceAccountEmail()) : null,
      // May this visitor manage the scan (add competitors)? Anyone else is viewing a shared link.
      owner: isOwner(scan.owners, owner),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
