// Email sending for the report, lead alerts and monthly change alerts.
//
// Uses Resend's HTTP API when RESEND_API_KEY and EMAIL_FROM are set (no extra
// package). Without them, emails are written to DATA_DIR/outbox so local testing
// works, and callers are told the email was NOT sent, so the UI never claims it was.
import { promises as fs } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { Lead, Scan } from "./types";
import type { RepairSummary } from "./repair";
import { timeLabel } from "./roadmap";
import type { ScanDiff } from "./diff";
import { answerLabel, answeredQuestions, leadHeat } from "./lead-questions";
import { DOMAIN_LABELS } from "./rules";

export interface Email {
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
}

// Total emails the app may send per hour, whoever asks. Stops the forms being used as a spam relay.
export const EMAILS_PER_HOUR = Number(process.env.EMAILS_PER_HOUR ?? 100);

export const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[a-z]{2,}$/i;

export const emailConfigured = () => Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);

const outboxDir = () => path.join(process.env.DATA_DIR ?? path.join(process.cwd(), "data"), "outbox");

export async function sendEmail(email: Email): Promise<{ sent: boolean }> {
  if (!emailConfigured()) {
    if (process.env.VERCEL) return { sent: false }; // files can't be written there
    const dir = outboxDir();
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, `${Date.now()}-${randomUUID().slice(0, 8)}.json`), JSON.stringify(email, null, 2));
    return { sent: false };
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM,
      to: [email.to],
      subject: email.subject,
      html: email.html,
      text: email.text,
      ...(email.replyTo ? { reply_to: email.replyTo } : {}),
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Email provider returned ${res.status}`);
  return { sent: true };
}

/** Where the team gets every lead: the support inbox. */
export const leadInbox = () => process.env.LEAD_NOTIFY_EMAIL || undefined;

/** Public address of this tool, for links inside emails. */
export const appUrl = (fallback?: string) => (process.env.APP_URL || fallback || "http://localhost:3000").replace(/\/+$/, "");

// ---- Templates -------------------------------------------------------------
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function layout(title: string, body: string, footer: string) {
  return `<!doctype html><html><body style="margin:0;background:#f5f6f8;font-family:-apple-system,Segoe UI,Roboto,sans-serif;color:#141414">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:16px;overflow:hidden">
<tr><td style="background:#141414;color:#f0b429;padding:18px 28px;font-size:13px;letter-spacing:.12em;text-transform:uppercase">Website Health Check · Encircle Technologies</td></tr>
<tr><td style="padding:28px;font-size:16px;line-height:1.6"><h1 style="margin:0 0 12px;font-size:22px;font-weight:600">${title}</h1>${body}</td></tr>
<tr><td style="padding:18px 28px;border-top:1px solid #eceef1;font-size:13px;color:#5f6670;line-height:1.5">${footer}</td></tr>
</table></td></tr></table></body></html>`;
}

const button = (href: string, label: string) =>
  `<p style="margin:24px 0"><a href="${esc(href)}" style="background:#f0b429;color:#141414;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:10px;display:inline-block">${esc(label)}</a></p>`;

const HONEST =
  "Automated checks find only part of accessibility issues and can't confirm full WCAG 2.2 AA conformance. Security checks are passive.";

export function reportEmail(
  scan: Scan,
  base: string,
  opts: { name?: string; watch: boolean; confirm?: string; alreadyWatching?: boolean },
): Email {
  const s = scan.summary!;
  const report = `${base}/scans/${scan.id}/report`;
  const checklist = `${base}/scans/${scan.id}/fixes`;
  const scores = (["accessibility", "security", "errors"] as const)
    .map((d) => `<tr><td style="padding:6px 0">${DOMAIN_LABELS[d]}</td><td align="right" style="font-weight:600">${s.scores?.[d] ?? "—"}/100</td></tr>`)
    .join("");
  const hello = opts.name ? `Hi ${esc(opts.name)},` : "Hi,";
  // Monthly emails only start after the person confirms from their own inbox.
  const watchLine = !opts.watch
    ? ""
    : opts.confirm
      ? `<p>You asked for monthly re-scans of <strong>${esc(scan.site)}</strong>. Please confirm, so we know it was you:</p>${button(opts.confirm, "Confirm monthly emails")}<p style="font-size:14px;color:#5f6670">Didn't ask for this? Ignore this email and you won't hear from us again.</p>`
      : `<p>You're already getting monthly re-scans of <strong>${esc(scan.site)}</strong>.</p>`;
  const html = layout(
    `Your report for ${esc(scan.site)}`,
    `<p>${hello}</p><p>Here's your website health report. ${s.byRelease.blocker ? `<strong>${s.byRelease.blocker} launch blocker${s.byRelease.blocker === 1 ? "" : "s"}</strong> need attention first.` : "There are no launch blockers."}</p>
<table role="presentation" width="100%" style="font-size:15px;border-top:1px solid #eceef1;border-bottom:1px solid #eceef1;margin:16px 0">${scores}</table>
${button(report, "Open the full report")}
<p>Working through the fixes with your team? Share the <a href="${esc(checklist)}" style="color:#8d6500">fix checklist</a> so everyone can tick items off.</p>${watchLine}`,
    HONEST,
  );
  const watchText = opts.confirm
    ? `\nConfirm monthly re-scans of ${scan.site}: ${opts.confirm}\n(Didn't ask for this? Ignore this email.)\n`
    : opts.watch
      ? `\nYou're already getting monthly re-scans of ${scan.site}.\n`
      : "";
  const text = `${hello}\n\nYour website health report for ${scan.site}:\n${report}\n\nFix checklist: ${checklist}\n${watchText}\n${HONEST}`;
  return { to: "", subject: `Your website health report: ${scan.site}`, html, text };
}

