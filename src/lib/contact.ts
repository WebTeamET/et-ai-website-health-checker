// The details a visitor gives for their scan: in the popup (home page) or before the scan (audit-v2).
import { randomUUID } from "node:crypto";
import { emailConfigured, EMAIL_RE, EMAILS_PER_HOUR } from "./email";
import { rateLimited } from "./rate-limit";
import { getLead, getVisitor, linkVisitor, saveLead } from "./store";
import type { ContactDetails, Lead, Scan } from "./types";

const DAY = 24 * 60 * 60 * 1000;

/** Checks what was typed. Returns an error message when something is missing. */
export function readContact(raw: unknown): ContactDetails | string {
  const b = (raw ?? {}) as Record<string, unknown>;
  // The name goes into an email to an unchecked address, so it must not be able to carry a link.
  const name = String(b.name ?? "").replace(/[/:@<>\\]/g, " ").replace(/\./g, ". ").replace(/\s+/g, " ").trim().slice(0, 40);
  const email = String(b.email ?? "").trim().toLowerCase();
  if (!name) return "Enter your first name.";
  if (!EMAIL_RE.test(email) || email.length > 200) return "Enter a valid email address.";
  return { name, email, company: String(b.company ?? "").trim().slice(0, 200), contactOk: b.contactOk === true };
}

// The address isn't checked, so cap what one inbox can receive. Over a cap: no email, but the scan still runs.
// No cap while testing without an email service: nothing leaves this computer then.
const emailCapped = (email: string, ip: string) =>
  !(process.env.NODE_ENV === "development" && !emailConfigured()) &&
  (rateLimited(`email:${ip}`, 1, 10) || rateLimited(`email-to:${email}`, 1, 10, DAY) || rateLimited("email:all", 1, EMAILS_PER_HOUR));

const MAX_SCAN_IDS = 300;
/** Adds a scan to the list of scans someone gave their details for. */
export const addScanId = (ids: string[] | undefined, id: string) => [...new Set([...(ids ?? []), id])].slice(-MAX_SCAN_IDS);

/** Adds a scan to the results still to be emailed, keeping any that haven't gone out yet. */
const addDue = (due: string | undefined, scanId: string) => [...new Set([...(due?.split(",") ?? []), scanId])].join(",");

/**
 * Saves who started a scan. The worker emails them the result when it's done, and tells the team.
 * `shared`: they opened someone else's report from a link, so it isn't counted as their scan.
 */
export async function saveContact(owner: string, scan: Scan, { name, email, company, contactOk }: ContactDetails, ip: string, shared = false): Promise<Lead> {
  // Only this browser's own lead is updated, never someone else's with the same address.
  // Another email in the same browser is another person: they get their own lead.
  const visitor = await getVisitor(owner);
  const last = visitor ? await getLead(visitor.leadId) : null;
  const known = last?.email === email ? last : null;
  const capped = shared || emailCapped(email, ip);
  const base: Lead = known ?? { id: randomUUID(), kind: "scan", email, contactOk, watch: false, scanId: scan.id, site: scan.site, createdAt: new Date().toISOString(), earlierScanIds: last ? [...(last.earlierScanIds ?? []), ...(last.scanIds ?? [])].slice(-MAX_SCAN_IDS) : undefined };
  const lead: Lead = { ...base, name, company: company || base.company, contactOk, scanIds: shared ? base.scanIds : addScanId(base.scanIds, scan.id), reportDue: capped ? base.reportDue : addDue(base.reportDue, scan.id) };
  await saveLead(lead);
  await linkVisitor(owner, lead.id);
  return lead;
}
