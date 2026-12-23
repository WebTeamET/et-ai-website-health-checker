"use client";

import { useState } from "react";
import { SORRY } from "@/lib/messages";

/** Downloads the report as a PDF file. Takes a few seconds, so callers show `busy`. */
export function useSavePdf(scanId: string) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  async function save() {
    setBusy(true);
    setError("");
    setSaved(false);
    const res = await fetch(`/api/scans/${scanId}/pdf`).catch(() => null);
    const file = res?.ok ? await res.blob().catch(() => null) : null;
    if (res && file) {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(file);
      a.download = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? "website-report.pdf";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60_000); // some browsers read it a little later
      setSaved(true);
    } else {
      setError((await res?.json().catch(() => null))?.error ?? (res ? SORRY : "No connection. Please try again."));
    }
    setBusy(false);
  }
  return { save, busy, error, saved };
}

export function SavePdfButton({ scanId, className = "btn-ghost" }: { scanId: string; className?: string }) {
  const { save, busy, error, saved } = useSavePdf(scanId);
  return (
    <>
      <button type="button" onClick={save} disabled={busy} className={className}>
        {busy ? "Making your PDF…" : "Save as PDF"}
      </button>
      <span role="status" className={saved ? "self-center text-sm text-[#1f6b45]" : "sr-only"}>
        {busy ? "Making your PDF. This takes a few seconds." : saved ? "✓ Saved. Check your downloads." : ""}
      </span>
      {error && (
        <span role="alert" className="self-center text-sm font-medium text-[#9a1c1c]">
          {error}
        </span>
      )}
    </>
  );
}
