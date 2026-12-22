import { randomUUID } from "node:crypto";
import { hasAccess, lockedResponse } from "@/lib/access";
import { createScan, getScan, listScans, saveScan, upsertSite, getSite } from "@/lib/store";
import { assertSafeUrl, UnsafeUrlError } from "@/lib/url-safety";
import { scanLimited } from "@/lib/rate-limit";
import { currentOwner, isOwner } from "@/lib/owner";
import { runScansInBackground } from "@/lib/run-scans";

export const maxDuration = 300; // scans run after the response

const MAX_COMPETITORS = 2;

/**
 * Add competitors to an existing scan. They are scanned with the same settings and
 * share the scan's groupId, so the Compare tab can show them side by side.
 */
export async function POST(req: Request, ctx: RouteContext<"/api/scans/[id]/competitors">) {
  const { id } = await ctx.params;
  if (!(await hasAccess(id))) return lockedResponse();
  const scan = await getScan(id);
  if (!scan || scan.role === "competitor") return Response.json({ error: "Scan not found." }, { status: 404 });
  // Each competitor is a full scan on our servers, so only the scan's owner may add them.
  const owner = await currentOwner();
  if (!isOwner(scan.owners, owner)) {
    return Response.json({ error: "Only the person who ran this scan can add competitors. Run your own scan to compare." }, { status: 403 });
  }

  let body: { competitors?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid request." }, { status: 400 });
  }

  const existing = scan.groupId
    ? (await listScans({ groupId: scan.groupId })).filter((s) => s.role === "competitor" && s.status !== "failed").length
    : 0;
  const input = (Array.isArray(body.competitors) ? body.competitors : [])
    .map((c) => String(c ?? "").trim())
    .filter(Boolean)
    .slice(0, Math.max(0, MAX_COMPETITORS - existing));
  if (!input.length) {
    return Response.json(
      { error: existing >= MAX_COMPETITORS ? "This scan already has 2 competitors." : "Enter at least one competitor website." },
      { status: 400 },
    );
  }
  const limited = await scanLimited(req.headers, input.length);
  if (limited) return limited;

  try {
    const urls: URL[] = [];
    for (const c of input) {
      try {
        urls.push(await assertSafeUrl(c));
      } catch (err) {
        if (err instanceof UnsafeUrlError) throw new UnsafeUrlError(`"${c}": ${err.message}`);
        throw err;
      }
    }
    if (urls.some((u) => u.hostname.replace(/^www\./, "") === scan.site.replace(/^www\./, ""))) {
      return Response.json({ error: "A competitor can't be your own website." }, { status: 400 });
    }

    if (!scan.groupId) {
      scan.groupId = randomUUID();
      await saveScan(scan);
    }
    for (const u of urls) {
      await createScan({
        url: u.toString(),
        mode: scan.mode,
        maxPages: scan.maxPages,
        viewports: scan.viewports,
        groupId: scan.groupId,
        role: "competitor",
        owners: scan.owners,
      });
    }
    // Remember them so weekly re-scans include the competitors too.
    const site = await getSite(scan.site);
    await upsertSite({
      site: scan.site,
      url: scan.url,
      mode: scan.mode,
      maxPages: scan.maxPages,
      viewports: scan.viewports,
      competitors: [...new Set([...(site?.competitors ?? []), ...urls.map((u) => u.toString())])].slice(0, MAX_COMPETITORS),
      owner: owner!,
    });
    runScansInBackground();
    return Response.json({ added: urls.length }, { status: 201 });
  } catch (err) {
    if (err instanceof UnsafeUrlError) return Response.json({ error: err.message }, { status: 400 });
    throw err;
  }
}
