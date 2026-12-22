"use client";

// Private list of leads: who they are, what they said, and how far we got with them.
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { answerLabel, answeredQuestions, leadHeat, nextStep, type Heat } from "@/lib/lead-questions";
import { OrbitButton } from "./ResultLook";
import { ToolNav } from "./ToolNav";
import { interestedIn } from "@/lib/interest";
import { scoreBand } from "@/lib/scoring";
import { LEAD_STATUSES, type Lead, type LeadStatus } from "@/lib/types";
import type { Activity, CheckedSite, Stage } from "@/lib/visitors";

const HEAT: Record<Heat, { label: string; cls: string }> = {
  hot: { label: "Hot", cls: "bg-[#fdecec] text-[#9a1c1c]" },
  warm: { label: "Warm", cls: "bg-gold-wash text-gold-text" },
  cold: { label: "Cold", cls: "bg-[#eef0f3] text-[#4b525c]" },
};
const STATUS: Record<LeadStatus, string> = { new: "New", contacted: "Contacted", client: "Client", closed: "Not interested" };
const KIND = { access: "Opened the full report", repair: "Asked for a repair plan", report: "Emailed the report", scan: "Gave their email for a scan" };
const STAGE: Record<Stage, { label: string; cls: string }> = {
  scanned: { label: "Only scanned", cls: "bg-[#eef0f3] text-[#4b525c]" },
  email: { label: "Gave email", cls: "bg-gold-wash text-gold-text" },
  opened: { label: "Opened full report", cls: "bg-[#e7f5ee] text-[#1f6b45]" },
  repair: { label: "Asked for repair plan", cls: "bg-[#fdecec] text-[#9a1c1c]" },
};
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

// Same surfaces as the main report: white panel with a warm border, cream table header.
const PANEL = "rounded-[28px] border border-[#ebe6da] bg-white";
const TABLE_HEAD = "hidden border-b border-[#ebe6da] bg-[#fffaf0] px-5 py-3 text-xs font-semibold tracking-wide text-gold-text uppercase";
// The theme's orbit button, a little smaller so it fits in rows and boxes.
const SMALL = "min-h-11! px-5! py-2.5! text-[15px]!";
// One row per website on wide screens; the same cells stack on narrow ones.
const SITE_COLS = "@4xl:grid @4xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1.4fr)_120px_190px] @4xl:items-start @4xl:gap-4";
const CONTROL = "mt-1 block h-10 w-full rounded-[10px] border border-[#b8bec8] bg-white px-2.5 text-sm font-medium @3xl:mt-0";

/** Signed-out screens: the site header, then a box centred on the grid background. */
export function AdminScreen({ children }: { children: React.ReactNode }) {
  return (
    <div className="page-wide relative isolate flex min-h-svh flex-col overflow-hidden bg-white">
      <div aria-hidden="true" className="ec-backdrop absolute inset-0 -z-10" />
      <div aria-hidden="true" className="absolute top-[8%] left-1/2 -z-10 h-[460px] w-[900px] -translate-x-1/2 bg-[radial-gradient(closest-side,rgb(246_196_69/0.24),transparent)]" />
      {/* Wrapped: placed directly in the column, the header would shrink to fit its contents. */}
      <div>
        <ToolNav />
      </div>
      <div className="flex flex-1 flex-col items-center justify-center py-10">
        {/* The ring sits to the left of the name, so the image is nudged left to centre the word over the box. */}
        <Link href="/">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logo-dark.svg" alt="Encircle Technologies: Website Health Check" width={160} height={77} className="h-20 w-auto -translate-x-[11%]" />
        </Link>
        <p className="ec-eyebrow mt-5">Lead admin</p>
        <div className="mt-5 w-full max-w-[334px] rounded-[20px] border border-[#ebe6da] bg-[#fdfaf3] px-6 py-10 shadow-[0_24px_50px_-28px_rgb(60_40_0/0.35)]">{children}</div>
      </div>
    </div>
  );
}

export function AdminLogin() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <form
      className="space-y-4 text-center"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        const res = await fetch("/api/admin/session", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }) }).catch(() => null);
        if (res?.ok) return router.refresh();
        setError((await res?.json().catch(() => null))?.error ?? "Couldn't sign in. Please try again.");
        setBusy(false);
      }}
    >
      <h1 className="sr-only">Encircle team sign-in</h1>
      <label className="block">
        <span className="text-sm font-medium">Password</span>
        <input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="field mt-1 h-11 w-full text-center" />
      </label>
      {error && (
        <p role="alert" className="text-sm font-medium text-[#9a1c1c]">
          {error}
        </p>
      )}
      <OrbitButton gold type="submit" disabled={busy || !password} className="w-full">
        {busy ? "Checking…" : "Sign in"}
      </OrbitButton>
    </form>
  );
}

