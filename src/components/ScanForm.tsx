"use client";

import { useState } from "react";
import { OrbitButton } from "./ResultLook";
import type { ContactDetails, ScanBrief, ScanMode, Viewport } from "@/lib/types";

export async function startScan(input: {
  url: string;
  mode: ScanMode;
  maxPages?: number;
  viewports: Viewport[];
  competitors?: string[];
  brief?: ScanBrief;
  contact?: ContactDetails;
}): Promise<string> {
  const res = await fetch("/api/scans", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "Something went wrong. Please try again.");
  return data.id as string;
}

/** Scan form: address and one button. The other choices are dropdowns with good defaults.
 *  (The competitor choice was taken out of the form; competitors can still be added from "More tools".) */
export function ScanForm({
  onStarted,
  scanning = false,
  variant = "panel",
  scanUrl,
}: {
  onStarted: (id: string) => void;
  /** A scan is running: changes here wouldn't affect it, so the form is locked. */
  scanning?: boolean;
  /** "hero": the simple starting-page form (one pill box, options in one small line). "panel": the sidebar form. */
  variant?: "hero" | "panel";
  /** Hero, while scanning: the address being checked (shown in the box). */
  scanUrl?: string;
}) {
  const [url, setUrl] = useState("");
  // Whole site by default: the journey check needs more than one page.
  const [mode, setMode] = useState<ScanMode>("site");
  const [maxPages, setMaxPages] = useState(5);
  const [viewports, setViewports] = useState<Viewport[]>(["desktop", "mobile"]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!url.trim()) {
      setError("Enter a website address to scan.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      const id = await startScan({
        url,
        mode,
        maxPages,
        viewports,
      });
      onStarted(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const pages = mode === "single" ? "1" : String(maxPages);
  const setPages = (v: string) => {
    setMode(v === "1" ? "single" : "site");
    if (v !== "1") setMaxPages(Number(v));
  };

  if (variant === "hero")
    return (
      <form onSubmit={onSubmit} noValidate className="mx-auto w-full max-w-[580px]">
        <fieldset disabled={scanning} className="min-w-0">
        <label htmlFor="url" className="sr-only">
          Website address
        </label>
        {/* One pill: the address and the main action (stacks on small phones). */}
        <div className="ec-field flex flex-col gap-2 rounded-[26px] border border-[#efe6d2] bg-white p-1.5 shadow-[0_18px_40px_-22px_rgb(120_80_10/0.35)] min-[480px]:flex-row min-[480px]:items-center min-[480px]:rounded-full">
          <input
            id="url"
            name="url"
            type="text"
            inputMode="url"
            autoComplete="url"
            spellCheck={false}
            placeholder="yourwebsite.com"
            value={scanning && scanUrl ? scanUrl : url}
            onChange={(e) => setUrl(e.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "url-error url-hint" : "url-hint"}
            className="min-w-0 flex-1 rounded-full bg-transparent px-5 py-3 text-[17px] text-ink placeholder:text-[#8a9098] focus:outline-none disabled:text-ink"
          />
          {/* While scanning the button turns into a lighter "Checking…", as on the reference. */}
          <OrbitButton gold type="submit" disabled={busy || scanning} className={scanning ? "opacity-60" : ""}>
            {scanning ? "Checking…" : busy ? "Starting…" : "Check my website"}
            {!scanning && <span aria-hidden="true">→</span>}
          </OrbitButton>
        </div>
        {/* The spec lets owners pick the page limit and devices: kept, but as one quiet line with good defaults. */}
        <div data-hide={scanning || undefined} className="mt-4 flex data-[hide]:hidden flex-wrap items-center justify-center gap-x-5 gap-y-2 text-sm text-muted">
          <MiniSelect id="scan-pages" label="Pages" value={pages} onChange={setPages} options={[["1", "1"], ["3", "3"], ["5", "5"], ["10", "10"]]} />
          <MiniSelect
            id="scan-devices"
            label="Devices"
            value={viewports.join("+")}
            onChange={(v) => setViewports(v.split("+") as Viewport[])}
            options={[["desktop+mobile", "Desktop and mobile"], ["desktop", "Desktop"], ["mobile", "Mobile"]]}
          />
        </div>
        </fieldset>
        <p id="url-hint" className="mt-4 text-xs font-medium tracking-[0.14em] text-muted uppercase">
          Takes about a minute · Public pages only
        </p>
        {error && (
          <p id="url-error" role="alert" className="mt-2 text-sm font-medium text-red-700">
            {error}
          </p>
        )}
      </form>
    );

  return (
    <form onSubmit={onSubmit} noValidate className="@container text-left">
      <fieldset disabled={scanning} aria-describedby={scanning ? "url-hint" : undefined} className="ec-field relative min-w-0 overflow-hidden rounded-[22px] border border-[#ebe6da] bg-[#fcfbf8] p-5 sm:p-6">
        <div>
          <label htmlFor="url" className="ec-eyebrow">
            Website to check
          </label>
          {/* Search-bar style: URL and the main action on one line. */}
          <div className="mt-3 flex flex-col gap-2 rounded-[18px] border-[1.5px] border-[#a8842c] bg-[#fffdf7] p-1.5 transition-colors focus-within:border-gold focus-within:bg-white @lg:flex-row @lg:items-center">
            <span aria-hidden="true" className="hidden pl-3 text-muted @lg:block">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <circle cx="12" cy="12" r="9" />
                <path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z" />
              </svg>
            </span>
            <input
              id="url"
              name="url"
              type="text"
              inputMode="url"
              autoComplete="url"
              spellCheck={false}
              placeholder="yourwebsite.com"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "url-error url-hint" : "url-hint"}
              className="min-w-0 flex-1 bg-transparent px-3 py-2.5 text-lg text-ink placeholder:text-[#8a9098] focus:outline-none disabled:cursor-not-allowed disabled:text-muted @lg:px-1 @lg:text-xl"
            />
            {/* The reference site's orbit button, gold version. */}
            <OrbitButton gold type="submit" disabled={busy}>
              {busy ? "Starting…" : scanning ? "Scanning…" : "Run free scan"}
              {!scanning && <span aria-hidden="true">→</span>}
            </OrbitButton>
          </div>

          {/* Real dropdowns, always visible, each with a good default. Side by side even in the narrow sidebar. */}
          <div className="mt-4 grid grid-cols-1 gap-3 min-[480px]:grid-cols-2">
            <Dropdown
              id="scan-pages"
              label="Pages"
              value={mode === "single" ? "1" : String(maxPages)}
              onChange={(v) => {
                setMode(v === "1" ? "single" : "site");
                if (v !== "1") setMaxPages(Number(v));
              }}
              options={[
                ["1", "1 page"],
                ["3", "3 pages"],
                ["5", "5 pages"],
                ["10", "10 pages"],
              ]}
            />
            <Dropdown
              id="scan-devices"
              label="Devices"
              value={viewports.join("+")}
              onChange={(v) => setViewports(v.split("+") as Viewport[])}
              options={[
                ["desktop+mobile", "Both devices"],
                ["desktop", "Desktop only"],
                ["mobile", "Mobile only"],
              ]}
            />
          </div>
        </div>
      </fieldset>

      <p id="url-hint" className="mt-3 text-center text-sm text-muted">
        {scanning ? "Scan running. You can change these when it finishes." : "Your score is free. Public pages only. We save the websites you check."}
      </p>
      {error && (
        <p id="url-error" role="alert" className="mt-2 text-center text-sm font-medium text-red-700">
          {error}
        </p>
      )}
    </form>
  );
}

/** Small inline dropdown for the starting page: "Pages 5 ▾". Native select, so keyboard and phones work. */
function MiniSelect({ id, label, value, options, onChange }: { id: string; label: string; value: string; options: [value: string, label: string][]; onChange: (v: string) => void }) {
  return (
    <span className="inline-flex items-center gap-2">
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 rounded-full border border-[#d9cfb8] bg-white pr-8 pl-3 text-sm font-medium text-ink hover:border-gold"
      >
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </span>
  );
}

/** Labelled native dropdown: works with keyboard, screen readers and phone pickers. */
function Dropdown({
  id,
  label,
  value,
  options,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  options: [value: string, label: string][];
  onChange: (v: string) => void;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-ink">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-11 w-full rounded-[14px] border-[1.5px] border-[#a8842c] bg-white pl-3.5 text-[15px] font-medium text-ink transition-colors enabled:hover:border-ink disabled:cursor-not-allowed disabled:bg-[#f3f4f6] disabled:text-muted"
      >
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </div>
  );
}
