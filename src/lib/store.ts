// Everything the app saves goes through this module. The rules live here (id checks, privacy,
// automatic deletion); the reading and writing is in ./db (Supabase, or files without setup).
import { randomUUID } from "node:crypto";
import { db } from "./db";
import type { ScanFilter } from "./db/types";
import type { Checklist, DataImport, DataSource, Lead, OwnerSiteData, Scan, ScanBrief, ScanMode, SiteSettings, SiteView, Viewport } from "./types";

// Ids are UUIDs; reject anything else before it reaches the storage.
const ID_PATTERN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

function checkId(id: string): string {
  if (!ID_PATTERN.test(id)) throw new Error("Invalid id");
  return id;
}

/** A scan as sent to the browser: owner ids removed. */
export function publicScan<T extends { owners?: string[] }>(scan: T): Omit<T, "owners"> {
  const rest = { ...scan };
  delete rest.owners;
  return rest;
}

export const saveScan = (scan: Scan) => db().saveScan((checkId(scan.id), scan));
export const getScan = async (id: string) => (ID_PATTERN.test(id) ? db().getScan(id) : null);
/** Newest first, without the findings. */
export const listScans = (filter?: ScanFilter) => db().listScans(filter);

export async function createScan(input: {
  url: string;
  mode: ScanMode;
  maxPages: number;
  viewports: Viewport[];
  groupId?: string;
  role?: "primary" | "competitor";
  trigger?: Scan["trigger"];
  owners?: string[];
  brief?: ScanBrief;
  askDetails?: boolean;
}): Promise<Scan> {
  const scan: Scan = {
    id: randomUUID(),
    url: input.url,
    site: new URL(input.url).hostname,
    mode: input.mode,
    maxPages: input.mode === "single" ? 1 : input.maxPages,
    // Desktop only for now, to keep scans quick. To bring mobile back, use
    // input.viewports here and restore the device picker in ScanForm.
    viewports: ["desktop"],
    status: "queued",
    progress: { stage: "Waiting for scanner", pagesDone: 0, pagesTotal: 0 },
    createdAt: new Date().toISOString(),
    pages: [],
    groupId: input.groupId,
    role: input.role ?? "primary",
    trigger: input.trigger ?? "manual",
    brief: input.brief,
    askDetails: input.askDetails,
    owners: input.owners?.length ? [...new Set(input.owners)] : undefined,
  };
  await saveScan(scan);
  return scan;
}

// --- Site settings (competitors, schedule, imported data) -----------------
// Hostnames only: letters, digits, dots, hyphens (and a port colon for local dev).
const SITE_PATTERN = /^[a-z0-9.-]+(:\d+)?$/i;

function checkSite(site: string): string {
  if (!SITE_PATTERN.test(site)) throw new Error("Invalid site");
  return site;
}

export const getSite = async (site: string) => (SITE_PATTERN.test(site) ? db().getSite(site) : null);
export const saveSite = (settings: SiteSettings) => db().saveSite((checkSite(settings.site), settings));
export const listSites = () => db().listSites();

/**
 * Site settings safe to send to the browser. Removes watcher emails, tokens,
 * owner ids and legacy shared imports, then adds only this visitor's own data.
 */
export function siteView(settings: SiteSettings, owner: string | null, mine: OwnerSiteData | null, googleAccount?: string): SiteView {
  // Legacy shared `imports` are dropped here: they were visible to anyone and are never sent out now.
  const { watchers, owners, ...shared } = settings;
  const rest = { ...shared };
  delete rest.imports;
  const canManage = !!owner && !!owners?.includes(owner);
  return {
    ...rest,
    watcherCount: watchers?.filter((w) => w.confirmed !== false).length ?? 0,
    csvHours: csvHours(),
    canManage,
    imports: canManage ? (mine?.imports ?? {}) : {},
    verification:
      canManage && mine?.verification ? { token: mine.verification.token, verified: !!mine.verification.verifiedAt } : undefined,
    google: canManage ? mine?.google : undefined,
    googleAccount: canManage ? googleAccount : undefined,
  };
}

// --- Private per-owner site data (imports, verification, Google connection) ---
const OWNER_PATTERN = /^[a-f0-9]{64}$/;

