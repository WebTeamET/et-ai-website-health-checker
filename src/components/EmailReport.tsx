"use client";

// "Email me this report" + monthly re-scan sign-up, plus a one-line summary of
// what changed since the previous scan (replaces the old Progress tab).
import { useState } from "react";
import type { Scan } from "@/lib/types";
import type { Insights } from "./Insights";
import { SORRY } from "@/lib/messages";

type State = { kind: "idle" } | { kind: "sending" } | { kind: "done"; sent: boolean; watching: boolean; pendingConfirm: boolean; email: string } | { kind: "error"; message: string };

const PRIVACY_URL = process.env.NEXT_PUBLIC_PRIVACY_URL;

export function EmailReport({ scan, insights, onChange }: { scan: Scan; insights: Insights | null; onChange: () => void }) {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [watch, setWatch] = useState(false);
  const [contactOk, setContactOk] = useState(false);
  const [state, setState] = useState<State>({ kind: "idle" });

  const diff = insights?.previous ?? insights?.baseline;
  const site = insights?.site as (Insights["site"] & { watcherCount?: number }) | null | undefined;
  const monitoring = site && site.schedule !== "off";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setState({ kind: "sending" });
    const res = await fetch(`/api/scans/${scan.id}/email`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, name, watch, contactOk }),
    }).catch((err) => (console.error(err), null));
    const data = (await res?.json().catch(() => null)) ?? {};
    if (!res?.ok) {
      setState({ kind: "error", message: data.error ?? SORRY });
      return;
    }
    setState({ kind: "done", sent: data.sent, watching: data.watching, pendingConfirm: !!data.pendingConfirm, email });
    if (data.watching) onChange();
  }

  return (
    <section id="email-report" aria-labelledby="email-heading" className="card scroll-mt-20 overflow-hidden">
      <div className="grid gap-6 p-6 @4xl:grid-cols-[1fr_1.15fr] @4xl:items-start">
        <div>
          <h2 id="email-heading" className="text-lg font-medium">
            Get this report by email
          </h2>
          <p className="mt-1 text-muted">
            We&apos;ll send the full report and a fix checklist your team can share. Add monthly re-scans to hear when something new breaks.
          </p>
          {monitoring && (
            <p className="mt-3 inline-flex items-center gap-2 rounded-full bg-[#f0faf4] px-3 py-1 text-sm font-medium text-[#1f6b45]">
              <span aria-hidden="true">●</span> {site.schedule === "monthly" ? "Monthly" : "Weekly"} re-scans are on for {scan.site}
            </p>
          )}
        </div>

        {state.kind === "done" ? (
          <div role="status" className="rounded-xl bg-[#f0faf4] p-5 text-[#1f6b45]">
            {state.sent ? (
              <p className="font-medium">✓ Sent to {state.email}. Check your inbox (and spam folder) in a minute.</p>
            ) : (
              <p className="font-medium">
                ✓ Saved, but email sending isn&apos;t set up on this server yet, so nothing was sent. (Developer note: add RESEND_API_KEY and EMAIL_FROM.)
              </p>
            )}
            {state.watching && <p className="mt-1">You&apos;re already signed up: we re-scan monthly and email you what changed.</p>}
            {state.pendingConfirm && (
              <p className="mt-1">
                To start monthly re-scans, click <strong>Confirm monthly emails</strong> in the email we sent. Every email has a
                one-click unsubscribe.
              </p>
            )}
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-3" noValidate>
            <div className="grid gap-3 @xl:grid-cols-[1.4fr_1fr]">
              <label className="block">
                <span className="text-sm font-medium">Email</span>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="field mt-1 w-full"
                  placeholder="you@company.com"
                />
              </label>
              <label className="block">
                <span className="text-sm font-medium">
                  Name <span className="font-normal text-muted">(optional)</span>
                </span>
                <input type="text" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className="field mt-1 w-full" />
              </label>
            </div>
            <label className="flex items-start gap-2.5 text-[15px]">
              <input type="checkbox" checked={watch} onChange={(e) => setWatch(e.target.checked)} className="mt-1 size-4 accent-[#141414]" />
              <span>Re-scan every month and email me what changed</span>
            </label>
            <label className="flex items-start gap-2.5 text-[15px]">
              <input type="checkbox" checked={contactOk} onChange={(e) => setContactOk(e.target.checked)} className="mt-1 size-4 accent-[#141414]" />
              <span>Encircle may contact me about fixing these issues</span>
            </label>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button type="submit" disabled={state.kind === "sending" || !email.trim()} className="btn-gold">
                {state.kind === "sending" ? "Sending…" : "Email me the report"}
              </button>
              <p className="text-xs text-muted">
                We use your email to send this report{watch ? " and monthly updates" : ""}
                {contactOk ? ", and to contact you about fixing the issues" : ""}. We save your details, and our team can see that you
                asked for it.{!contactOk && " We won't contact you about our services unless you tick the box above."}{" "}
                {PRIVACY_URL && (
                  <a href={PRIVACY_URL} target="_top" className="underline">
                    Privacy policy
                  </a>
                )}
              </p>
            </div>
            {state.kind === "error" && (
              <p role="alert" className="text-sm font-medium text-[#9a1c1c]">
                {state.message}
              </p>
            )}
          </form>
        )}
      </div>

      {diff && (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1 border-t border-[#eceef1] bg-[#f8f9fa] px-6 py-3 text-sm">
          <span className="font-medium">Since your scan on {new Date(diff.fromDate).toLocaleDateString()}:</span>
          <span>
            Score {diff.scoreFrom} → <strong>{diff.scoreTo}</strong>
          </span>
          <span className="text-[#1f6b45]">✓ {diff.fixed.length} fixed</span>
          <span className={diff.added.length ? "text-[#9a1c1c]" : "text-muted"}>+ {diff.added.length} new</span>
          <span className="text-muted">{diff.stillOpen} still open</span>
        </div>
      )}
    </section>
  );
}
