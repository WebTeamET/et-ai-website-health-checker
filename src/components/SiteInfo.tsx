// "About this site": domain age, number of pages and the technology in use, with
// the version we saw and whether a better one exists. Also used in the PDF.
import type { PublicData, Scan, TechInfo } from "@/lib/types";

const date = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** Age as of when the data was collected (keeps saved reports stable). */
export function ageOf(data: PublicData | undefined): string | null {
  if (!data?.domain?.registered) return null;
  const years = (Date.parse(data.fetchedAt) - Date.parse(data.domain.registered)) / (365.25 * 864e5);
  const n = years < 1 ? Math.max(1, Math.round(years * 12)) : Math.floor(years);
  return `${n} ${years < 1 ? "month" : "year"}${n === 1 ? "" : "s"}`;
}

/** Technology list; older scans only stored the names. */
export function techOf(data: PublicData | undefined): TechInfo[] {
  return data?.techInfo ?? (data?.tech ?? []).map((name) => ({ name, status: "unknown" as const }));
}

export function SiteFacts({ scan }: { scan: Scan }) {
  const data = scan.publicData;
  const expires = data?.domain?.expires;
  const total = data?.sitemap?.found ? data.sitemap.pages : undefined;
  const facts = [
    { label: "Domain age", value: ageOf(data) ?? "Not public", note: data?.domain?.registered ? `Since ${date(data.domain.registered)}` : "The registry doesn't publish it" },
    { label: "Domain renews", value: expires ? date(expires) : "Not public", note: expires ? "Keep auto-renew on" : "The registry doesn't publish it" },
    { label: "Total pages", value: total !== undefined ? total.toLocaleString("en-US") : "Unknown", note: total !== undefined ? "Listed in the sitemap" : "No sitemap found" },
    { label: "Pages checked", value: String(scan.summary?.pagesScanned ?? 0), note: "In this scan" },
  ];
  return (
    <dl className="grid grid-cols-2 gap-2 @xl:grid-cols-4 print:gap-3">
      {facts.map((f) => (
        <div key={f.label} className="rounded-xl border border-[#e4e6ea] bg-white p-3.5 print:p-4">
          <dt className="text-xs text-muted">{f.label}</dt>
          <dd className="mt-0.5 text-lg leading-snug font-medium">{f.value}</dd>
          <dd className="text-xs text-muted">{f.note}</dd>
        </div>
      ))}
    </dl>
  );
}

const STATUS: Record<TechInfo["status"], { label: string; cls: string }> = {
  current: { label: "✓ Up to date", cls: "bg-[#e7f5ee] text-[#1f6b45]" },
  update: { label: "↑ Update available", cls: "bg-gold-wash text-gold-text" },
  unsupported: { label: "✕ No longer supported", cls: "bg-[#fdecec] text-[#9a1c1c]" },
  hidden: { label: "Version not visible", cls: "bg-[#eef0f3] text-[#4b525c]" },
  unknown: { label: "Not checked", cls: "bg-[#eef0f3] text-[#4b525c]" },
  managed: { label: "✓ Managed by provider", cls: "bg-[#e7f5ee] text-[#1f6b45]" },
};
const ORDER: TechInfo["status"][] = ["unsupported", "update", "current", "hidden", "unknown", "managed"];

function StatusBadge({ status }: { status: TechInfo["status"] }) {
  return <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${STATUS[status].cls}`}>{STATUS[status].label}</span>;
}

export function TechTable({ data, max }: { data?: PublicData; max?: number }) {
  // What needs attention comes first.
  const all = techOf(data).sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status));
  const rows = max ? all.slice(0, max) : all;
  if (!rows.length) return <p className="rounded-xl border border-[#e4e6ea] bg-white p-4 text-sm text-muted">We didn&apos;t recognise the technology. It may be custom-built.</p>;
  return (
    <div className="overflow-x-auto rounded-xl border border-[#e4e6ea] bg-white">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">Technology used on the site, with versions</caption>
        <thead className="bg-[#f6f7f9] text-muted">
          <tr>
            <th scope="col" className="px-4 py-2 font-medium">Technology</th>
            <th scope="col" className="px-3 py-2 font-medium">In use</th>
            <th scope="col" className="px-3 py-2 font-medium">Better version</th>
            <th scope="col" className="hidden px-4 py-2 font-medium @lg:table-cell">Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((t) => (
            <tr key={t.name} className="border-t border-[#eceef1]">
              <th scope="row" className="px-4 py-2.5 print:py-2.5 font-medium">
                {t.name}
                {/* Narrow screens: no room for a fourth column. */}
                <span className="mt-1 block @lg:hidden">
                  <StatusBadge status={t.status} />
                </span>
              </th>
              <td className="px-3 py-2.5 print:py-2.5 tabular-nums">{t.version ?? "—"}</td>
              <td className="px-3 py-2.5 print:py-2.5 tabular-nums">
                {t.better ? <strong className="font-semibold">{t.better}</strong> : t.status === "current" ? "Yours is fine" : "—"}
                {/* A newer main version is optional: it usually needs testing first. */}
                {t.newest && t.newest !== t.better && t.newest !== t.version && <span className="block text-xs text-muted print:ml-1.5 print:inline">Newest: {t.newest}</span>}
              </td>
              <td className="hidden px-4 py-2.5 print:py-2.5 @lg:table-cell">
                <StatusBadge status={t.status} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {all.length > rows.length && <p className="border-t border-[#eceef1] px-4 py-2 text-xs text-muted">+ {all.length - rows.length} more in the online report</p>}
    </div>
  );
}