export function LeadsList({ emailedTo, leads, activity, months, sites, sitesTotal, today }: { /** Support inbox, when email sending works. */ emailedTo?: string; leads: Lead[]; activity: Record<string, Activity>; months: number; sites: CheckedSite[]; sitesTotal: number; today: string }) {
  const router = useRouter();
  const [tab, setTab] = useState<"people" | "sites">("people");
  const [query, setQuery] = useState("");
  const [heat, setHeat] = useState("all");
  const [status, setStatus] = useState("all");
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState("");

  const statusOf = (l: Lead) => l.status ?? "new";
  const isDue = (l: Lead) => !!l.followUpOn && l.followUpOn <= today && statusOf(l) !== "client" && statusOf(l) !== "closed";
  // The same person can have several entries (phone and laptop, or a repair request).
  // Their newest entry shows all their scans; the others say they're the same person.
  const newest = new Map<string, string>();
  for (const l of leads) if (!newest.has(l.email)) newest.set(l.email, l.id);
  const isRepeat = (l: Lead) => newest.get(l.email) !== l.id;
  const cameBack = (l: Lead) => !isRepeat(l) && (activity[l.id]?.total ?? 0) > 1;
  const q = query.trim().toLowerCase();
  const shown = leads.filter(
    (l) =>
      (heat === "all" || leadHeat(l) === heat) &&
      (status === "all" || (status === "due" ? isDue(l) : status === "back" ? cameBack(l) : statusOf(l) === status)) &&
      (!q || [l.name, l.email, l.phone, l.company, l.site].some((v) => v?.toLowerCase().includes(q))),
  );
  const count = (test: (l: Lead) => boolean) => leads.filter(test).length;

  async function change(path: string, init: RequestInit) {
    setError("");
    const res = await fetch(path, init).catch(() => null);
    if (!res?.ok) setError((await res?.json().catch(() => null))?.error ?? "That didn't work. Please try again.");
    router.refresh();
  }

  const patch = (l: Lead, body: { status?: string; followUpOn?: string }) =>
    change(`/api/leads/${l.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

  // One-click filters, each with how many entries it shows.
  const quick = [
    ["all", "All", leads.length],
    ["hot", "Hot", count((l) => leadHeat(l) === "hot")],
    ["warm", "Warm", count((l) => leadHeat(l) === "warm")],
    ["cold", "Cold", count((l) => leadHeat(l) === "cold")],
  ] as const;
  const views = [
    ["people", "People", newest.size],
    ["sites", "Websites checked", sitesTotal],
  ] as const;
  const due = count(isDue);

  return (
    <div className="@container mx-auto mt-8 max-w-[1292px]">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-[clamp(1.8rem,1.3rem+1.6vw,2.5rem)] leading-[1.05] font-extrabold tracking-[-0.045em]">
          Your <span className="ec-mark">leads</span>
        </h1>
        <div className="flex flex-wrap gap-2">
          <OrbitButton gold href="/" className={SMALL}>
            Check a website
          </OrbitButton>
          <OrbitButton type="button" onClick={() => change("/api/admin/session", { method: "DELETE" })} className={SMALL}>
            Sign out
          </OrbitButton>
        </div>
      </div>

      <nav aria-label="Leads views" className="mt-5 flex gap-6 border-b border-[#ebe6da]">
        {views.map(([id, text, n]) => (
          <button
            key={id}
            type="button"
            aria-pressed={tab === id}
            onClick={() => setTab(id)}
            className="-mb-px border-b-[3px] border-transparent pb-2.5 font-semibold text-muted hover:text-ink aria-pressed:border-gold aria-pressed:text-ink"
          >
            {text} <span className="font-mono text-xs text-gold-text">{n}</span>
          </button>
        ))}
      </nav>

      {error && (
        <p role="alert" className="mt-4 text-sm font-medium text-[#9a1c1c]">
          {error}
        </p>
      )}
      {tab === "sites" && <SitesList sites={sites} total={sitesTotal} />}
      <div hidden={tab !== "people"}>
        {due > 0 && (
          <p className="mt-5 flex flex-wrap items-center gap-3 rounded-[18px] border border-[#f0dca8] bg-[#fffaf0] px-5 py-3 font-medium">
            {due === 1 ? "1 follow-up is due today." : `${due} follow-ups are due today.`}
            <button
              type="button"
              onClick={() => {
                setHeat("all");
                setStatus("due");
              }}
              className="font-semibold text-gold-text underline underline-offset-4"
            >
              Show
            </button>
          </p>
        )}
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <div role="group" aria-label="Type" className="flex flex-wrap gap-2">
            {quick.map(([id, text, n]) => (
              <button
                key={id}
                type="button"
                aria-pressed={heat === id}
                onClick={() => setHeat(id)}
                className="h-11 rounded-full border border-[#e4e0d4] bg-white px-4 text-sm font-semibold hover:border-gold aria-pressed:border-gold aria-pressed:bg-gold-wash"
              >
                {text} <span className="font-mono text-xs text-gold-text">{n}</span>
              </button>
            ))}
          </div>
          <label className="min-w-52 flex-1">
            <span className="sr-only">Search</span>
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name, email or website" className="block h-11 w-full rounded-full border border-[#b8bec8] bg-white px-5 text-sm" />
          </label>
          <label>
            <span className="sr-only">Status</span>
            <select value={status} onChange={(e) => setStatus(e.target.value)} className="h-11 rounded-full border border-[#b8bec8] bg-white px-4 text-sm font-medium">
              <option value="all">Any status</option>
              <option value="due">Follow up today</option>
              <option value="back">Scanned 2 or more times</option>
              {LEAD_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS[s]}
                </option>
              ))}
            </select>
          </label>
        </div>

        {shown.length === 0 && <p className={`mt-4 p-8 text-center text-muted ${PANEL}`}>{leads.length ? "No leads match." : "No leads yet. They appear here once someone gives their email."}</p>}
        <ul className={`mt-4 divide-y divide-[#ebe6da] overflow-hidden ${PANEL} ${shown.length ? "" : "hidden"}`}>
          {shown.map((l) => {
            const h = HEAT[leadHeat(l)];
            const expanded = open === l.id;
            const who = l.name || l.email;
            return (
              <li key={l.id} className={expanded ? "bg-[#fffdf7]" : undefined}>
                <div className="grid items-center gap-3 p-5 @3xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1.5fr)_150px_96px] @3xl:gap-5">
                  <div className="min-w-0">
                    <h2 className="flex flex-wrap items-center gap-2 font-bold tracking-[-0.02em]">
                      <span className="break-words">{l.name || "No name"}</span>
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${h.cls}`}>{h.label}</span>
                      {isRepeat(l) && <span className="rounded-full bg-[#eef0f3] px-2.5 py-0.5 text-xs font-semibold text-[#4b525c]">Earlier entry</span>}
                    </h2>
                    <p className="truncate text-sm">
                      <SiteLink site={l.site} />
                    </p>
                  </div>
                  <p className="text-sm">
                    {nextStep(l)}
                    {l.followUpOn && <span className={`block ${isDue(l) ? "font-semibold text-[#9a1c1c]" : "text-muted"}`}>{isDue(l) ? "Follow-up is due" : "Follow up"} · {day(l.followUpOn)}</span>}
                  </p>
                  <label>
                    <span className="sr-only">Status for {who}</span>
                    <select value={statusOf(l)} onChange={(e) => patch(l, { status: e.target.value })} className={CONTROL}>
                      {LEAD_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {STATUS[s]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <OrbitButton type="button" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : l.id)} className={`justify-self-start ${SMALL}`}>
                    {expanded ? "Close" : "Open"}
                    <span className="sr-only"> {who}</span>
                  </OrbitButton>
                </div>
                {expanded && <LeadDetails lead={l} activity={cameBack(l) ? activity[l.id] : undefined} onFollowUp={(d) => patch(l, { followUpOn: d })} onDelete={() => change(`/api/leads/${l.id}`, { method: "DELETE" })} />}
              </li>
            );
          })}
        </ul>
        <p className="mt-4 text-sm text-muted">
          {emailedTo ? `New leads are also emailed to ${emailedTo}. ` : "Email alerts for new leads aren't set up. "}
          Leads are deleted after {months} months, except clients.
        </p>
      </div>
    </div>
  );
}

/** Opens the lead's website in a new tab. */
function SiteLink({ site }: { site: string }) {
  return (
    <a href={`https://${site}`} target="_blank" rel="noopener noreferrer" className="text-gold-text underline underline-offset-2">
      {site}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

/** Everything about one lead in three boxes: reach them, know them, their website. Empty answers are left out. */
function LeadDetails({ lead: l, activity, onFollowUp, onDelete }: { lead: Lead; activity?: Activity; onFollowUp: (day: string) => void; onDelete: () => void }) {
  const who = l.name || l.email;
  const facts: [string, string][] = [
    ["Company", l.company ?? ""],
    ...(l.answers ? answeredQuestions(l.answers).map((a): [string, string] => [a.label === "When" ? "Wants to fix it" : a.label, answerLabel(a.id, l.answers?.[a.id])]) : []),
    ["Came to us by", KIND[l.kind ?? "report"]],
    ["Saved the PDF", l.pdfAt ? day(l.pdfAt) : ""],
  ];
  const interests = interestedIn(l);
  const box = "min-w-0 rounded-[18px] border border-[#ebe6da] bg-white p-5";
  const heading = "text-base font-bold tracking-[-0.02em]";

  return (
    <div className="border-t border-[#ebe6da] p-5 text-sm">
      <div className="grid gap-4 @3xl:grid-cols-3">
        <section className={box}>
          <h3 className={heading}>Contact them</h3>
          <p className={`mt-3 rounded-[10px] px-3 py-2 font-semibold ${l.contactOk ? "bg-[#e7f5ee] text-[#1f6b45]" : "bg-[#fdecec] text-[#9a1c1c]"}`}>
            {l.contactOk ? "✓ You can contact them" : "✕ Do not contact about services"}
          </p>
          <p className="mt-3 break-all font-medium">{l.email}</p>
          {l.phone && <p className="font-medium">{l.phone}</p>}
          {l.contactOk && (
            <div className="mt-3 flex flex-wrap gap-2">
              <OrbitButton gold href={`mailto:${l.email}`} className={SMALL}>
                Send email
              </OrbitButton>
              {l.phone && (
                <OrbitButton href={`tel:${l.phone}`} className={SMALL}>
                  Call
                </OrbitButton>
              )}
            </div>
          )}
          <label className="mt-4 block border-t border-[#ebe6da] pt-4">
            <span className="font-medium">
              Remind me to follow up on<span className="sr-only"> ({who})</span>
            </span>
            <input
              type="date"
              defaultValue={l.followUpOn ?? ""}
              // While a year is being typed the browser reports years like 0002: wait for a real one.
              onChange={(e) => e.target.value >= "2020" && onFollowUp(e.target.value)}
              // Clearing is saved on leaving the field: it's also empty while a date is half typed.
              onBlur={(e) => !e.target.value && !e.target.validity.badInput && l.followUpOn && onFollowUp("")}
              className="mt-2 block h-11 w-full rounded-[10px] border border-[#b8bec8] bg-white px-3 font-medium"
            />
          </label>
        </section>

        <section className={box}>
          <h3 className={heading}>About them</h3>
          <dl className="mt-2 divide-y divide-[#f1ece1]">
            {facts
              .filter(([, value]) => value)
              .map(([label, value]) => (
                <div key={label} className="flex justify-between gap-4 py-2">
                  <dt className="text-muted">{label}</dt>
                  <dd className="min-w-0 text-right font-semibold break-words">{value}</dd>
                </div>
              ))}
          </dl>
          {interests.length > 0 && (
            <>
              <p className="mt-2 text-muted">Looked at</p>
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {interests.map((i) => (
                  <li key={i} className="rounded-full bg-gold-wash px-3 py-1 font-medium">
                    {i}
                  </li>
                ))}
              </ul>
            </>
          )}
          {l.message && <p className="mt-3 rounded-[10px] bg-[#fffaf0] p-3 break-words whitespace-pre-line">“{l.message}”</p>}
        </section>

        <section className={box}>
          <h3 className={heading}>Their website</h3>
          <p className="mt-3 font-medium break-all">
            <SiteLink site={l.site} />
          </p>
          {l.health !== undefined && (
            <p className="mt-1">
              <span className="text-3xl font-extrabold tracking-[-0.04em] tabular-nums">{l.health}</span>
              <span className="text-muted"> / 100 health · {scoreBand(l.health).label}</span>
            </p>
          )}
          {l.top && l.top.length > 0 && (
            <>
              <p className="mt-3 text-muted">Main problems</p>
              <ol className="mt-1 ml-5 list-decimal space-y-1">
                {l.top.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ol>
            </>
          )}
          <OrbitButton href={`/?scan=${l.scanId}`} className={`mt-4 ${SMALL}`}>
            View report
          </OrbitButton>
        </section>
      </div>

      {/* Closed by default: a long list here hides what matters. */}
      {activity && (
        <details className={`mt-4 ${box}`}>
          <summary className="cursor-pointer font-bold">
            Other checks: {activity.total} scans on {activity.sites.length === 1 ? "1 website" : `${activity.sites.length} websites`}
          </summary>
          <ul className="mt-3 divide-y divide-[#f1ece1]">
            {activity.sites.map((s) => (
              <li key={s.site} className="flex flex-wrap justify-between gap-2 py-2">
                <a href={`/?scan=${s.scanId}`} className="min-w-0 font-medium break-all underline">
                  {s.site}
                </a>
                <span className="text-muted">
                  {s.scans === 1 ? "1 scan" : `${s.scans} scans`} · last on {day(s.last)}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}

      <div className="mt-4 text-right">
        <button type="button" onClick={() => window.confirm(`Delete ${who}? This can't be undone.`) && onDelete()} className="font-medium text-[#9a1c1c] underline underline-offset-4">
          Delete lead<span className="sr-only"> {who}</span>
        </button>
      </div>
    </div>
  );
}

function SitesList({ sites, total }: { sites: CheckedSite[]; total: number }) {
  const [stage, setStage] = useState("all");
  const shown = sites.filter((s) => stage === "all" || (stage === "again" ? s.scans > 1 : s.stage === stage));
  return (
    <>
      <div className={`mt-6 overflow-hidden ${PANEL}`}>
        <div className="border-b border-[#ebe6da] p-5">
          <Filter
            label="Show"
            value={stage}
            onChange={setStage}
            options={[["all", "All websites"], ["again", "Scanned 2 or more times"], ...(Object.keys(STAGE) as Stage[]).map((s): [string, string] => [s, STAGE[s].label])]}
          />
        </div>
        <div aria-hidden="true" className={`${TABLE_HEAD} ${SITE_COLS}`}>
          <span>Website</span>
          <span>Who</span>
          <span>Scans</span>
          <span>How far</span>
        </div>
        {shown.length === 0 && <p className="p-8 text-center text-muted">{sites.length ? "No websites match." : "No websites checked yet."}</p>}
        <ul className="divide-y divide-[#ebe6da]">
          {shown.map((s) => (
            <li key={s.key} className={`grid gap-3 p-5 text-sm @2xl:grid-cols-2 ${SITE_COLS}`}>
              <div className="min-w-0">
                <h2 className="text-base font-bold tracking-[-0.02em] break-all">
                  <a href={`/?scan=${s.scanId}`} className="underline underline-offset-4">
                    {s.site}
                  </a>
                </h2>
                <p className="text-muted">{s.failed ? "Scan failed" : s.health !== undefined ? `Health ${s.health}/100` : "Scanning"}</p>
                {s.top.length > 0 && <p className="text-muted">Main problems: {s.top.join(" · ")}</p>}
              </div>
              <div className="min-w-0 break-words">
                {s.person ? (
                  <p>
                    {s.person.name || "No name"} · {s.person.email}
                    {!s.person.contactOk && <span className="font-medium text-[#9a1c1c]"> · Do not contact</span>}
                  </p>
                ) : (
                  <p className="text-muted">{s.scans > 1 ? "Unknown, but they came back. Look at this website first." : "Unknown. Check if the website is a good fit."}</p>
                )}
                {s.wants && <p className="mt-1">Told us: {s.wants}</p>}
              </div>
              <p>
                {s.scans === 1 ? "Once" : `${s.scans} times`}
                <span className="block text-muted">{day(s.last)}</span>
              </p>
              <span className={`justify-self-start rounded-full px-3 py-1 text-xs font-semibold ${STAGE[s.stage].cls}`}>{STAGE[s.stage].label}</span>
            </li>
          ))}
        </ul>
      </div>
      {total > sites.length && <p className="mt-4 text-sm text-muted">Showing the latest {sites.length} of {total}.</p>}
      <p className="mt-4 text-sm text-muted">The person may not own the website they checked. It could be a competitor or a client of theirs.</p>
    </>
  );
}

function Filter({ label, value, options, onChange }: { label: string; value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return (
    <label className="block text-sm">
      <span className="font-medium">
        {label}
      </span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className="mt-1 block h-11 rounded-[10px] border border-[#b8bec8] bg-white pl-3.5 font-medium">
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}
