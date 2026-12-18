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

export function AdminLogin() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <form
      className="card mx-auto mt-10 max-w-sm space-y-4 p-6"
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
      <h1 className="text-xl font-medium">Encircle team sign-in</h1>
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
  const [heat, setHeat] = useState("all");
  const [status, setStatus] = useState("all");
  const [error, setError] = useState("");

  const statusOf = (l: Lead) => l.status ?? "new";
  const isDue = (l: Lead) => !!l.followUpOn && l.followUpOn <= today && statusOf(l) !== "client" && statusOf(l) !== "closed";
  // The same person can have several entries (phone and laptop, or a repair request).
  // Their newest entry shows all their scans; the others say they're the same person.
  const newest = new Map<string, string>();
  for (const l of leads) if (!newest.has(l.email)) newest.set(l.email, l.id);
  const isRepeat = (l: Lead) => newest.get(l.email) !== l.id;
  const cameBack = (l: Lead) => !isRepeat(l) && (activity[l.id]?.total ?? 0) > 1;
  const shown = leads.filter((l) => (heat === "all" || leadHeat(l) === heat) && (status === "all" || (status === "due" ? isDue(l) : status === "back" ? cameBack(l) : statusOf(l) === status)));
  const count = (test: (l: Lead) => boolean) => leads.filter(test).length;

  async function change(path: string, init: RequestInit) {
    setError("");
    const res = await fetch(path, init).catch(() => null);
    if (!res?.ok) setError((await res?.json().catch(() => null))?.error ?? "That didn't work. Please try again.");
    router.refresh();
  }

  const saveFollowUp = (l: Lead, followUpOn: string) =>
    change(`/api/leads/${l.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ followUpOn }) });

  const stats = [
    ["People", newest.size],
    ["Hot", count((l) => leadHeat(l) === "hot")],
    ["Follow up today", count(isDue)],
    ["Clients", count((l) => statusOf(l) === "client")],
  ] as const;

  return (
    <div className="@container mt-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="h-display text-[clamp(2rem,1.4rem+2vw,2.8rem)]">Leads</h1>
        <div className="flex flex-wrap gap-2">
          <Link href="/" className="btn-gold">
            Check a website
          </Link>
          <button type="button" onClick={() => change("/api/admin/session", { method: "DELETE" })} className="btn-ghost">
            Sign out
          </button>
        </div>
      </div>
      <p className="mt-2 text-sm text-muted">While you are signed in, every report opens without questions and shows how to fix each problem.</p>
      <p className="mt-1 text-sm text-muted">
        {emailedTo ? (
          <>
            New leads are also emailed to <strong className="font-medium text-ink">{emailedTo}</strong>. They stay here even if that email is deleted.
          </>
        ) : (
          "Leads are not emailed to anyone yet: email sending isn't set up. Every lead is saved here."
        )}
      </p>
      <dl className="mt-6 grid grid-cols-2 gap-3 @2xl:grid-cols-4">
        {stats.map(([label, n]) => (
          <div key={label} className="card p-4">
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="text-3xl font-medium tabular-nums">{n}</dd>
          </div>
        ))}
      </dl>
      <div role="group" aria-label="Show" className="mt-6 inline-flex gap-1 rounded-full border border-[#e4e6ea] bg-white p-1">
        {(
          [
            ["people", `People (${newest.size})`],
            ["sites", `Websites checked (${sitesTotal})`],
          ] as const
        ).map(([id, text]) => (
          <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)} className="rounded-full px-4 py-2 text-sm font-medium text-muted hover:text-ink aria-pressed:bg-ink aria-pressed:text-white">
            {text}
          </button>
        ))}
      </div>
      {tab === "sites" && <SitesList sites={sites} total={sitesTotal} />}
      <div hidden={tab !== "people"}>
      <div className="mt-6 flex flex-wrap gap-3">
        <Filter label="Type" value={heat} onChange={setHeat} options={[["all", "All types"], ["hot", "Hot"], ["warm", "Warm"], ["cold", "Cold"]]} />
        <Filter label="Status" value={status} onChange={setStatus} options={[["all", "Any status"], ["due", "Follow up today"], ["back", "Scanned 2 or more times"], ...LEAD_STATUSES.map((s): [string, string] => [s, STATUS[s]])]} />
      </div>
      {error && (
        <p role="alert" className="mt-4 text-sm font-medium text-[#9a1c1c]">
          {error}
        </p>
      )}
      {shown.length === 0 && <p className="card mt-5 p-8 text-center text-muted">{leads.length ? "No leads match." : "No leads yet. They appear here once someone gives their email."}</p>}
      <ul className="mt-5 grid items-start gap-4 xl:grid-cols-2">
        {shown.map((l) => {
          const h = HEAT[leadHeat(l)];
          return (
            <li key={l.id} className="card @container min-w-0 p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <h2 className="flex flex-wrap items-center gap-2 text-lg font-medium">
                    <span className="break-words">{l.name || "No name"}</span>
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${h.cls}`}>{h.label}</span>
                    {isRepeat(l) && <span className="rounded-full bg-[#eef0f3] px-2.5 py-0.5 text-xs font-semibold text-[#4b525c]">Same person, earlier entry</span>}
                    {cameBack(l) && <span className="rounded-full bg-[#e7f5ee] px-2.5 py-0.5 text-xs font-semibold text-[#1f6b45]">Scanned {activity[l.id].total} times</span>}
                  </h2>
                  <p className="break-all">
                    <a href={`mailto:${l.email}`} className="text-gold-text underline">
                      {l.email}
                    </a>
                    {l.phone && ` · ${l.phone}`}
                    {l.company && ` · ${l.company}`}
                  </p>
                  <p className={`mt-1 text-sm font-medium ${l.contactOk ? "text-[#1f6b45]" : "text-[#9a1c1c]"}`}>{l.contactOk ? "✓ Happy to be contacted" : "✕ Do not contact about services"}</p>
                </div>
                <div className="flex flex-wrap items-end gap-2">
                  <Filter
                    label="Status"
                    hint={`for ${l.name || l.email}`}
                    value={statusOf(l)}
                    onChange={(v) => change(`/api/leads/${l.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: v }) })}
                    options={LEAD_STATUSES.map((s) => [s, STATUS[s]])}
                  />
                  <label className="block text-sm">
                    <span className="font-medium">
                      Follow up on<span className="sr-only"> for {l.name || l.email}</span>
                    </span>
                    <input
                      type="date"
                      defaultValue={l.followUpOn ?? ""}
                      // While a year is being typed the browser reports years like 0002: wait for a real one.
                      onChange={(e) => e.target.value >= "2020" && saveFollowUp(l, e.target.value)}
                      // Clearing is saved on leaving the field: it's also empty while a date is half typed.
                      onBlur={(e) => !e.target.value && !e.target.validity.badInput && l.followUpOn && saveFollowUp(l, "")}
                      className="mt-1 block h-11 rounded-[10px] border border-[#b8bec8] bg-white px-3 font-medium"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => window.confirm(`Delete ${l.name || l.email}? This can't be undone.`) && change(`/api/leads/${l.id}`, { method: "DELETE" })}
                    className="btn-ghost"
                  >
                    Delete<span className="sr-only"> {l.name || l.email}</span>
                  </button>
                </div>
              </div>
              <p className="mt-4 rounded-xl bg-[#f6f7f9] px-4 py-3 text-sm">
                <strong className="font-medium">Next step:</strong> {nextStep(l)}
                {isDue(l) && <strong className="ml-2 font-semibold text-[#9a1c1c]">Follow-up is due ({day(l.followUpOn!)})</strong>}
              </p>
              {l.answers && (
                <dl className="mt-4 grid grid-cols-2 gap-3 text-sm @2xl:grid-cols-4">
                  {answeredQuestions(l.answers).map((q) => (
                    <div key={q.id}>
                      <dt className="text-muted">{q.label}</dt>
                      <dd className="font-medium">{answerLabel(q.id, l.answers?.[q.id])}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {interestedIn(l).length > 0 && (
                <p className="mt-4 text-sm">
                  <span className="text-muted">Interested in:</span> <strong className="font-medium">{interestedIn(l).join(" · ")}</strong>
                </p>
              )}
              {l.message && <p className="mt-3 text-sm break-words whitespace-pre-line">“{l.message}”</p>}
              {cameBack(l) && (
                <div className="mt-4 text-sm">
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
              <p className="mt-4 border-t border-[#eceef1] pt-3 text-sm text-muted">
                <a href={`/?scan=${l.scanId}`} className="font-medium text-ink underline">
                  {l.site}
                </a>
                {l.health !== undefined && ` · Health ${l.health}/100`} · {KIND[l.kind ?? "report"]} ·{" "}
                {day(l.verifiedAt ?? l.createdAt)}
                {l.verifiedAt && " · Email confirmed"}
                {l.pdfAt && <strong className="font-medium text-ink"> · Saved the PDF ({day(l.pdfAt)})</strong>}
                {l.top && l.top.length > 0 && <span className="block">Main problems: {l.top.join(" · ")}</span>}
              </p>
            </li>
          );
        })}
      </ul>
      <p className="mt-6 text-sm text-muted">Leads are deleted automatically after {months} months, except clients. Emails are not checked, so some may be wrong.</p>
      </div>
    </div>
  );
}

function SitesList({ sites, total }: { sites: CheckedSite[]; total: number }) {
  const [stage, setStage] = useState("all");
  const shown = sites.filter((s) => stage === "all" || (stage === "again" ? s.scans > 1 : s.stage === stage));
  return (
    <div className="mt-6">
      <Filter
        label="Show"
        value={stage}
        onChange={setStage}
        options={[["all", "All websites"], ["again", "Scanned 2 or more times"], ...(Object.keys(STAGE) as Stage[]).map((s): [string, string] => [s, STAGE[s].label])]}
      />
      {shown.length === 0 && <p className="card mt-5 p-8 text-center text-muted">{sites.length ? "No websites match." : "No websites checked yet."}</p>}
      <ul className="mt-5 grid items-start gap-4 xl:grid-cols-2">
        {shown.map((s) => (
          <li key={s.key} className="card min-w-0 p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-lg font-medium break-all">
                  <a href={`/?scan=${s.scanId}`} className="underline underline-offset-4">
                    {s.site}
                  </a>
                </h2>
                <p className="text-sm text-muted">
                  {s.failed ? "Scan failed" : s.health !== undefined ? `Health ${s.health}/100` : "Scanning"} · {s.scans === 1 ? "Scanned once" : `Scanned ${s.scans} times`} · {day(s.last)}
                </p>
              </div>
              <span className={`rounded-full px-3 py-1 text-xs font-semibold ${STAGE[s.stage].cls}`}>{STAGE[s.stage].label}</span>
            </div>
            <p className="mt-2 text-sm break-words">
              {s.person ? (
                <>
                  {s.person.name || "No name"} · {s.person.email}
                  {!s.person.contactOk && <span className="font-medium text-[#9a1c1c]"> · Do not contact</span>}
                </>
              ) : (
                <span className="text-muted">{s.scans > 1 ? "We don't know who this is, but they came back. Look at this website first." : "We don't know who this is. Look at the website and decide if it's a good fit."}</span>
              )}
            </p>
            {s.wants && <p className="mt-2 text-sm">Told us: {s.wants}</p>}
            {s.top.length > 0 && <p className="mt-2 text-sm text-muted">Main problems: {s.top.join(" · ")}</p>}
          </li>
        ))}
      </ul>
      {total > sites.length && <p className="mt-4 text-sm text-muted">Showing the latest {sites.length} of {total}.</p>}
      <p className="mt-6 text-sm text-muted">The person may not own the website they checked. It could be a competitor or a client of theirs.</p>
    </div>
  );
}

function Filter({ label, hint, value, options, onChange }: { label: string; hint?: string; value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return (
    <label className="block text-sm">
      <span className="font-medium">
        {label}
        {hint && <span className="sr-only"> {hint}</span>}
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
