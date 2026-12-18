"use client";

// Guided version of the tool (/audit-v2): five questions, their details, the website address, then a
// report built around the answers. The report panel is the same one the home page uses.
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { BRIEF_QUESTIONS, briefLabel, scanSettings, type BriefAnswers } from "@/lib/brief";
import type { ContactDetails, PublicScan } from "@/lib/types";
import { Choices } from "./Choices";
import { ContactFields, EMPTY_CONTACT } from "./ContactFields";
import { startScan } from "./ScanForm";
import { SidePanel, SPLIT } from "./ScanWorkspace";
import { markStarted } from "@/lib/tab-scan";

const PRIVACY_URL = process.env.NEXT_PUBLIC_PRIVACY_URL;
const EMAIL_STEP = BRIEF_QUESTIONS.length;
const LINK_STEP = EMAIL_STEP + 1;

export function GuidedWorkspace() {
  const params = useSearchParams();
  const scanId = params.get("scan");
  const [startedId, setStartedId] = useState<string | null>(null);
  const [scan, setScan] = useState<PublicScan | null>(null);
  // Kept here, so going back from a report doesn't lose the answers.
  const [answers, setAnswers] = useState<Partial<BriefAnswers>>({});
  const [contact, setContact] = useState(EMPTY_CONTACT);

  function onStarted(id: string) {
    setStartedId(id);
    markStarted(id);
    window.history.pushState(null, "", `?scan=${id}`);
    window.scrollTo({ top: 0 });
  }

  if (!scanId) return <Questions answers={answers} setAnswers={setAnswers} contact={contact} setContact={setContact} onStarted={onStarted} />;
  return (
    <div className={SPLIT}>
      <h1 id="guided-report-title" className="sr-only">
        Your website report
      </h1>
      <section aria-labelledby="guided-report-title" className="min-w-0 lg:sticky lg:top-6">
        {scan?.id === scanId && <ScanSummary scan={scan} />}
        <button type="button" onClick={() => window.history.pushState(null, "", window.location.pathname)} className="btn-ghost mt-4 w-full">
          Check another website
        </button>
      </section>
      <SidePanel key={scanId} id={scanId} view={params.get("view")} takeFocus={scanId === startedId} onScan={onStarted} onUpdate={setScan} />
    </div>
  );
}

