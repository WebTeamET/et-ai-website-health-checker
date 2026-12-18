"use client";

// Popup over the blurred scan: the visitor gives their details, then sees the result.
// It covers only the report panel, so the form beside it can still be used.
import { useEffect, useRef, useState } from "react";
import type { ContactDetails } from "@/lib/types";
import { ContactFields, EMPTY_CONTACT } from "./ContactFields";

const PRIVACY_URL = process.env.NEXT_PUBLIC_PRIVACY_URL;

export function ScanContact({ scanId, known, title = "Your score is almost ready", onSaved }: { scanId: string; /** Returning visitor: filled in, so they only confirm. */ known?: ContactDetails; title?: string; onSaved: () => void | Promise<void> }) {
  const [c, setC] = useState(known ?? EMPTY_CONTACT);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  // Tell keyboard and screen reader users about the popup, but never pull them out of a field.
  useEffect(() => {
    const active = document.activeElement;
    if (active?.matches("input, select, textarea")) return;
    ref.current?.focus({ preventScroll: true });
    ref.current?.scrollIntoView({ block: "nearest" });
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const res = await fetch(`/api/scans/${scanId}/contact`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(c) }).catch(() => null);
    if (res?.ok) return onSaved();
    const data = await res?.json().catch(() => null);
    setError(data?.error ?? "That didn't work. Please try again.");
    setBusy(false);
  }

  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="dialog"
      aria-labelledby="contact-title"
      aria-describedby="contact-text"
      className="w-full max-w-[520px] rounded-[18px] border border-[#e4e6ea] bg-white p-6 shadow-[0_24px_60px_-12px_rgb(16_24_40/0.35)] focus:outline-none focus-visible:shadow-[0_24px_60px_-12px_rgb(16_24_40/0.35)]"
    >
      <h2 id="contact-title" className="text-2xl font-medium tracking-[-0.02em]">
        {title}
      </h2>
      <p id="contact-text" className="mt-1 text-muted">
        {known ? "Welcome back. Check your details and continue to see this result." : "Enter your details to continue and see your result."}
      </p>
      <form onSubmit={submit} className="mt-4 space-y-3">
        <ContactFields value={c} onChange={(next) =>
            // Another email means another person: the first one's permission isn't theirs.
            setC(known?.contactOk && c.email === known.email && next.email !== known.email ? { ...next, contactOk: false } : next)
          } />
        {error && (
          <p role="alert" className="text-sm font-medium text-[#9a1c1c]">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy || !c.name.trim() || !c.email.trim()} className="btn-gold w-full">
          {busy ? "Please wait…" : "Continue"} <span aria-hidden="true">→</span>
        </button>
        {PRIVACY_URL && (
          <p className="text-center text-xs text-muted">
            <a href={PRIVACY_URL} target="_top" className="underline">
              Privacy policy
            </a>
          </p>
        )}
      </form>
    </div>
  );
}
