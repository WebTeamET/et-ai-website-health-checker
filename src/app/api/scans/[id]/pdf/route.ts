// "Save as PDF": opens the printable report in a browser on the server and returns a real
// PDF file. Printing from the visitor's browser gave blank or different results.
import { NextRequest } from "next/server";
import { getLead, getScan, getVisitor, saveLead } from "@/lib/store";
import { hasAccess, lockedResponse } from "@/lib/access";
import { ADMIN_COOKIE, isAdmin } from "@/lib/admin";
import { launchBrowser } from "@/lib/browser";
import { currentOwner, OWNER_COOKIE } from "@/lib/owner";
import { clientIp, rateLimited } from "@/lib/rate-limit";

export const maxDuration = 60;

const MAX_AT_ONCE = 2; // each PDF starts a browser, which needs a lot of memory
let busy = 0;

export async function GET(req: NextRequest, ctx: RouteContext<"/api/scans/[id]/pdf">) {
  const { id } = await ctx.params;
  if (!(await hasAccess(id))) return lockedResponse();
  const scan = await getScan(id);
  if (!scan || scan.status !== "done") return Response.json({ error: "Scan not found." }, { status: 404 });
  if (rateLimited(`pdf:${clientIp(req.headers)}`, 1, 20)) return Response.json({ error: "Too many PDFs. Please try again in an hour." }, { status: 429 });
  if (busy >= MAX_AT_ONCE) return Response.json({ error: "We're busy. Please try again in a few seconds." }, { status: 503 });

  busy++;
  let file: Uint8Array<ArrayBuffer>;
  try {
    const browser = await launchBrowser();
    try {
      // This server's own address, never the Host header: that comes from the visitor and
      // could point the browser somewhere else. Their cookie opens the report for them.
      const cookie = [OWNER_COOKIE, ADMIN_COOKIE].flatMap((n) => (req.cookies.get(n) ? [`${n}=${req.cookies.get(n)!.value}`] : [])).join("; ");
      const page = await browser.newPage({ extraHTTPHeaders: cookie ? { cookie } : {} });
      // On Vercel there is no localhost server; these addresses are set by Vercel itself.
      const host = process.env.VERCEL_ENV === "production" ? process.env.VERCEL_PROJECT_PRODUCTION_URL : process.env.VERCEL_URL;
      const self = process.env.VERCEL ? `https://${host}` : `http://localhost:${process.env.PORT || 3000}`;
      await page.goto(`${self}/scans/${scan.id}/report`, { timeout: 30_000 });
      await page.locator("article").waitFor({ state: "visible", timeout: 15_000 }); // the report streams in after the page
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      file = new Uint8Array(await page.pdf({ preferCSSPageSize: true, printBackground: true, tagged: true }));
    } finally {
      await browser.close();
    }
  } catch (err) {
    console.error("[pdf] failed", err);
    return Response.json({ error: "We couldn't make the PDF. Please try again." }, { status: 500 });
  } finally {
    busy--;
  }

  // Tell the team: someone who saves the PDF may be about to show it to another developer.
  const owner = (await isAdmin()) ? null : await currentOwner();
  const visitor = owner ? await getVisitor(owner) : null;
  const lead = visitor ? await getLead(visitor.leadId) : null;
  if (lead) await saveLead({ ...lead, pdfAt: new Date().toISOString() }).catch((err) => console.error("[pdf] Lead not updated", err));

  return new Response(file, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="website-report-${scan.site.replace(/[^a-z0-9.-]/gi, "_")}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
