// Copies what is saved in ./data into Supabase: `npm run db:copy`.
// Safe to run again: anything already in Supabase is left as it is. Nothing is deleted locally.
import "../scanner/env"; // must stay first: loads .env.local
import { readdir } from "node:fs/promises";
import path from "node:path";
import { filesDb as from } from "../src/lib/db/files";
import { supabaseDb } from "../src/lib/db/supabase";

const { SUPABASE_URL: url, SUPABASE_SECRET_KEY: key } = process.env;
const DATA_DIR = process.env.DATA_DIR ?? path.join(process.cwd(), "data");

async function main() {
  if (!url || !key) throw new Error("Add SUPABASE_URL and SUPABASE_SECRET_KEY to .env.local first.");
  const to = supabaseDb(url, key);
  const names = async (folder: string) =>
    (await readdir(path.join(DATA_DIR, folder)).catch(() => [] as string[])).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5));

  /** Copies each item that isn't there yet. `copy` returns false when it was skipped. */
  async function each<T>(label: string, items: T[], copy: (item: T) => Promise<boolean>) {
    let copied = 0;
    for (const item of items) if (await copy(item)) copied++;
    console.log(`${label}: ${copied} copied, ${items.length - copied} skipped`);
  }

  await each("Leads", await from.listLeads(), async (l) => !(await to.getLead(l.id)) && (await to.saveLead(l), true));
  await each("Visitors", await names("visitors"), async (o) => {
    const v = await from.getVisitor(o);
    return !!v && !(await to.getVisitor(o)) && (await to.linkVisitor(o, v.leadId), true);
  });
  await each("Report access", await names("access"), async (o) => !(await to.hasAccess(o)) && (await to.grantAccess(o), true));
  // Unfinished scans are skipped: a scanner could be working on them.
  await each("Scans", await names("scans"), async (id) => {
    const s = await from.getScan(id);
    if (!s || (s.status !== "done" && s.status !== "failed") || (await to.getScan(id))) return false;
    await to.saveScan(s);
    return true;
  });
  await each("Websites", await from.listSites(), async (s) => !(await to.getSite(s.site)) && (await to.saveSite(s), true));
  await each("Analytics data", await from.listOwnerSites(), async ({ owner, data }) => !(await to.getOwnerSite(owner, data.site)) && (await to.saveOwnerSite(owner, data), true));
  await each("Checklists", await names("checklists"), async (id) => {
    const list = await from.getChecklist(id);
    return !!list && !(await to.getChecklist(id)) && (await to.saveChecklist(id, list), true);
  });
  await each("AI explanations", await names("ai"), async (id) => {
    const [mine, there] = await Promise.all([from.getAi(id), to.getAi(id)]);
    const add = Object.entries(mine).filter(([k]) => !(k in there));
    for (const [k, text] of add) await to.saveAi(id, k, text);
    return add.length > 0;
  });
  console.log("Done. Your local files are unchanged.");
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
