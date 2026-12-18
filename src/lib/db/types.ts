// What the app needs from its storage. Two versions: files.ts (no setup, one computer) and
// supabase.ts. Both throw when storage can't be reached; null always means "not there".
import type { Checklist, Lead, OwnerSiteData, Scan, ScanListItem, SiteSettings } from "../types";

export interface ScanFilter {
  owner?: string;
  site?: string;
  groupId?: string;
}

export interface Db {
  saveScan(scan: Scan): Promise<void>;
  getScan(id: string): Promise<Scan | null>;
  /** Newest first. */
  listScans(filter?: ScanFilter): Promise<ScanListItem[]>;
  /** Oldest first. */
  scanIdsWithStatus(status: "queued" | "running"): Promise<string[]>;

  /** Only one worker can hold a claim. Works for any id, not just scans. */
  claim(id: string): Promise<boolean>;
  release(id: string): Promise<void>;
  touch(id: string): Promise<void>;
  /** Milliseconds since the claim was last refreshed, or null without a claim. */
  claimAge(id: string): Promise<number | null>;

  getSite(site: string): Promise<SiteSettings | null>;
  saveSite(settings: SiteSettings): Promise<void>;
  listSites(): Promise<SiteSettings[]>;

  getOwnerSite(owner: string, site: string): Promise<OwnerSiteData | null>;
  saveOwnerSite(owner: string, data: OwnerSiteData): Promise<void>;
  deleteOwnerSite(owner: string, site: string): Promise<void>;
  listOwnerSites(): Promise<{ owner: string; data: OwnerSiteData }[]>;

  saveLead(lead: Lead): Promise<void>;
  getLead(id: string): Promise<Lead | null>;
  deleteLead(id: string): Promise<void>;
  /** Newest first. */
  listLeads(): Promise<Lead[]>;
  /** Leads still waiting for their report by email. */
  leadIdsWithReportDue(): Promise<string[]>;

  hasAccess(owner: string): Promise<boolean>;
  grantAccess(owner: string): Promise<void>;
  getVisitor(owner: string): Promise<{ leadId: string } | null>;
  linkVisitor(owner: string, leadId: string): Promise<void>;

  getChecklist(scanId: string): Promise<Checklist | null>;
  saveChecklist(scanId: string, list: Checklist): Promise<void>;
  getAi(scanId: string): Promise<Record<string, string>>;
  saveAi(scanId: string, key: string, text: string): Promise<void>;

  /** Element pictures (base64 JPEG), stored apart from the scan so listing scans stays fast. */
  saveShots(scanId: string, shots: Record<string, string>): Promise<void>;
  getShot(scanId: string, key: string): Promise<string | null>;
}

export const listItem = ({ id, url, site, mode, status, createdAt, finishedAt, summary, error, groupId, role, trigger, owners, askDetails }: Scan): ScanListItem => ({
  id, url, site, mode, status, createdAt, finishedAt, summary, error, groupId, role, trigger, owners, askDetails,
});
