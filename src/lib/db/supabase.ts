// Storage in Supabase (tables: supabase/schema.sql). Server only: it uses the secret key,
// which can read everything, so never import this from a client component.
import { createClient } from "@supabase/supabase-js";
import type { Checklist, Lead, OwnerSiteData, Scan, ScanListItem, SiteSettings } from "../types";
import { listItem, type Db } from "./types";

const PAGE = 1000; // Supabase returns at most 1,000 rows per request
// A claim this old belongs to a worker that crashed (a live one refreshes it every 30s).
const DEAD_CLAIM_MS = 3 * 60 * 1000;

interface Result<T> {
  data: T;
  error: { message: string; code?: string } | null;
}

function ok<T>({ data, error }: Result<T>): T {
  if (!error) return data;
  const setup = error.code === "PGRST205" || error.code === "42P01" ? " Run supabase/schema.sql in the Supabase SQL editor first." : "";
  throw new Error(`Supabase: ${error.message}${setup}`);
}

const list = <T>(r: Result<T[] | null>): T[] => ok(r) ?? [];

/** Postgres refuses null characters and half emoji, which cut-off page code can contain. */
export const clean = <T>(value: T): T =>
  JSON.parse(JSON.stringify(value, (_, v) => (typeof v === "string" ? v.replaceAll("\0", "").toWellFormed() : v)));

export function supabaseDb(url: string, secretKey: string): Db {
  const sb = createClient(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store", signal: init?.signal ?? AbortSignal.timeout(20_000) }) },
  });

  /** Reads every row, however many there are. */
  async function every<T>(page: (from: number, to: number) => PromiseLike<Result<unknown>>): Promise<T[]> {
    const rows: T[] = [];
    for (;;) {
      const more = ok(await page(rows.length, rows.length + PAGE - 1)) as T[];
      rows.push(...more);
      if (more.length < PAGE) return rows;
    }
  }
  const save = async (table: string, row: Record<string, unknown>) => void ok(await sb.from(table).upsert(clean(row)));
  const one = async <T>(table: string, column: string, match: Record<string, string>) => {
    const row = ok(await sb.from(table).select(column).match(match).maybeSingle()) as Record<string, unknown> | null;
    return (row?.[column] as T | undefined) ?? null;
  };
  const remove = async (table: string, match: Record<string, string>) => void ok(await sb.from(table).delete().match(match));

  return {
    saveScan: (scan) => save("scans", { id: scan.id, created_at: scan.createdAt, owners: scan.owners ?? [], item: listItem(scan), data: scan }),
    getScan: (id) => one<Scan>("scans", "data", { id }),
    async listScans(f = {}) {
      const rows = await every<{ item: ScanListItem }>((from, to) => {
        let q = sb.from("scans").select("item");
        if (f.owner) q = q.contains("owners", [f.owner]);
        if (f.site) q = q.eq("site", f.site);
        if (f.groupId) q = q.eq("group_id", f.groupId);
        return q.order("created_at", { ascending: false }).order("id").range(from, to);
      });
      return rows.map((r) => r.item);
    },
    async scanIdsWithStatus(status) {
      return list(await sb.from("scans").select("id").eq("status", status).order("created_at").limit(100)).map((r) => r.id as string);
    },

    async claim(id) {
      ok(await sb.from("claims").delete().eq("id", id).lt("claimed_at", new Date(Date.now() - DEAD_CLAIM_MS).toISOString()));
      // The primary key lets only one insert through; the loser gets no row back.
      const row = { id, claimed_at: new Date().toISOString() };
      return list(await sb.from("claims").upsert(row, { ignoreDuplicates: true }).select("id")).length === 1;
    },
    release: (id) => remove("claims", { id }),
    touch: async (id) => void ok(await sb.from("claims").update({ claimed_at: new Date().toISOString() }).eq("id", id)),
    async claimAge(id) {
      const at = await one<string>("claims", "claimed_at", { id });
      return at ? Date.now() - Date.parse(at) : null;
    },

    getSite: (site) => one<SiteSettings>("sites", "data", { site }),
    saveSite: (settings) => save("sites", { site: settings.site, data: settings }),
    listSites: async () => (await every<{ data: SiteSettings }>((a, b) => sb.from("sites").select("data").order("site").range(a, b))).map((r) => r.data),

    getOwnerSite: (owner, site) => one<OwnerSiteData>("owner_sites", "data", { owner, site }),
    saveOwnerSite: (owner, data) => save("owner_sites", { owner, site: data.site, data }),
    deleteOwnerSite: (owner, site) => remove("owner_sites", { owner, site }),
    listOwnerSites: () => every((a, b) => sb.from("owner_sites").select("owner, data").order("owner").order("site").range(a, b)),

    saveLead: (lead) => save("leads", { id: lead.id, created_at: lead.createdAt, data: lead }),
    getLead: (id) => one<Lead>("leads", "data", { id }),
    deleteLead: (id) => remove("leads", { id }),
    listLeads: async () =>
      (await every<{ data: Lead }>((a, b) => sb.from("leads").select("data").order("created_at", { ascending: false }).order("id").range(a, b))).map((r) => r.data),
    leadIdsWithReportDue: async () => list(await sb.from("leads").select("id").not("report_due", "is", null).limit(100)).map((r) => r.id as string),

    hasAccess: async (owner) => (await one("report_access", "owner", { owner })) !== null,
    grantAccess: (owner) => save("report_access", { owner, granted_at: new Date().toISOString() }),
    async getVisitor(owner) {
      const leadId = await one<string>("visitors", "lead_id", { owner });
      return leadId ? { leadId } : null;
    },
    linkVisitor: (owner, leadId) => save("visitors", { owner, lead_id: leadId }),

    getChecklist: (scanId) => one<Checklist>("checklists", "data", { scan_id: scanId }),
    saveChecklist: (scanId, list) => save("checklists", { scan_id: scanId, data: list }),
    async getAi(scanId) {
      const rows = list(await sb.from("ai_explanations").select("issue_key, body").eq("scan_id", scanId));
      return Object.fromEntries(rows.map((r) => [r.issue_key as string, r.body as string]));
    },
    saveAi: (scanId, key, text) => save("ai_explanations", { scan_id: scanId, issue_key: key, body: text }),
    async saveShots(scanId, shots) {
      const rows = Object.entries(shots).map(([key, data]) => ({ scan_id: scanId, key, data }));
      // Small batches: one page can have ~30 pictures of up to ~40 KB each.
      for (let i = 0; i < rows.length; i += 10) ok(await sb.from("scan_shots").upsert(rows.slice(i, i + 10)));
    },
    async getShot(scanId, key) {
      const row = ok(await sb.from("scan_shots").select("data").match({ scan_id: scanId, key }).maybeSingle()) as { data: string } | null;
      return row?.data ?? null;
    },
  };
}
