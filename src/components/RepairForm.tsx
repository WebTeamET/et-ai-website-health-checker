"use client";

// Contact form for a repair plan. The scan id travels with it, so Encircle sees the results.
import { useState } from "react";

const PRIVACY_URL = process.env.NEXT_PUBLIC_PRIVACY_URL;

export function RepairForm({ scanId, contactUrl, known }: { scanId: string; contactUrl: string; /** Filled in for someone who already gave their details. */ known?: { name: string; email: string } }) {
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ notified: boolean } | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields = Object.fromEntries(new FormData(e.currentTarget));
    setSending(true);
    setError("");
    try {
      const res = await fetch(`/api/scans/${scanId}/repair`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(fields),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error);
      setResult({ notified: data.notified === true });
    } catch (err) {
      // fetch itself throws TypeError when offline; its message isn't helpful to visitors.
      setError((!(err instanceof TypeError) && err instanceof Error && err.message) || "We couldn't send your request. Please try again.");
    } finally {
      setSending(false);
    }
  }

  if (result) {
    return (
      <div role="status" className="rounded-xl bg-[#f0faf4] p-6 text-[#1f6b45]">
        <p className="text-lg font-medium">✓ Your request is saved</p>
        {result.notified ? (
          <p className="mt-1">Our team has been told, and will use the contact details you gave.</p>
        ) : (
          <p className="mt-1">
            We couldn&apos;t alert our team automatically. To be sure we see it, please also{" "}
            <a href={contactUrl} target="_top" className="font-medium underline">
              contact Encircle directly
            </a>
            .
          </p>
        )}
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="card space-y-4 p-6">
      <h2 className="text-lg font-medium">Your details</h2>
      <label className="block">
        <span className="text-sm font-medium">Name</span>
        <input name="name" defaultValue={known?.name} type="text" required maxLength={80} autoComplete="name" className="field mt-1 w-full" />
      </label>
      <label className="block">
        <span className="text-sm font-medium">Email</span>
        <input name="email" defaultValue={known?.email} type="email" required maxLength={200} autoComplete="email" className="field mt-1 w-full" />
      </label>
      <label className="block">
        <span className="text-sm font-medium">
          Phone <span className="font-normal text-muted">(optional)</span>
        </span>
        <input name="phone" type="tel" maxLength={40} autoComplete="tel" className="field mt-1 w-full" />
      </label>
      <label className="block">
        <span className="text-sm font-medium">
          Anything we should know? <span className="font-normal text-muted">(optional)</span>
        </span>
        <textarea name="message" rows={4} maxLength={2000} className="field mt-1 w-full" />
      </label>
      {error && (
        <p role="alert" className="text-sm font-medium text-[#9a1c1c]">
          {error}
        </p>
      )}
      <button type="submit" disabled={sending} className="btn-gold">
        {sending ? "Sending…" : "Get my fix plan"}
      </button>
      <p className="text-xs text-muted">
        We save these details with your scan and use them to contact you about this request.{" "}
        {PRIVACY_URL && (
          <a href={PRIVACY_URL} target="_top" className="underline">
            Privacy policy
          </a>
        )}
      </p>
    </form>
  );
}
