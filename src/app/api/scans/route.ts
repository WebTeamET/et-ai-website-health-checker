import { NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { createScan, listScans, publicScan, upsertSite } from "@/lib/store";
import { currentOwner, ensureOwner } from "@/lib/owner";
import { isAdmin } from "@/lib/admin";
import { assertSafeUrl, UnsafeUrlError } from "@/lib/url-safety";
import { readBrief } from "@/lib/brief";
import { readContact, saveContact } from "@/lib/contact";
import { detailsPending, gateOn } from "@/lib/access";
import { clientIp, scanLimited } from "@/lib/rate-limit";
import type { ScanMode, Viewport } from "@/lib/types";
import { runScansInBackground } from "@/lib/run-scans";

export const maxDuration = 300; // scans run after the response

const MAX_SITE_PAGES = 10;

const MAX_COMPETITORS = 2;

/** The visitor's own scans only. Other people's scans are reachable by direct link, never listed. */
export async function GET() {
  const owner = await currentOwner();
  const mine = owner ? await listScans({ owner }) : [];
  const pending = await detailsPending(owner);
  return Response.json(mine.map((s) => publicScan(pending(s) ? { ...s, summary: undefined } : s)), { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: NextRequest) {
  let body: { url?: unknown; mode?: unknown; maxPages?: unknown; viewports?: unknown; competitors?: unknown; brief?: unknown; contact?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid request." }, { status: 400 });
  }

  // The guided version asks for their details before the website address.
  // "Scan again" sends none: the popup asks during that scan instead.
  const brief = readBrief(body.brief);
  const contact = brief && body.contact ? readContact(body.contact) : null;
  if (typeof contact === "string") return Response.json({ error: contact }, { status: 400 });

  const competitorInput = (Array.isArray(body.competitors) ? body.competitors : [])
    .map((c) => String(c ?? "").trim())
    .filter(Boolean)
    .slice(0, MAX_COMPETITORS);

  const limited = await scanLimited(req.headers, 1 + competitorInput.length);
  if (limited) return limited;

  const mode: ScanMode = body.mode === "site" ? "site" : "single";
  const maxPages = Math.min(MAX_SITE_PAGES, Math.max(1, Number(body.maxPages) || 5));
  const requested = Array.isArray(body.viewports) ? body.viewports : ["desktop", "mobile"];
  const viewports = (["desktop", "mobile"] as Viewport[]).filter((v) => requested.includes(v));
  if (!viewports.length) {
    return Response.json({ error: "Choose at least one device to test." }, { status: 400 });
  }

  try {
    const url = await assertSafeUrl(String(body.url ?? ""));
    // Validate every competitor before queuing anything.
    const competitors: URL[] = [];
    for (const c of competitorInput) {
      try {
        competitors.push(await assertSafeUrl(c));
      } catch (err) {
        if (err instanceof UnsafeUrlError) throw new UnsafeUrlError(`Competitor "${c}": ${err.message}`);
        throw err;
      }
    }

    // A site and its competitors share a groupId so results can be compared.
    const groupId = competitors.length ? randomUUID() : undefined;
    // The visitor who starts a scan owns it (cookie created here on first scan).
    const owner = await ensureOwner();
    const owners = [owner];
    const staff = await isAdmin();
    const scan = await createScan({ url: url.toString(), mode, maxPages, viewports, groupId, role: "primary", owners, brief, trigger: staff ? "team" : undefined, askDetails: !staff && gateOn() });
    for (const c of competitors) {
      await createScan({ url: c.toString(), mode, maxPages, viewports, groupId, role: "competitor", owners });
    }
    await upsertSite({
      site: scan.site,
      url: scan.url,
      mode,
      maxPages: scan.maxPages,
      viewports,
      competitors: competitors.length ? competitors.map((c) => c.toString()) : undefined,
      owner,
    });
    if (contact) await saveContact(owner, scan, contact, clientIp(req.headers));
    runScansInBackground();
    return Response.json({ id: scan.id }, { status: 201 });
  } catch (err) {
    if (err instanceof UnsafeUrlError) return Response.json({ error: err.message }, { status: 400 });
    throw err;
  }
}
