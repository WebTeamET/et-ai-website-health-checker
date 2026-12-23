"use client";

// Popup over the blurred scan: the visitor gives their details, then sees the result.
// It covers only the report panel, so the form beside it can still be used.
import { useEffect, useRef, useState } from "react";
import type { ContactDetails } from "@/lib/types";
import { ContactFields, EMPTY_CONTACT } from "./ContactFields";
import { SORRY } from "@/lib/messages";
import { OrbitButton } from "./ResultLook";

const PRIVACY_URL = process.env.NEXT_PUBLIC_PRIVACY_URL;

export function ScanContact({ scanId, known, title = "Your score is almost ready", onSaved, onClose }: { scanId: string; /** Returning visitor: filled in, so they only confirm. */ known?: ContactDetails; title?: string; onSaved: () => void | Promise<void>; /** Close without giving details. */ onClose?: () => void }) {
  const [c, setC] = useState(known ?? EMPTY_CONTACT);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  // The last two words get the report headline's highlighter stroke.
  const words = title.split(" ");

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
    const res = await fetch(`/api/scans/${scanId}/contact`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(c) }).catch((err) => (console.error(err), null));
    if (res?.ok) return onSaved();
    const data = await res?.json().catch(() => null);
    setError(data?.error ?? SORRY);
    setBusy(false);
  }

  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="dialog"
      onKeyDown={(e) => e.key === "Escape" && onClose?.()}
      aria-labelledby="contact-title"
      aria-describedby="contact-text"
      className="ec-panel relative isolate w-full max-w-[520px] overflow-hidden rounded-[28px] p-6 sm:p-8 shadow-[0_24px_60px_-12px_rgb(16_24_40/0.35)] focus:outline-none focus-visible:shadow-[0_24px_60px_-12px_rgb(16_24_40/0.35)]"
    >
      <p className="ec-eyebrow">Website health report</p>
      <h2 id="contact-title" className="mt-4 text-[clamp(1.7rem,1.4rem+1vw,2.1rem)] leading-[1.08] font-extrabold tracking-[-0.045em] text-balance">
        {words.slice(0, -2).join(" ")} <span className="ec-hl">{words.slice(-2).join(" ")}</span>
      </h2>
      <p id="contact-text" className="mt-3 text-[16px] leading-[1.6] text-muted">
        {known ? "Welcome back. Check your details and continue to see this result." : "Enter your details and we will email this result to you."}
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
        <OrbitButton gold type="submit" disabled={busy || !c.name.trim() || !c.email.trim()} className="w-full justify-center disabled:opacity-60">
          {busy ? "Please wait…" : "Continue"} <span aria-hidden="true">→</span>
        </OrbitButton>
        {onClose && (
          <button type="button" onClick={onClose} className="mx-auto block py-1 font-btn text-[15px] font-medium text-muted underline underline-offset-4 hover:text-ink">
            Not now
          </button>
        )}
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