function checkOwner(owner: string): string {
  if (!OWNER_PATTERN.test(owner)) throw new Error("Invalid owner");
  return owner;
}

export async function getOwnerSite(owner: string, site: string): Promise<OwnerSiteData | null> {
  if (!OWNER_PATTERN.test(owner) || !SITE_PATTERN.test(site)) return null;
  const data = await db().getOwnerSite(owner, site);
  // Expired data is never served, even if the worker hasn't deleted it yet.
  if (data) dropCsvImports(data, isExpired);
  return data;
}

// --- Automatic deletion of uploaded client CSV data ---
const DEFAULT_CSV_HOURS = 24;
/** Hours to keep uploaded CSV data (CLIENT_DATA_HOURS). Invalid or zero values fall back to the default. */
export const csvHours = () => {
  const n = Number(process.env.CLIENT_DATA_HOURS);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_CSV_HOURS;
};

/** An unreadable date counts as expired: deleting too early is safer than keeping client data forever. */
function isExpired(d: DataImport): boolean {
  const at = d.expiresAt ? Date.parse(d.expiresAt) : Date.parse(d.importedAt) + DEFAULT_CSV_HOURS * 3600_000;
  return !(at > Date.now());
}

/** Removes matching CSV imports (never Google API data). Returns how many were removed. */
export function dropCsvImports(data: OwnerSiteData, match: (d: DataImport) => boolean = () => true): number {
  let removed = 0;
  for (const [source, d] of Object.entries(data.imports) as [DataSource, DataImport][]) {
    if (d.via === "api" || !match(d)) continue;
    delete data.imports[source];
    removed++;
  }
  return removed;
}

/**
 * Deletes expired CSV data for every visitor. Run by the worker, so it also covers
 * people who cleared their cookies and can't remove it themselves.
 */
export async function deleteExpiredCsvData(): Promise<number> {
  let removed = 0;
  for (const { owner, data } of await db().listOwnerSites()) {
    const n = dropCsvImports(data, isExpired);
    if (!n) continue;
    // Keep the record only if it still holds something (Google data, site verification).
    if (Object.keys(data.imports).length || data.google || data.verification) await db().saveOwnerSite(owner, data);
    else await db().deleteOwnerSite(owner, data.site);
    removed += n;
  }
  return removed;
}

export const saveOwnerSite = (owner: string, data: OwnerSiteData) => db().saveOwnerSite(checkOwner(owner), (checkSite(data.site), data));

/** Create or update a site's settings from a scan request, keeping imports and schedule. */
export async function upsertSite(input: {
  site: string;
  url: string;
  mode: ScanMode;
  maxPages: number;
  viewports: Viewport[];
  competitors?: string[];
  /** Visitor who asked for this scan; they may manage the site's schedule and data. */
  owner?: string;
}): Promise<SiteSettings> {
  const existing = await getSite(input.site);
  const owners = new Set(existing?.owners ?? []);
  if (input.owner) owners.add(input.owner);
  const settings: SiteSettings = {
    schedule: "off",
    ...existing,
    owners: [...owners],
    site: input.site,
    url: input.url,
    mode: input.mode,
    maxPages: input.maxPages,
    viewports: input.viewports,
    competitors: input.competitors ?? existing?.competitors ?? [],
  };
  await saveSite(settings);
  return settings;
}

/**
 * Oldest queued scan that this worker managed to claim. The caller must call
 * releaseScan(id) when finished.
 */
export async function nextQueuedScan(): Promise<Scan | null> {
  for (const id of await db().scanIdsWithStatus("queued")) {
    if (!(await claimScan(id))) continue;
    const scan = await getScan(id);
    if (scan?.status === "queued") return scan;
    await releaseScan(id); // finished between listing and claiming
  }
  return null;
}

// --- Worker claims: if several workers run, only one can take a scan ---
// The worker refreshes its claim every 30s while scanning (touchClaim), so a
// claim untouched for 3 minutes belongs to a worker that crashed or was restarted.
const STALE_CLAIM_MS = 3 * 60 * 1000;
export const claimScan = (id: string) => db().claim(checkId(id));
export const releaseScan = (id: string) => db().release(checkId(id));
/** Heartbeat: mark a claim as still in use. */
export const touchClaim = (id: string) => db().touch(checkId(id));