export function leadNotifyEmail(scan: Scan, base: string, lead: { email: string; name?: string; company?: string; contactOk: boolean; watch: boolean; scanIds?: string[] }): Email {
  const s = scan.summary; // missing when the scan failed: the enquiry still counts
  const times = lead.scanIds?.length ?? 0;
  const lines = [
    `Site: ${scan.site}`,
    `Email: ${lead.email}${lead.name ? ` (${lead.name})` : ""}`,
    ...(lead.company ? [`Company website: ${lead.company}`] : []),
    ...(times > 1 ? [`Returning visitor: this is scan number ${times}`] : []),
    `Happy to be contacted: ${lead.contactOk ? "yes" : "no, report only"}`,
    `Monthly re-scan: ${lead.watch ? "yes" : "no"}`,
    ...(s
      ? [`Health: accessibility ${s.scores?.accessibility}, security ${s.scores?.security}, errors ${s.scores?.errors}`, `Launch blockers: ${s.byRelease.blocker}`, `Report: ${base}/scans/${scan.id}/report`]
      : [`The scan failed: ${scan.error ?? "the page could not be opened"}`]),
    `All leads: ${base}/leads`,
  ];
  return {
    to: "",
    subject: `${times > 1 ? `Returning lead (scan ${times})` : "New health-check lead"}: ${scan.site}${lead.contactOk ? "" : " (report only)"}`,
    html: layout("New Website Health Check lead", lines.map((l) => `<p style="margin:4px 0">${esc(l)}</p>`).join(""), "Only contact people who said yes."),
    text: lines.join("\n"),
    replyTo: lead.contactOk ? lead.email : undefined,
  };
}

/** Tells Encircle that someone asked for a repair plan, with what they need fixed. */
export function repairNotifyEmail(scan: Scan, base: string, lead: Lead, summary: RepairSummary): Email {
  const s = scan.summary!;
  const lines = [
    `Site: ${scan.site}`,
    `Name: ${lead.name}`,
    `Email: ${lead.email}`,
    ...(lead.phone ? [`Phone: ${lead.phone}`] : []),
    ...(lead.message ? [`Message: ${lead.message}`] : []),
    `Scores: accessibility ${s.scores?.accessibility ?? "-"}, security ${s.scores?.security ?? "-"}, errors ${s.scores?.errors ?? "-"}, SEO ${s.scores?.seo ?? "-"}`,
    `Launch blockers: ${s.byRelease.blocker}`,
    ...summary.top.map((t, i) => `Fix ${i + 1}: ${t}`),
    `Rough effort: ${timeLabel(summary.hours)} for ${summary.total} items (automatic estimate)`,
    `Report: ${base}/scans/${scan.id}`,
  ];
  return {
    to: "",
    subject: `Repair plan request: ${scan.site}`,
    html: layout("New repair plan request", lines.map((l) => `<p style="margin:4px 0;white-space:pre-line">${esc(l)}</p>`).join(""), "This person asked to be contacted. Reply to this email to answer them."),
    text: lines.join("\n"),
    replyTo: lead.email,
  };
}

