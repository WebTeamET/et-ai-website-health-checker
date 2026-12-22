import { NextRequest } from "next/server";
import { getScan } from "@/lib/store";
import { lockedResponse, scanForVisitor } from "@/lib/access";
import { runScansInBackground } from "@/lib/run-scans";

export const maxDuration = 300; // scans run after the response

export async function GET(req: NextRequest, ctx: RouteContext<"/api/scans/[id]">) {
  const { id } = await ctx.params;
  const scan = await getScan(id);
  if (!scan) return Response.json({ error: "Scan not found." }, { status: 404 });

  const visible = await scanForVisitor(scan);

  // ?download=1 returns the full results as a JSON file.
  if (req.nextUrl.searchParams.get("download")) {
    if (visible.locked) return lockedResponse();
    const date = scan.createdAt.slice(0, 10);
    return new Response(JSON.stringify(visible, null, 2), {
      headers: {
        "Content-Type": "application/json",
        "Content-Disposition": `attachment; filename="accessibility-${scan.site}-${date}.json"`,
      },
    });
  }
  // The page polls this while waiting: restarts a scan that is still queued or was cut off.
  if (scan.status === "queued" || scan.status === "running") runScansInBackground();
  return Response.json(visible, { headers: { "Cache-Control": "no-store" } });
}
