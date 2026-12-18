// Upload (POST) or remove (DELETE) a CSV report for a site. DELETE with source=all removes every CSV.
// Uploads are also deleted automatically after CLIENT_DATA_HOURS (see store.ts).
// Imports are private to the visitor who uploaded them (stored per owner), so
// someone else scanning the same domain never sees them.
import { NextRequest } from "next/server";
import { csvHours, dropCsvImports, saveOwnerSite } from "@/lib/store";
import { ownedSite } from "@/lib/site-access";
import { ImportError, parseReport, SOURCE_INFO } from "@/lib/imports";
import type { DataSource } from "@/lib/types";

const MAX_BYTES = 5 * 1024 * 1024;

function isSource(v: unknown): v is DataSource {
  return typeof v === "string" && v in SOURCE_INFO;
}

export async function POST(req: NextRequest, ctx: RouteContext<"/api/sites/[site]/imports">) {
  const { site: rawSite } = await ctx.params;
  const found = await ownedSite(rawSite);
  if (!found) return Response.json({ error: "Scan this site first, then add data." }, { status: 404 });

  const form = await req.formData().catch(() => null);
  const source = form?.get("source");
  const file = form?.get("file");
  if (!isSource(source)) return Response.json({ error: "Unknown data source." }, { status: 400 });
  if (!(file instanceof File)) return Response.json({ error: "Choose a CSV file to upload." }, { status: 400 });
  if (file.size > MAX_BYTES) return Response.json({ error: "Files must be under 5 MB." }, { status: 400 });
  if (!/\.(csv|tsv|txt)$/i.test(file.name)) {
    return Response.json({ error: "Upload a .csv export (not Excel or PDF)." }, { status: 400 });
  }

  try {
    const imported = {
      ...parseReport(source, file.name, await file.text()),
      via: "csv" as const,
      expiresAt: new Date(Date.now() + csvHours() * 3600_000).toISOString(),
    };
    found.mine.imports = { ...found.mine.imports, [source]: imported };
    await saveOwnerSite(found.owner, found.mine);
    return Response.json({ ok: true, rows: imported.rows.length, columns: imported.columns });
  } catch (err) {
    if (err instanceof ImportError) return Response.json({ error: err.message }, { status: 400 });
    throw err;
  }
}

export async function DELETE(req: NextRequest, ctx: RouteContext<"/api/sites/[site]/imports">) {
  const { site: rawSite } = await ctx.params;
  const found = await ownedSite(rawSite);
  const source = req.nextUrl.searchParams.get("source");
  if (!found || !(source === "all" || isSource(source))) return Response.json({ error: "Not found." }, { status: 404 });
  if (source === "all") dropCsvImports(found.mine);
  else delete found.mine.imports[source];
  await saveOwnerSite(found.owner, found.mine);
  return Response.json({ ok: true });
}
