// Storage as JSON files in ./data (DATA_DIR). Needs no setup. Everything must run on one
// computer, and there are no backups: use Supabase for the live site.
import { promises as fs } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { Checklist, Lead, OwnerSiteData, Scan, SiteSettings } from "../types";
import { listItem, type Db } from "./types";

const DATA_DIR = process.env.DATA_DIR ?? path.join(process.cwd(), "data");
/** Ids are checked in store.ts first; basename is a second guard against leaving the folder. */
const at = (folder: string, name: string) => path.join(DATA_DIR, folder, `${path.basename(name)}.json`);
const siteName = (site: string) => site.replace(":", "_");
const lock = (id: string) => path.join(DATA_DIR, "locks", path.basename(id));
const missing = (err: unknown) => (err as NodeJS.ErrnoException).code === "ENOENT";

async function write(file: string, data: unknown) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  // Write to a temp file then rename, so readers never see half-written JSON.
  const tmp = `${file}.${process.pid}.${randomUUID().slice(0, 8)}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data, null, 2));
  await fs.rename(tmp, file);
}

async function read<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await fs.readFile(file, "utf8")) as T;
  } catch {
    return null;
  }
}

async function names(folder: string): Promise<string[]> {
  // The comments stop the build from packing the whole project, saved leads included, into a deployment.
  const files = await fs.readdir(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ DATA_DIR, folder)).catch((err) => (missing(err) ? ([] as string[]) : Promise.reject(err)));
  return files.filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5));
}

async function all<T>(folder: string): Promise<T[]> {
  const rows = await Promise.all((await names(folder)).map((n) => read<T>(at(folder, n))));
  return rows.filter((r): r is Awaited<T> & T => r !== null);
}

const newestFirst = (a: { createdAt: string }, b: { createdAt: string }) => b.createdAt.localeCompare(a.createdAt);

export const filesDb: Db = {
  saveScan: (scan) => write(at("scans", scan.id), scan),
  getScan: (id) => read<Scan>(at("scans", id)),
  async listScans(f = {}) {
    return (await all<Scan>("scans"))
      .filter((s) => (!f.owner || s.owners?.includes(f.owner)) && (!f.site || s.site === f.site) && (!f.groupId || s.groupId === f.groupId))
      .map(listItem)
      .sort(newestFirst);
  },
  async scanIdsWithStatus(status) {
    return (await all<Scan>("scans")).filter((s) => s.status === status).sort(newestFirst).reverse().map((s) => s.id);
  },

  // mkdir is atomic, so only one worker can create the lock.
  async claim(id) {
    await fs.mkdir(path.join(DATA_DIR, "locks"), { recursive: true });
    return fs.mkdir(lock(id)).then(() => true, () => false);
  },
  release: (id) => fs.rm(lock(id), { recursive: true, force: true }),
  async touch(id) {
    const now = new Date();
    await fs.utimes(lock(id), now, now).catch(() => undefined);
  },
  claimAge: (id) => fs.stat(lock(id)).then((s) => Date.now() - s.mtimeMs, () => null),

  getSite: (site) => read<SiteSettings>(at("sites", siteName(site))),
  saveSite: (settings) => write(at("sites", siteName(settings.site)), settings),
  listSites: () => all<SiteSettings>("sites"),

  getOwnerSite: (owner, site) => read<OwnerSiteData>(at(`private/${owner}`, siteName(site))),
  saveOwnerSite: (owner, data) => write(at(`private/${owner}`, siteName(data.site)), data),
  deleteOwnerSite: (owner, site) => fs.rm(at(`private/${owner}`, siteName(site)), { force: true }),
  async listOwnerSites() {
    const owners = (await fs.readdir(path.join(DATA_DIR, "private")).catch(() => [] as string[])).filter((o) => /^[a-f0-9]{64}$/.test(o));
    return (await Promise.all(owners.map(async (owner) => (await all<OwnerSiteData>(`private/${owner}`)).map((data) => ({ owner, data }))))).flat();
  },

  saveLead: (lead) => write(at("leads", lead.id), lead),
  getLead: (id) => read<Lead>(at("leads", id)),
  deleteLead: (id) => fs.rm(at("leads", id), { force: true }),
  listLeads: async () => (await all<Lead>("leads")).sort(newestFirst),
  leadIdsWithReportDue: async () => (await all<Lead>("leads")).filter((l) => l.reportDue).map((l) => l.id),

  hasAccess: async (owner) => (await read(at("access", owner))) !== null,
  grantAccess: (owner) => write(at("access", owner), { at: new Date().toISOString() }),
  getVisitor: (owner) => read<{ leadId: string }>(at("visitors", owner)),
  linkVisitor: (owner, leadId) => write(at("visitors", owner), { leadId }),

  getChecklist: (scanId) => read<Checklist>(at("checklists", scanId)),
  saveChecklist: (scanId, list) => write(at("checklists", scanId), list),
  getAi: async (scanId) => (await read<Record<string, string>>(at("ai", scanId))) ?? {},
  async saveAi(scanId, key, text) {
    await write(at("ai", scanId), { ...(await filesDb.getAi(scanId)), [key]: text });
  },
  async saveShots(scanId, shots) {
    const now = (await read<Record<string, string>>(at("shots", scanId))) ?? {};
    await write(at("shots", scanId), { ...now, ...shots });
  },
  getShot: async (scanId, key) => ((await read<Record<string, string>>(at("shots", scanId))) ?? {})[key] ?? null,
};
