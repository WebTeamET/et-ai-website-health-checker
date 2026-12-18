"use client";

// Opens the full report after a few one-click questions, one at a time. The email was already
// given during or before the scan, with their name; each is only asked for here when we don't have it (shared links).
import { useEffect, useRef, useState } from "react";
import { QUESTIONS } from "@/lib/lead-questions";
import type { LeadAnswers, ScanBrief } from "@/lib/types";
import { Choices } from "./Choices";
import { ScanContact } from "./ScanContact";

const PRIVACY_URL = process.env.NEXT_PUBLIC_PRIVACY_URL;

/** Guided scans asked their questions first, so they only need details; home page scans ask a few here. */
export function LeadGate(props: { scanId: string; onOpen: () => void | Promise<void>; brief?: ScanBrief; nameKnown?: boolean }) {
  if (props.brief) return <ScanContact scanId={props.scanId} title="Open the full report, free" onSaved={props.onOpen} />;
  return <QuestionGate {...props} />;
}

function QuestionGate({ scanId, onOpen, nameKnown = false }: { scanId: string; onOpen: () => void | Promise<void>; nameKnown?: boolean }) {
  const questions = QUESTIONS;
  const EMAIL_STEP = questions.length + 1; // 0 = name, then the choices

  const FIRST_STEP = nameKnown ? 1 : 0;
  const [step, setStep] = useState(FIRST_STEP);
  const [name, setName] = useState("");
  const [answers, setAnswers] = useState<Partial<LeadAnswers>>({});
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [contactOk, setContactOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Each step replaces the last one, so move focus to the new question.
  const heading = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) first.current = false;
    else heading.current?.focus();
  }, [step]);

  function go(next: number) {
    setError("");
    setStep(next);
  }

  async function open(all: Partial<LeadAnswers>) {
    setBusy(true);
    setError("");
    const res = await fetch("/api/access", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scanId, name, answers: all, email, phone, contactOk }),
    }).catch(() => null);
    if (res?.ok) return onOpen();
    const data = await res?.json().catch(() => null);
    setBusy(false);
    if (data?.needName) return go(0);
    if (data?.needEmail && step !== EMAIL_STEP) return go(EMAIL_STEP);
    setError(data?.error ?? "That didn't work. Please try again.");
  }

  const question = questions[step - 1];

  return (
    <section aria-labelledby="gate-title" aria-busy={busy} className="card @container p-5 sm:p-7">
      <p className="font-medium">
        Open your full report, free
        <span className="font-normal text-muted"> · {step === EMAIL_STEP ? "Last step" : `${step + 1 - FIRST_STEP} of ${EMAIL_STEP - FIRST_STEP}`}</span>
      </p>
      <div aria-hidden="true" className="mt-3 h-1.5 overflow-hidden rounded-full bg-[#eef0f3]">
        <div className="h-full rounded-full bg-gold transition-all" style={{ width: `${Math.min(1, (step + 1 - FIRST_STEP) / (EMAIL_STEP - FIRST_STEP)) * 100}%` }} />
      </div>
      {step === FIRST_STEP && <p className="mt-3 text-sm text-muted">See every problem, where it is, and save the PDF.</p>}

      <h2 id="gate-title" ref={heading} tabIndex={-1} className="mt-5 text-2xl font-medium tracking-[-0.02em] focus:outline-none focus-visible:shadow-none">
        {step === 0 ? "What is your name?" : question ? question.title : "What is your email?"}
      </h2>

      {step === 0 && (
        <form
          className="mt-4 flex max-w-md flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            go(1);
          }}
        >
          <input type="text" aria-labelledby="gate-title" required maxLength={80} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className="field h-12 w-full" />
          <button type="submit" disabled={!name.trim()} className="btn-gold self-start">
            Next <span aria-hidden="true">→</span>
          </button>
        </form>
      )}

      {question && (
        <div inert={busy} className={busy ? "opacity-60" : ""}>
          <Choices
            labelledBy="gate-title"
            options={question.options}
            value={answers[question.id]}
            onPick={(id) => {
              const all = { ...answers, [question.id]: id };
              setAnswers(all);
              // The last answer opens the report.
              if (step === questions.length) open(all);
              else go(step + 1);
            }}
          />
        </div>
      )}

      {step === EMAIL_STEP && (
        <form
          className="mt-4 max-w-md space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            open(answers);
          }}
        >
          <input type="email" aria-labelledby="gate-title" required maxLength={200} autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" className="field h-12 w-full" />
          <label className="block">
            <span className="text-sm font-medium">
              Phone <span className="font-normal text-muted">(optional)</span>
            </span>
            <input type="tel" maxLength={40} autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className="field mt-1 h-12 w-full" />
          </label>
          <label className="flex items-start gap-2.5 text-[15px]">
            <input type="checkbox" checked={contactOk} onChange={(e) => setContactOk(e.target.checked)} className="mt-1 size-4 flex-none accent-[#141414]" />
            <span>Encircle may contact me about improving my website</span>
          </label>
          <button type="submit" disabled={busy || !email.trim()} className="btn-gold">
            {busy ? "Opening…" : "Open my report"}
          </button>
        </form>
      )}

      <p role="status" className={busy ? "mt-3 text-sm text-muted" : "sr-only"}>
        {busy ? "Opening your report…" : ""}
      </p>
      {error && (
        <p role="alert" className="mt-3 text-sm font-medium text-[#9a1c1c]">
          {error}
        </p>
      )}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        {step > FIRST_STEP && (
          <button type="button" disabled={busy} onClick={() => go(step - 1)} className="py-1.5 text-sm font-medium text-muted hover:text-ink">
            <span aria-hidden="true">←</span> Back
          </button>
        )}
        {PRIVACY_URL && (
          <a href={PRIVACY_URL} target="_top" className="ml-auto text-xs text-muted underline">
            Privacy policy
          </a>
        )}
      </div>
    </section>
  );
}

/** For whole pages (detailed report, PDF page, checklist): opens the page again once unlocked. */
export function LeadGatePage({ scanId, site, brief, nameKnown }: { scanId: string; site: string; brief?: ScanBrief; nameKnown?: boolean }) {
  return (
    <div className="mx-auto mt-8 max-w-2xl space-y-4">
      <h1 className="text-2xl font-medium tracking-[-0.02em] break-words">Report for {site}</h1>
      <LeadGate scanId={scanId} brief={brief} nameKnown={nameKnown} onOpen={() => window.location.reload()} />
    </div>
  );
}