/** Scans left "running" by a crashed or restarted worker go back to the queue. Run on start and every minute. */
export async function requeueStale(): Promise<number> {
  let count = 0;
  for (const id of await db().scanIdsWithStatus("running")) {
    const age = await db().claimAge(id);
    if (age !== null && age < STALE_CLAIM_MS) continue; // another worker is still on it
    await releaseScan(id);
    const scan = await getScan(id);
    if (scan?.status !== "running") continue; // finished while we were checking
    count++;
    scan.status = "queued";
    scan.pages = [];
    scan.progress = { stage: "Waiting for scanner", pagesDone: 0, pagesTotal: 0 };
    await saveScan(scan);
  }
  return count;
}

// --- Leads: personal data (name, email, phone) ---
export const saveLead = (lead: Lead) => db().saveLead((checkId(lead.id), lead));
export const getLead = async (id: string) => (ID_PATTERN.test(id) ? db().getLead(id) : null);
export async function deleteLead(id: string): Promise<void> {
  if (ID_PATTERN.test(id)) await db().deleteLead(id);
}
/**
 * Changes one lead while holding its lock, so it can't undo what the scanner writes at the same
 * moment (that could send a result email twice). Gives up after a few seconds: for small notes only.
 */
export async function updateLead(id: string, change: (lead: Lead) => Lead): Promise<boolean> {
  for (let i = 0; i < 8; i++) {
    if (await claimScan(id)) {
      try {
        const lead = await getLead(id);
        if (lead) await saveLead(change(lead));
        return lead !== null;
      } finally {
        await releaseScan(id);
      }
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}
/** All leads, newest first. */
export const listLeads = () => db().listLeads();
export const leadIdsWithReportDue = () => db().leadIdsWithReportDue();

// Who may open full reports, per browser (hashed owner id). Holds no personal data.
export const hasAccessRecord = (owner: string) => db().hasAccess(checkOwner(owner));
export const grantAccess = (owner: string) => db().grantAccess(checkOwner(owner));

// Which lead a browser belongs to, so the team can see which websites that person checked.
export const getVisitor = (owner: string) => db().getVisitor(checkOwner(owner));
export const linkVisitor = (owner: string, leadId: string) => db().linkVisitor(checkOwner(owner), checkId(leadId));

/** Months to keep a lead (LEAD_MONTHS). Invalid or zero values fall back to 12. */
export const leadMonths = () => {
  const n = Number(process.env.LEAD_MONTHS);
  return Number.isFinite(n) && n > 0 ? n : 12;
};

/**
 * Personal data isn't kept forever: deletes old leads, except clients. Run by the worker.
 */
export async function deleteExpiredLeads(now = Date.now()): Promise<number> {
  let removed = 0;
  const oldest = new Date(now);
  oldest.setMonth(oldest.getMonth() - leadMonths());
  for (const lead of await listLeads()) {
    if (lead.status === "client" || !(Date.parse(lead.verifiedAt ?? lead.createdAt) < oldest.getTime())) continue;
    await deleteLead(lead.id);
    removed++;
  }
  return removed;
}

// --- Fix checklists and cached AI explanations ---
export const getChecklist = async (scanId: string): Promise<Checklist> => (await db().getChecklist(checkId(scanId))) ?? { items: {} };
export const saveChecklist = (scanId: string, list: Checklist) => db().saveChecklist(checkId(scanId), list);
export const getAiExplanations = (scanId: string) => db().getAi(checkId(scanId));
export const saveAiExplanation = (scanId: string, key: string, text: string) => db().saveAi(checkId(scanId), key, text);
export const saveShots = (scanId: string, shots: Record<string, string>) => db().saveShots(checkId(scanId), shots);
/** Keys are 16 hex characters (scanner/shots.ts); anything else is not a picture. */
export const getShot = async (scanId: string, key: string) => (/^[0-9a-f]{16}$/.test(key) ? db().getShot(checkId(scanId), key) : null);
