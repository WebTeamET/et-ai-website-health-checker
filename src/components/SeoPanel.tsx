// "Where are titles and descriptions missing?" One row per scanned page with its
// title, description and indexing status, so the gaps are visible at a glance.
// Used on the SEO tab and in the printable report (no client-side state).
import type { Scan, SeoFacts } from "@/lib/types";

const TITLE_MAX = 60;
const DESC_MAX = 160;

function status(value: string, max: number, min: number): { tone: "bad" | "warn" | "good"; label: string } {
  if (!value) return { tone: "bad", label: "Missing" };
  if (value.length > max) return { tone: "warn", label: `Too long (${value.length})` };
  if (value.length < min) return { tone: "warn", label: `Short (${value.length})` };
  return { tone: "good", label: `OK (${value.length})` };
}

const TONE = {
  bad: "bg-[#fdecec] text-[#9a1c1c]",
  warn: "bg-gold-wash text-gold-text",
  good: "bg-[#e7f5ee] text-[#1f6b45]",
};

function Pill({ tone, label }: { tone: keyof typeof TONE; label: string }) {
  return <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${TONE[tone]}`}>{label}</span>;
}

export function SeoPagesTable({ scan }: { scan: Scan }) {
  const pages = scan.pages.filter((p): p is typeof p & { seo: SeoFacts } => !p.error && !!p.seo);
  if (!pages.length) return null;
  const missingTitle = pages.filter((p) => !p.seo.title).length;
  const missingDesc = pages.filter((p) => !p.seo.description).length;
  const noindex = pages.filter((p) => /\b(noindex|none)\b/.test(p.seo.robots ?? "")).length;
  const path = (u: string) => {
    try {
      return new URL(u).pathname || "/";
    } catch {
      return u;
    }
  };

  return (
    <section aria-labelledby="seo-pages-heading" className="card p-6 print:break-inside-auto!">
      <p className="mono-label">Search basics, page by page</p>
      <h2 id="seo-pages-heading" className="mt-1 text-2xl font-medium tracking-[-0.02em]">
        Titles and descriptions
      </h2>
      <p className="mt-2 text-sm text-muted">
        {missingTitle || missingDesc
          ? `Missing title: ${missingTitle} of ${pages.length} ${pages.length === 1 ? "page" : "pages"}. Missing meta description: ${missingDesc} of ${pages.length}.`
          : `All ${pages.length} scanned ${pages.length === 1 ? "page has" : "pages have"} a title and a meta description.`}
        {noindex ? ` ${noindex} ${noindex === 1 ? "page is" : "pages are"} hidden from Google (noindex).` : ""} Google shows about{" "}
        {TITLE_MAX} characters of a title and {DESC_MAX} of a description.
      </p>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[720px] print:min-w-0 text-left text-sm">
          <caption className="sr-only">Title, meta description and indexing status for each scanned page</caption>
          <thead className="text-muted">
            <tr className="border-b border-line">
              <th scope="col" className="py-2 pr-4 font-medium">Page</th>
              <th scope="col" className="py-2 pr-4 font-medium">Title</th>
              <th scope="col" className="py-2 pr-4 font-medium">Meta description</th>
              <th scope="col" className="py-2 font-medium">In Google?</th>
            </tr>
          </thead>
          <tbody>
            {pages.map((p) => {
              const t = status(p.seo.title, TITLE_MAX, 10);
              const d = status(p.seo.description, DESC_MAX, 50);
              const hidden = /\b(noindex|none)\b/.test(p.seo.robots ?? "");
              return (
                <tr key={p.url} className="border-b border-line align-top break-inside-avoid">
                  <th scope="row" className="max-w-[180px] py-3 pr-4 font-medium break-all">
                    <a href={p.url} target="_blank" rel="noopener noreferrer" className="text-gold-text underline">
                      {path(p.url)}
                      <span className="sr-only"> (opens in a new tab)</span>
                    </a>
                  </th>
                  <td className="max-w-[260px] py-3 pr-4">
                    <Pill {...t} />
                    {p.seo.title && <p className="mt-1 break-words text-muted">{p.seo.title}</p>}
                  </td>
                  <td className="max-w-[320px] py-3 pr-4">
                    <Pill {...d} />
                    {p.seo.description && <p className="mt-1 break-words text-muted">{p.seo.description}</p>}
                  </td>
                  <td className="py-3">
                    {hidden ? <Pill tone="bad" label="No: noindex" /> : <Pill tone="good" label="Allowed" />}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
