// One element picture (JPEG) from a scan. Same access as the scan itself:
// a locked report doesn't give out its pictures either.
import { getScan, getShot } from "@/lib/store";
import { lockedResponse, scanForVisitor } from "@/lib/access";

export async function GET(_req: Request, ctx: RouteContext<"/api/scans/[id]/shots/[key]">) {
  const { id, key } = await ctx.params;
  const scan = await getScan(id);
  if (!scan) return new Response("Not found", { status: 404 });
  if ((await scanForVisitor(scan)).locked) return lockedResponse();

  // Storage not set up yet, or the picture was never saved: same answer, no server error.
  const data = await getShot(id, key).catch(() => null);
  if (!data) return new Response("Not found", { status: 404 });
  return new Response(Buffer.from(data, "base64"), {
    headers: {
      "Content-Type": "image/jpeg",
      // A scan's pictures never change. Private: they belong to this visitor's report.
      "Cache-Control": "private, max-age=86400, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
