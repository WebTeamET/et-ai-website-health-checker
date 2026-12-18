// The full report opens after a visitor gives their details (guided version, which asked its questions
// first), or their details and a few answers (home page version). Until then the server sends only a preview, so the rest can't be
// read from the page source or the API either.
import { currentOwner, isOwner } from "./owner";
import { blocksAction, GOALS } from "./brief";
import { isAdmin } from "./admin";
import { teamFixes } from "./fixes";
import { guidanceFor, plainTitle } from "./guidance";
import { countBy, groupIssues } from "./group";
import { buildRoadmap } from "./roadmap";
import { getLead, getScan, getVisitor, hasAccessRecord, publicScan } from "./store";
import type { ContactDetails, PublicScan, Scan } from "./types";

/** On unless LEAD_GATE=off. */
export const gateOn = () => process.env.LEAD_GATE !== "off";

/** May this visitor see this full report? Signed-in staff always can, without any questions. */
export async function hasAccess(scanOrId: Scan | string): Promise<boolean> {
  if (!gateOn() || (await isAdmin())) return true;
  const owner = await currentOwner();
  if (owner === null) return false;
  const scan = typeof scanOrId === "string" ? await getScan(scanOrId) : scanOrId;
  if (!scan || (await detailsPending(owner))(scan)) return false;
  // Guided scans need only their details: the questions came first. Home page scans also need the answers.
  return (await hasAccessRecord(owner)) || (Boolean(scan.brief) && (await getVisitor(owner)) !== null);
}

/**
 * Which of this visitor's own scans still wait for their details. Every new scan asks, so the
 * team sees each enquiry; older scans ask only if we don't know this browser at all.
 */
export async function detailsPending(owner: string | null): Promise<(scan: Pick<Scan, "id" | "owners" | "askDetails">) => boolean> {
  if (owner === null || !gateOn() || (await isAdmin())) return () => false;
  const visitor = await getVisitor(owner);
  const lead = visitor && (await getLead(visitor.leadId));
  const given = new Set([...(lead?.scanIds ?? []), ...(lead?.earlierScanIds ?? [])]);
  const known = Boolean(visitor) || (await hasAccessRecord(owner));
  return (scan) => isOwner(scan.owners, owner) && (scan.askDetails ? !given.has(scan.id) : !known);
}

/** What this browser's visitor told us before, to fill in the form for them. */
async function knownContact(owner: string): Promise<ContactDetails | undefined> {
  const visitor = await getVisitor(owner);
  const lead = visitor && (await getLead(visitor.leadId));
  return lead ? { name: lead.name ?? "", email: lead.email, company: lead.company ?? "", contactOk: lead.contactOk } : undefined;
}

/** True if this browser's visitor already gave their name, so the questions can skip it. */
export async function nameKnown(): Promise<boolean> {
  const owner = await currentOwner();
  const visitor = owner && (await getVisitor(owner));
  return Boolean(visitor && (await getLead(visitor.leadId))?.name);
}

/** The scan as this visitor may see it: complete, or the free preview. */
export async function scanForVisitor(scan: Scan): Promise<PublicScan> {
  const full = publicScan(scan);
  // The person who started the scan gives or confirms their details first: no score or findings until then.
  const owner = await currentOwner();
  if (owner && (await detailsPending(owner))(scan)) {
    return { ...full, askContact: true, knownContact: await knownContact(owner), pages: [], journey: undefined, publicData: undefined, summary: undefined };
  }

  if (await hasAccess(scan)) {
    const fixes = await teamFixes(scan.pages.flatMap((p) => p.issues));
    if (fixes) return { ...full, fixes };
    // Rule guides explain the fix, so visitors don't get those links either.
    return { ...full, knownContact: owner ? await knownContact(owner) : undefined, pages: scan.pages.map((p) => ({ ...p, issues: p.issues.map((i) => ({ ...i, helpUrl: undefined })) })) };
  }

  const roadmap = buildRoadmap(groupIssues(scan.pages.flatMap((p) => p.issues)), {}, scan.brief);
  const all = [...roadmap.now, ...roadmap.next, ...roadmap.later].map((r) => r.issue);
  const goal = scan.brief && GOALS[scan.brief.goal];
  return {
    ...full,
    pages: [], // findings, code samples and fixes stay on the server
    journey: undefined,
    publicData: full.publicData && { ...full.publicData, sitemap: full.publicData.sitemap && { ...full.publicData.sitemap, urls: undefined } },
    locked: {
      nameKnown: await nameKnown(),
      urgency: countBy(all, (i) => i.releaseGroup),
      areas: countBy(all, (i) => i.domain ?? "accessibility"),
      total: all.length,
      goalCount: goal && all.filter(goal.matches).length,
      actionCount: all.filter((i) => blocksAction(i, scan.brief)).length,
      urgent: goal && all.filter((i) => i.releaseGroup === "blocker" && !goal.matches(i)).length,
      top: all.slice(0, 3).map((i) => ({ title: plainTitle(i.ruleId, i.title), why: guidanceFor(i.ruleId, i.category).consequence })),
      hours: [Math.round(roadmap.hours[0]), Math.round(roadmap.hours[1])],
    },
  };
}

/** For API routes that return or change report details. */
export const lockedResponse = () => Response.json({ error: "Answer a few questions to open the full report." }, { status: 403 });
