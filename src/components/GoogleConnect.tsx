"use client";

// Connect read-only Google Analytics 4 and Search Console data, in three steps:
//   1. prove you control the site (meta tag on the home page)
//   2. add our service-account email as a Viewer in GA4 / a user in Search Console
//   3. enter the GA4 property ID and connect
// Then shows the real numbers for the last 28 days.
import { useState } from "react";
import type { DataImport, SiteView } from "@/lib/types";

const fmt = (n: number | undefined) => (n === undefined ? "—" : Math.round(n).toLocaleString());

export function GoogleConnect({ site, onChange }: { site: SiteView; onChange: () => void }) {
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [tag, setTag] = useState(site.verification ? `<meta name="encircle-site-verification" content="${site.verification.token}">` : "");
  const [propertyId, setPropertyId] = useState(site.google?.ga4PropertyId ?? "");
  const [gsc, setGsc] = useState(true);
  const base = `/api/sites/${encodeURIComponent(site.site)}`;

  async function call(label: string, url: string, init: RequestInit) {
    setBusy(label);
    setMessage(null);
    const res = await fetch(url, init).catch(() => null);
    const data = res ? await res.json().catch(() => ({})) : { error: "Network error. Please try again." };
    setBusy("");
    return { ok: !!res?.ok, data };
  }
  const post = (label: string, path: string, body: unknown) =>
    call(label, `${base}/${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

  async function startVerify() {
    const { ok, data } = await post("start", "verify", { action: "start" });
    if (ok) setTag(data.tag);
    else setMessage({ ok: false, text: data.error ?? "Something went wrong." });
  }
  async function checkVerify() {
    const { ok, data } = await post("check", "verify", { action: "check" });
    setMessage({ ok, text: ok ? "Verified. You can remove the tag later, but keep it if you want to reconnect." : data.error });
    if (ok) onChange();
  }
  async function connect(e: React.FormEvent) {
    e.preventDefault();
    const { ok, data } = await post("connect", "google", { ga4PropertyId: propertyId.trim() || undefined, gsc });
    setMessage({ ok, text: ok ? "Connected. Real numbers are below." : (data.error ?? data.errors?.join(" ") ?? "Connection failed.") });
    onChange();
  }
  async function refresh() {
    const { ok, data } = await post("sync", "google", { action: "sync" });
    setMessage({ ok, text: ok ? "Updated with the latest numbers." : (data.error ?? data.errors?.join(" ")) });
    onChange();
  }
  async function disconnect() {
    await call("disconnect", `${base}/google`, { method: "DELETE" });
    onChange();
  }

  if (!site.googleAccount) {
    return (
      <div className="tile rounded-2xl p-5 text-sm text-muted">
        <p className="font-medium text-ink">Connect Google Analytics &amp; Search Console</p>
        <p className="mt-1">
          Not switched on for this server yet. (Developer note: set GOOGLE_SERVICE_ACCOUNT_JSON, see the README.) You can still upload CSV
          exports below.
        </p>
      </div>
    );
  }

  const verified = !!site.verification?.verified;
  const ga4 = site.imports.ga4?.via === "api" ? site.imports.ga4 : undefined;
  const gscData = site.imports.gsc?.via === "api" ? site.imports.gsc : undefined;

  return (
    <div className="rounded-2xl border border-gold/60 bg-gold-wash/40 p-5">
      <p className="font-medium">Connect Google Analytics &amp; Search Console (read-only)</p>
      <p className="mt-1 text-sm text-muted">
        Real visits and search clicks for every page, refreshed whenever you ask. No passwords are shared. We can only read reports, and
        you can remove our access at any time.
      </p>

      {site.google && (
        <div className="mt-4 space-y-3">
          <RealNumbers ga4={ga4} gsc={gscData} />
          <p className="text-xs text-muted">
            Last updated {site.google.lastSyncAt ? new Date(site.google.lastSyncAt).toLocaleString() : "never"}
            {site.google.ga4PropertyId && ` · GA4 property ${site.google.ga4PropertyId}`}
            {site.google.gscSiteUrl && ` · Search Console ${site.google.gscSiteUrl}`}
          </p>
          {site.google.lastError && <p className="text-sm text-[#9a1c1c]">{site.google.lastError}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-ghost h-9 text-sm" onClick={refresh} disabled={!!busy}>
              {busy === "sync" ? "Updating…" : "Refresh numbers"}
            </button>
            <button type="button" className="h-9 text-sm font-medium text-gold-text underline" onClick={disconnect} disabled={!!busy}>
              Disconnect
            </button>
          </div>
        </div>
      )}

      {!site.google && (
        <ol className="mt-4 space-y-4 text-sm">
          <Step n={1} done={verified} title="Prove you manage this website">
            {!verified && (
              <>
                <p className="text-muted">
                  Add this tag inside the &lt;head&gt; of {site.site}&apos;s home page (in WordPress, use your SEO plugin&apos;s
                  &quot;verification&quot; or a header-code setting). It stops anyone else connecting your data.
                </p>
                {tag ? (
                  <>
                    <CopyBox label="Verification tag" value={tag} />
                    <button type="button" className="btn-ghost mt-2 h-9 text-sm" onClick={checkVerify} disabled={!!busy}>
                      {busy === "check" ? "Checking…" : "I've added it: check now"}
                    </button>
                  </>
                ) : (
                  <button type="button" className="btn-ghost mt-2 h-9 text-sm" onClick={startVerify} disabled={!!busy}>
                    {busy === "start" ? "Creating…" : "Get my verification tag"}
                  </button>
                )}
              </>
            )}
          </Step>

          <Step n={2} done={false} title="Give us read-only access">
            <CopyBox label="Our service email" value={site.googleAccount} />
            <ul className="mt-2 list-disc space-y-1 pl-5 text-muted">
              <li>
                <strong className="text-ink">Google Analytics:</strong> Admin → Property access management → + → Add users → paste the
                email → role <strong className="text-ink">Viewer</strong>.
              </li>
              <li>
                <strong className="text-ink">Search Console:</strong> Settings → Users and permissions → Add user → paste the email →
                permission <strong className="text-ink">Restricted</strong>.
              </li>
            </ul>
          </Step>

          <Step n={3} done={false} title="Connect">
            <form onSubmit={connect} className="space-y-3">
              <div>
                <label htmlFor="ga4-property" className="block font-medium">
                  GA4 property ID
                </label>
                <p id="ga4-property-hint" className="text-xs text-muted">
                  A number like 312345678, from Admin → Property settings. Not the G-XXXX measurement ID.
                </p>
                <input
                  id="ga4-property"
                  inputMode="numeric"
                  aria-describedby="ga4-property-hint"
                  value={propertyId}
                  onChange={(e) => setPropertyId(e.target.value)}
                  className="mt-1 h-10 w-full max-w-xs rounded-lg border border-[#d5d8dd] bg-white px-3"
                />
              </div>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={gsc} onChange={(e) => setGsc(e.target.checked)} />
                Also connect Search Console
              </label>
              <button type="submit" className="btn-gold h-10 text-sm" disabled={!verified || !!busy}>
                {busy === "connect" ? "Connecting…" : "Connect"}
              </button>
              {!verified && <p className="text-xs text-muted">Finish step 1 first.</p>}
            </form>
          </Step>
        </ol>
      )}

      {message && (
        <p role="status" className={`mt-3 text-sm font-medium ${message.ok ? "text-[#1f6b45]" : "text-[#9a1c1c]"}`}>
          {message.text}
        </p>
      )}
    </div>
  );
}

/** Headline real numbers: whole-site totals from Google, last 28 days. */
function RealNumbers({ ga4, gsc }: { ga4?: DataImport; gsc?: DataImport }) {
  const tiles = [
    ga4 && { label: "Visits (sessions)", value: ga4.totals?.sessions, from: "Google Analytics", period: ga4.period },
    ga4 && { label: "Visitors (users)", value: ga4.totals?.users, from: "Google Analytics", period: ga4.period },
    ga4 && { label: "Page views", value: ga4.totals?.views, from: "Google Analytics", period: ga4.period },
    gsc && { label: "Clicks from Google search", value: gsc.totals?.clicks, from: "Search Console", period: gsc.period },
    gsc && { label: "Times shown in Google", value: gsc.totals?.impressions, from: "Search Console", period: gsc.period },
  ].filter(Boolean) as { label: string; value?: number; from: string; period?: string }[];
  if (!tiles.length) return null;
  return (
    <ul className="grid gap-2 @xl:grid-cols-3 @4xl:grid-cols-5">
      {tiles.map((t) => (
        <li key={t.label} className="rounded-xl bg-white p-3">
          <p className="text-xs text-muted">{t.label}</p>
          <p className="text-2xl font-medium">{fmt(t.value)}</p>
          <p className="text-[11px] text-muted">
            {t.from} · {t.period ?? "last 28 days"}
          </p>
        </li>
      ))}
    </ul>
  );
}

function Step({ n, done, title, children }: { n: number; done: boolean; title: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span
        aria-hidden="true"
        className={`grid size-7 flex-none place-items-center rounded-full text-sm font-medium ${done ? "bg-[#1f6b45] text-white" : "bg-ink text-gold"}`}
      >
        {done ? "✓" : n}
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-medium">
          {title}
          {done && <span className="ml-2 text-xs text-[#1f6b45]">Done</span>}
        </p>
        <div className="mt-1">{children}</div>
      </div>
    </li>
  );
}

function CopyBox({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-2 flex items-center gap-2">
      <code aria-label={label} className="min-w-0 flex-1 overflow-x-auto rounded-lg bg-white px-3 py-2 text-xs whitespace-nowrap">
        {value}
      </code>
      <button
        type="button"
        className="btn-ghost h-9 flex-none text-sm"
        onClick={async () => {
          await navigator.clipboard.writeText(value).catch(() => undefined);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        }}
      >
        {copied ? "Copied" : "Copy"}
        <span className="sr-only"> {label}</span>
      </button>
    </div>
  );
}