/** What is being checked, and the answers the report is built around. */
function ScanSummary({ scan }: { scan: PublicScan }) {
  const rows = [
    ["Goal", briefLabel("goal", scan.brief?.goal)],
    ["Kind of website", briefLabel("site", scan.brief?.site)],
    ["Visitors should", briefLabel("action", scan.brief?.action)],
    ["Pages", scan.maxPages === 1 ? "Only one page" : `Up to ${scan.maxPages} pages`],
    ["Devices", scan.viewports.map((v) => (v === "mobile" ? "Phone" : "Computer")).join(" and ")],
  ].filter(([, value]) => value);
  return (
    <div className="card p-5">
      <p className="mono-label">Website</p>
      <p className="mt-1 text-lg font-medium break-all">{scan.site}</p>
      {/* On phones the report matters more than repeating the answers. */}
      <dl className="mt-4 hidden divide-y divide-[#eceef1] border-t border-[#eceef1] text-sm lg:block">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4 py-2.5">
            <dt className="flex-none text-muted">{label}</dt>
            <dd className="text-right font-medium">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function Questions({
  answers,
  setAnswers,
  contact,
  setContact,
  onStarted,
}: {
  answers: Partial<BriefAnswers>;
  setAnswers: (a: Partial<BriefAnswers>) => void;
  contact: ContactDetails;
  setContact: (c: ContactDetails) => void;
  onStarted: (id: string) => void;
}) {
  const complete = BRIEF_QUESTIONS.every((q) => answers[q.id]);
  const [step, setStep] = useState(complete ? EMAIL_STEP : 0);
  const [url, setUrl] = useState("");
  const [compare, setCompare] = useState(false);
  const [competitors, setCompetitors] = useState(["", ""]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const heading = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) first.current = false;
    else heading.current?.focus();
  }, [step]);

  const question = BRIEF_QUESTIONS[step];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const a = answers as BriefAnswers;
    setBusy(true);
    setError("");
    try {
      onStarted(
        await startScan({
          url,
          ...scanSettings(a),
          competitors: compare ? competitors.filter((c) => c.trim()) : [],
          contact,
          brief: { goal: a.goal, site: a.site, action: a.action },
        }),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto mt-12 max-w-[680px] sm:mt-20">
      <div className="text-center">
        <h1 className="h-display text-[clamp(2.1rem,1.4rem+2.6vw,3.4rem)]">Free Website Health Check</h1>
        <p className="mt-3 text-[17px] text-muted">Answer 5 quick questions. We build the report around your answers.</p>
      </div>
      <section aria-labelledby="guided-title" className="card @container mt-8 p-5 sm:p-7">
        <p className="text-sm text-muted">{question ? `Question ${step + 1} of ${EMAIL_STEP}` : step === EMAIL_STEP ? "Almost done" : "Last step"}</p>
        <div aria-hidden="true" className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#eef0f3]">
          <div className="h-full rounded-full bg-gold transition-all" style={{ width: `${((step + 1) / (LINK_STEP + 1)) * 100}%` }} />
        </div>
        <h2 id="guided-title" ref={heading} tabIndex={-1} className="mt-5 text-2xl font-medium tracking-[-0.02em] focus:outline-none focus-visible:shadow-none">
          {question ? question.title : step === EMAIL_STEP ? "Where should we send your report?" : "Which website should we check?"}
        </h2>

        {question ? (
          <>
            <p className="mt-1 text-sm text-muted">{question.why}</p>
            <Choices
              labelledBy="guided-title"
              options={question.options}
              value={answers[question.id]}
              onPick={(id) => {
                const next = { ...answers, [question.id]: id };
                setAnswers(next);
                // After changing one answer, go straight back to the last step.
                setStep(BRIEF_QUESTIONS.every((q) => next[q.id]) && contact.email ? LINK_STEP : step + 1);
              }}
            />
          </>
        ) : step === EMAIL_STEP ? (
          <form
            className="mt-4 space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              setContact({ ...contact, email: contact.email.trim() });
              // Usually the same website: fill it in, they can still change it.
              if (!url) setUrl(contact.company.trim());
              setStep(LINK_STEP);
            }}
          >
            <ContactFields value={contact} onChange={setContact} />
            <button type="submit" disabled={!contact.name.trim() || !contact.email.trim()} className="btn-gold">
              Next <span aria-hidden="true">→</span>
            </button>
            {PRIVACY_URL && (
              <p className="text-xs text-muted">
                <a href={PRIVACY_URL} target="_top" className="underline">
                  Privacy policy
                </a>
              </p>
            )}
          </form>
        ) : (
          <form onSubmit={submit} className="mt-4 space-y-4">
            <div className="flex flex-col gap-2 @md:flex-row">
              <input
                type="text"
                inputMode="url"
                autoComplete="url"
                spellCheck={false}
                required
                aria-labelledby="guided-title"
                aria-describedby={error ? "guided-error" : undefined}
                placeholder="yourwebsite.com"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                className="field h-12 min-w-0 flex-1 !text-lg"
              />
              <button type="submit" disabled={busy || !url.trim()} className="btn-gold h-12">
                {busy ? "Starting…" : "Create my report"} <span aria-hidden="true">→</span>
              </button>
            </div>
            {error && (
              <p id="guided-error" role="alert" className="text-sm font-medium text-[#9a1c1c]">
                {error}
              </p>
            )}
            <label className="flex items-start gap-2.5 text-[15px]">
              <input type="checkbox" checked={compare} onChange={(e) => setCompare(e.target.checked)} className="mt-1 size-4 flex-none accent-[#141414]" />
              <span>Compare me with my competitors</span>
            </label>
            {compare && (
              <div className="grid gap-2 @md:grid-cols-2">
                {competitors.map((c, i) => (
                  <label key={i} className="block">
                    <span className="text-sm font-medium">
                      Competitor {i + 1} {i > 0 && <span className="font-normal text-muted">(optional)</span>}
                    </span>
                    <input type="text" inputMode="url" spellCheck={false} placeholder={`competitor${i + 1}.com`} value={c} onChange={(e) => setCompetitors(competitors.map((v, j) => (j === i ? e.target.value : v)))} className="field mt-1 h-11 w-full" />
                  </label>
                ))}
              </div>
            )}
            <div>
              <h3 className="text-sm font-medium">Your answers</h3>
              <ul className="mt-1 divide-y divide-[#eceef1] rounded-xl border border-[#e4e6ea]">
                {BRIEF_QUESTIONS.map((q, i) => (
                  <li key={q.id} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
                    <span>{briefLabel(q.id, answers[q.id])}</span>
                    <button type="button" onClick={() => setStep(i)} className="py-1 font-medium text-gold-text underline underline-offset-4">
                      Change<span className="sr-only">: {q.title}</span>
                    </button>
                  </li>
                ))}
                <li className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
                  <span className="min-w-0 break-words">{contact.name} · {contact.email}</span>
                  <button type="button" onClick={() => setStep(EMAIL_STEP)} className="py-1 font-medium text-gold-text underline underline-offset-4">
                    Change<span className="sr-only">: your details</span>
                  </button>
                </li>
              </ul>
            </div>
          </form>
        )}

        {step > 0 && step < LINK_STEP && (
          <button type="button" onClick={() => setStep(step - 1)} className="mt-5 py-1.5 text-sm font-medium text-muted hover:text-ink">
            <span aria-hidden="true">←</span> Back
          </button>
        )}
      </section>
      <p className="mt-4 text-center text-sm text-muted">Your score is free. Public pages only. We save the websites you check.</p>
    </div>
  );
}