/** Sent when the scan finishes, to someone who left their email while waiting. */
export function scanReadyEmail(scan: Scan, base: string, name: string | undefined, health: number, top: string[]): Email {
  const link = `${base}/?scan=${scan.id}`;
  const list = top.map((t) => `<li>${esc(t)}</li>`).join("");
  return {
    to: "",
    subject: `Your website score: ${health}/100 for ${scan.site}`,
    html: layout(
      `${esc(scan.site)} scored ${health}/100`,
      `<p>${name ? `Hi ${esc(name)},` : "Hi,"}</p><p>Your website check is ready.</p>${top.length ? `<p style="margin-bottom:0"><strong>Fix these first</strong></p><ol style="padding-left:20px;margin:8px 0">${list}</ol>` : ""}${button(link, "See my report")}`,
      `${HONEST}<br>Didn't ask for this? Ignore this email. We won't send more.`,
    ),
    text: `${name ? `Hi ${name},` : "Hi,"}\n\n${scan.site} scored ${health}/100.\n${top.map((t, i) => `${i + 1}. ${t}`).join("\n")}\n\nSee your report: ${link}\n\n${HONEST}\nDidn't ask for this? Ignore this email.`,
  };
}

/** Tells Encircle about a visitor who answered the questions. */
export function accessNotifyEmail(scan: Scan, base: string, lead: Lead): Email {
  const heat = leadHeat(lead).toUpperCase();
  const s = scan.summary!;
  const lines = [
    `Website: ${scan.site}`,
    `Name: ${lead.name}`,
    `Email: ${lead.email}`,
    ...(lead.phone ? [`Phone: ${lead.phone}`] : []),
    ...(lead.company ? [`Company website: ${lead.company}`] : []),
    `May we contact them: ${lead.contactOk ? "YES" : "NO"}`,
    ...(lead.answers ? answeredQuestions(lead.answers) : []).map((q) => `${q.label}: ${answerLabel(q.id, lead.answers?.[q.id])}`),
    `Scores: accessibility ${s.scores?.accessibility ?? "-"}, security ${s.scores?.security ?? "-"}, errors ${s.scores?.errors ?? "-"}, SEO ${s.scores?.seo ?? "-"}`,
    ...(lead.top ?? []).map((t, i) => `Problem ${i + 1}: ${t}`),
    `All leads: ${base}/leads`,
  ];
  return {
    to: "",
    subject: `${heat} lead: ${scan.site}${lead.contactOk ? "" : " (do not contact)"}`,
    html: layout(`${heat} lead`, lines.map((l) => `<p style="margin:4px 0">${esc(l)}</p>`).join(""), "Only contact people who said yes."),
    text: lines.join("\n"),
    replyTo: lead.contactOk ? lead.email : undefined,
  };
}

export function changeAlertEmail(scan: Scan, diff: ScanDiff | null, base: string, unsubscribe: string): Email {
  const report = `${base}/scans/${scan.id}`;
  const list = (items: string[], color: string) =>
    items.length
      ? `<ul style="padding-left:20px;margin:8px 0;color:${color}">${items.slice(0, 8).map((i) => `<li>${esc(i)}</li>`).join("")}${items.length > 8 ? `<li>…and ${items.length - 8} more</li>` : ""}</ul>`
      : "";
  const headline = !diff
    ? `First monthly check of ${scan.site}`
    : diff.added.length
      ? `${diff.added.length} new error${diff.added.length === 1 ? "" : "s"} on ${scan.site}`
      : diff.fixed.length
        ? `${diff.fixed.length} fixed on ${scan.site}, nothing new`
        : `No change on ${scan.site}`;
  const body = diff
    ? `<p>Score: <strong>${diff.scoreFrom} → ${diff.scoreTo}</strong> since ${new Date(diff.fromDate).toLocaleDateString("en-GB")}.</p>
${diff.added.length ? `<p style="margin-bottom:0"><strong>New</strong></p>${list(diff.added, "#9a1c1c")}` : ""}
${diff.fixed.length ? `<p style="margin-bottom:0"><strong>Fixed</strong></p>${list(diff.fixed, "#1f6b45")}` : ""}
<p>${diff.stillOpen} still open.</p>`
    : `<p>This scan is the starting point. Next month we'll show what changed.</p>`;
  const html = layout(esc(headline), `${body}${button(report, "See this month's report")}`, `${HONEST}<br><a href="${esc(unsubscribe)}" style="color:#5f6670">Stop monthly emails</a>`);
  const text = `${headline}\n\n${diff ? `Score ${diff.scoreFrom} -> ${diff.scoreTo}\nNew: ${diff.added.join("; ") || "none"}\nFixed: ${diff.fixed.join("; ") || "none"}\n` : ""}\n${report}\n\nStop monthly emails: ${unsubscribe}`;
  return { to: "", subject: headline, html, text };
}
