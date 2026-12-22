"use client";

// Private list of leads: who they are, what they said, and how far we got with them.
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { answerLabel, answeredQuestions, leadHeat, nextStep, type Heat } from "@/lib/lead-questions";
import { interestedIn } from "@/lib/interest";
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
// One row per lead on wide screens; the same cells stack on narrow ones.
const LEAD_COLS = "@4xl:grid @4xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1.1fr)_minmax(0,1.2fr)_130px_150px_88px] @4xl:items-center @4xl:gap-3";
const SITE_COLS = "@4xl:grid @4xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1.4fr)_120px_190px] @4xl:items-start @4xl:gap-4";
const CONTROL = "mt-1 block h-10 w-full rounded-[10px] border border-[#b8bec8] bg-white px-2.5 font-medium @4xl:mt-0";
const CELL_LABEL = "font-medium @4xl:sr-only";

export function AdminLogin() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <form
      className="mx-auto mt-10 max-w-sm space-y-4 rounded-[28px] border border-[#ebe6da] bg-white p-8"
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
      <h1 className="text-2xl font-extrabold tracking-[-0.035em]">Encircle team sign-in</h1>
      <label className="block">
        <span className="text-sm font-medium">Password</span>
        <input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="field mt-1 h-11 w-full" />
      </label>
      {error && (
        <p role="alert" className="text-sm font-medium text-[#9a1c1c]">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy || !password} className="btn-gold">
        {busy ? "Checking…" : "Sign in"}
      </button>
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

  const stats = [
    ["People", newest.size],
    ["Hot", count((l) => leadHeat(l) === "hot")],
    ["Follow up today", count(isDue)],
    ["Clients", count((l) => statusOf(l) === "client")],
  ] as const;
  const views = [
    ["people", "People", newest.size],
    ["sites", "Websites checked", sitesTotal],
  ] as const;

  return (
    <div className="mx-auto grid max-w-[1280px] items-start gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
      <aside className="flex rounded-[20px] border border-[#ebe6da] bg-white flex-col gap-4 p-5 lg:sticky lg:top-6 lg:min-h-[calc(100vh-3rem)]">
        <Link href="/">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logo-dark.svg" alt="Encircle Technologies: Website Health Check" width={104} height={50} className="h-11 w-auto" />
        </Link>
        <nav aria-label="Leads views">
          <ul className="flex flex-wrap gap-1 lg:flex-col">
            {views.map(([id, text, n]) => (
              <li key={id}>
                <button
                  type="button"
                  aria-pressed={tab === id}
                  onClick={() => setTab(id)}
                  className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left font-medium text-muted hover:bg-[#faf7f0] hover:text-ink aria-pressed:bg-[#faf7f0] aria-pressed:text-ink aria-pressed:shadow-[inset_3px_0_0_var(--color-gold)]"
                >
                  {text}
                  <span className="font-mono text-xs font-semibold text-gold-text">{n}</span>
                </button>
              </li>
            ))}
          </ul>
        </nav>
        <div className="flex flex-wrap gap-2 lg:mt-auto lg:flex-col">
          <Link href="/" className="btn-gold">
            Check a website
          </Link>
          <button type="button" onClick={() => change("/api/admin/session", { method: "DELETE" })} className="btn-ghost">
            Sign out
          </button>
        </div>
      </aside>

      <div className="@container min-w-0">
        <p className="ec-eyebrow">Encircle team</p>
        <h1 className="mt-3 text-[clamp(1.8rem,1.3rem+1.6vw,2.75rem)] leading-[1.03] font-extrabold tracking-[-0.045em] text-balance">
          {tab === "people" ? "Your " : "Websites "}
          <span className="ec-mark">{tab === "people" ? "leads" : "checked"}</span>
        </h1>
        <p className="mt-3 max-w-[680px] text-[15px] text-muted">
          While you are signed in, every report opens without questions and shows how to fix each problem.{" "}
          {emailedTo ? (
            <>
              New leads are also emailed to <strong className="font-medium text-ink">{emailedTo}</strong>.
            </>
          ) : (
            "Leads are not emailed to anyone yet: email sending isn't set up."
          )}
        </p>
        <dl className="mt-5 grid grid-cols-2 gap-3 @2xl:grid-cols-4">
          {stats.map(([label, n]) => (
            <div key={label} className="rounded-[18px] border border-[#ebe6da] bg-[#fffaf0] px-6 py-5">
              <dt className="text-sm text-muted">{label}</dt>
              <dd className="mt-1 text-4xl font-extrabold tracking-[-0.04em] tabular-nums">{n}</dd>
            </div>
          ))}
        </dl>
        {error && (
          <p role="alert" className="mt-4 text-sm font-medium text-[#9a1c1c]">
            {error}
          </p>
        )}
        {tab === "sites" && <SitesList sites={sites} total={sitesTotal} />}
        <div hidden={tab !== "people"}>
          <div className={`mt-6 overflow-hidden ${PANEL}`}>
            <div className="flex flex-wrap items-end gap-3 border-b border-[#ebe6da] p-5">
              <label className="block min-w-52 flex-1 text-sm">
                <span className="font-medium">Search</span>
                <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name, email, company or website" className="mt-1 block h-11 w-full rounded-[10px] border border-[#b8bec8] bg-white px-3" />
              </label>
              <Filter label="Type" value={heat} onChange={setHeat} options={[["all", "All types"], ["hot", "Hot"], ["warm", "Warm"], ["cold", "Cold"]]} />
              <Filter label="Status" value={status} onChange={setStatus} options={[["all", "Any status"], ["due", "Follow up today"], ["back", "Scanned 2 or more times"], ...LEAD_STATUSES.map((s): [string, string] => [s, STATUS[s]])]} />
            </div>
            {/* Column titles for the eye only: every control below carries its own label. */}
            <div aria-hidden="true" className={`${TABLE_HEAD} ${LEAD_COLS}`}>
              <span>Lead</span>
              <span>Website</span>
              <span>Next step</span>
              <span>Status</span>
              <span>Follow up on</span>
              <span />
            </div>
            {shown.length === 0 && <p className="p-8 text-center text-muted">{leads.length ? "No leads match." : "No leads yet. They appear here once someone gives their email."}</p>}
            <ul className="divide-y divide-[#ebe6da]">
              {shown.map((l) => {
                const h = HEAT[leadHeat(l)];
                const expanded = open === l.id;
                const who = l.name || l.email;
                return (
                  <li key={l.id} className="p-5 transition-colors hover:bg-[#fffdf7]">
                    <div className={`grid gap-3 @2xl:grid-cols-2 ${LEAD_COLS}`}>
                      <div className="min-w-0">
                        <h2 className="flex flex-wrap items-center gap-2 font-bold tracking-[-0.02em]">
                          <span className="break-words">{l.name || "No name"}</span>
                          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${h.cls}`}>{h.label}</span>
                          {isRepeat(l) && <span className="rounded-full bg-[#eef0f3] px-2.5 py-0.5 text-xs font-semibold text-[#4b525c]">Earlier entry</span>}
                          {cameBack(l) && <span className="rounded-full bg-[#e7f5ee] px-2.5 py-0.5 text-xs font-semibold text-[#1f6b45]">Scanned {activity[l.id].total} times</span>}
                        </h2>
                        <p className="text-sm">
                          <a href={`mailto:${l.email}`} className="break-all text-gold-text underline">
                            {l.email}
                          </a>
                          {l.phone && <span className="block">{l.phone}</span>}
                        </p>
                        <p className={`text-xs font-medium ${l.contactOk ? "text-[#1f6b45]" : "text-[#9a1c1c]"}`}>{l.contactOk ? "✓ Happy to be contacted" : "✕ Do not contact about services"}</p>
                      </div>
                      <div className="min-w-0 text-sm">
                        <a href={`/?scan=${l.scanId}`} className="font-medium break-all underline">
                          {l.site}
                        </a>
                        <p className="text-muted">
                          {l.health !== undefined && `Health ${l.health}/100 · `}
                          {day(l.verifiedAt ?? l.createdAt)}
                        </p>
                      </div>
                      <p className="text-sm">
                        {nextStep(l)}
                        {isDue(l) && <strong className="block font-semibold text-[#9a1c1c]">Follow-up is due</strong>}
                      </p>
                      <label className="block text-sm">
                        <span className={CELL_LABEL}>
                          Status<span className="sr-only"> for {who}</span>
                        </span>
                        <select value={statusOf(l)} onChange={(e) => patch(l, { status: e.target.value })} className={CONTROL}>
                          {LEAD_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {STATUS[s]}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="block text-sm">
                        <span className={CELL_LABEL}>
                          Follow up on<span className="sr-only"> for {who}</span>
                        </span>
                        <input
                          type="date"
                          defaultValue={l.followUpOn ?? ""}
                          // While a year is being typed the browser reports years like 0002: wait for a real one.
                          onChange={(e) => e.target.value >= "2020" && patch(l, { followUpOn: e.target.value })}
                          // Clearing is saved on leaving the field: it's also empty while a date is half typed.
                          onBlur={(e) => !e.target.value && !e.target.validity.badInput && l.followUpOn && patch(l, { followUpOn: "" })}
                          className={CONTROL}
                        />
                      </label>
                      <button type="button" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : l.id)} className="btn-ghost justify-self-start">
                        {expanded ? "Hide" : "Details"}
                        <span className="sr-only"> for {who}</span>
                      </button>
                    </div>
                    {expanded && (
                      <div className="mt-4 rounded-[18px] border border-[#ebe6da] bg-[#fffaf0] p-5 text-sm">
                        <dl className="grid grid-cols-2 gap-3 @2xl:grid-cols-4">
                          {[
                            ["Company", l.company || "—"],
                            ["How they reached us", KIND[l.kind ?? "report"]],
                            ["Email confirmed", l.verifiedAt ? "Yes" : "No"],
                            ["Saved the PDF", l.pdfAt ? day(l.pdfAt) : "No"],
                            ...(l.followUpOn ? [["Follow-up date", day(l.followUpOn)]] : []),
                            ...(l.answers ? answeredQuestions(l.answers).map((a) => [a.label, answerLabel(a.id, l.answers?.[a.id])]) : []),
                          ].map(([label, value]) => (
                            <div key={label}>
                              <dt className="text-muted">{label}</dt>
                              <dd className="font-medium break-words">{value}</dd>
                            </div>
                          ))}
                        </dl>
                        {interestedIn(l).length > 0 && (
                          <p className="mt-3">
                            <span className="text-muted">Interested in:</span> <strong className="font-medium">{interestedIn(l).join(" · ")}</strong>
                          </p>
                        )}
                        {l.message && <p className="mt-3 break-words whitespace-pre-line">“{l.message}”</p>}
                        {l.top && l.top.length > 0 && <p className="mt-3 text-muted">Main problems: {l.top.join(" · ")}</p>}
                        {cameBack(l) && (
                          <div className="mt-3">
                            <h3 className="font-medium">All websites they checked</h3>
                            <ul className="mt-1 space-y-0.5">
                              {activity[l.id].sites.map((s) => (
                                <li key={s.site} className="text-muted">
                                  <a href={`/?scan=${s.scanId}`} className="font-medium break-all text-ink underline">
                                    {s.site}
                                  </a>{" "}
                                  · {s.scans === 1 ? "once" : `${s.scans} times`} · last on {day(s.last)}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => window.confirm(`Delete ${who}? This can't be undone.`) && change(`/api/leads/${l.id}`, { method: "DELETE" })}
                          className="btn-ghost mt-4"
                        >
                          Delete lead<span className="sr-only"> {who}</span>
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
          <p className="mt-4 text-sm text-muted">Leads are deleted automatically after {months} months, except clients. Emails are not checked, so some may be wrong.</p>
        </div>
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
