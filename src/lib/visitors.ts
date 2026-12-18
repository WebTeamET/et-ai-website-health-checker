// Every website people checked, with how far each visitor got. For the team page only.
import { getScan, getVisitor, listLeads, listScans } from "./store";
import { briefLabel } from "./brief";
import { overallHealth } from "./scoring";
import { repairSummary } from "./repair";
import type { Lead, ScanListItem } from "./types";

export type Stage = "scanned" | "email" | "opened" | "repair";

export interface CheckedSite {
  key: string;
  site: string;
  scanId: string;
  last: string;
  scans: number;
  stage: Stage;
  health?: number;
  top: string[];
  failed: boolean;
  /** What they told us in the guided version. */
  wants?: string;
  person?: { name?: string; email: string; contactOk: boolean };
}

/** Everything one person scanned, so a returning client stands out. */
export interface Activity {
  total: number;
  last: string;
  sites: { site: string; scanId: string; scans: number; last: string }[];
}

const MAX_ROWS = 200;
const MAX_BROWSERS = 500;
const RANK: Record<NonNullable<Lead["kind"]>, number> = { repair: 3, access: 2, report: 1, scan: 1 };
const rank = (l: Lead) => RANK[l.kind ?? "report"];

/** One row per visitor and website, newest first. */
export async function checkedSites(): Promise<{ rows: CheckedSite[]; total: number; activity: Record<string, Activity> }> {
  const [scans, leads] = await Promise.all([listScans(), listLeads()]);
  // Only scans a person started themselves, not benchmarks, automatic re-scans or our own checks.
  const own = scans.filter((s) => s.role !== "competitor" && s.trigger !== "schedule" && s.trigger !== "team");
  // Whose scan is it? The details given for that scan; for older scans, whoever used that browser.
  const owners = [...new Set(own.map((s) => s.owners?.[0]))].filter((o) => o !== undefined).slice(0, MAX_BROWSERS);
  const visitors = new Map(await Promise.all(owners.map(async (o) => [o, await getVisitor(o)] as const)));
  const givenFor = new Map(leads.flatMap((l) => (l.scanIds ?? []).map((id) => [id, l.id] as const)));
  const leadIdOf = (s: ScanListItem) => givenFor.get(s.id) ?? visitors.get(s.owners?.[0] ?? "")?.leadId;

  const groups = new Map<string, ScanListItem[]>();
  for (const s of own) {
    const key = `${s.owners?.[0] ?? "unknown"}|${leadIdOf(s) ?? ""}|${s.site}`;
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  const recent = [...groups.values()].slice(0, MAX_ROWS);
  // listScans is newest first, so each group's first scan is its latest.
  const rows = await Promise.all(
    recent.map(async (list, i): Promise<CheckedSite> => {
      const leadId = leadIdOf(list[0]);
      const ids = new Set(list.map((s) => s.id));
      // This visitor's own details, or a request sent from one of these reports.
      const lead = leads.filter((l) => l.id === leadId || ids.has(l.scanId)).sort((a, b) => rank(b) - rank(a))[0];
      const latest = list.find((s) => s.status === "done") ?? list[0];
      const scan = latest.status === "done" ? await getScan(latest.id) : null;
      return {
        key: String(i), // the owner hash stays on the server
        site: latest.site,
        scanId: latest.id,
        last: list[0].createdAt,
        scans: list.length,
        stage: !lead ? "scanned" : lead.kind === "repair" ? "repair" : lead.kind === "access" ? "opened" : "email",
        health: scan?.summary ? overallHealth(scan) : undefined,
        top: scan?.summary ? repairSummary(scan).top : [],
        wants: scan?.brief && (["goal", "site", "action"] as const).map((k) => briefLabel(k, scan.brief![k])).filter(Boolean).join(" · "),
        failed: latest.status === "failed",
        person: lead && { name: lead.name, email: lead.email, contactOk: lead.contactOk },
      };
    }),
  );
  // Counted per email address, so someone using a phone and a laptop is still one person.
  const emailOf = new Map(leads.map((l) => [l.id, l.email]));
  const byEmail = new Map<string, Activity>();
  for (const list of groups.values()) {
    const email = emailOf.get(leadIdOf(list[0]) ?? "");
    if (!email) continue;
    const a = byEmail.get(email) ?? { total: 0, last: "", sites: [] };
    a.total += list.length;
    if (list[0].createdAt > a.last) a.last = list[0].createdAt;
    const same = a.sites.find((s) => s.site === list[0].site);
    if (!same) a.sites.push({ site: list[0].site, scanId: list[0].id, scans: list.length, last: list[0].createdAt });
    else {
      same.scans += list.length;
      if (list[0].createdAt > same.last) Object.assign(same, { scanId: list[0].id, last: list[0].createdAt });
    }
    byEmail.set(email, a);
  }
  const activity = Object.fromEntries(leads.flatMap((l) => (byEmail.has(l.email) ? [[l.id, byEmail.get(l.email)!]] : [])));
  return { rows, total: groups.size, activity };
}
