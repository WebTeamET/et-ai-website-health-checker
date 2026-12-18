"use client";

// Filterable list of grouped issues for one audit area.
import { useState } from "react";
import type { Domain, Impact, IssueCategory, Scan } from "@/lib/types";
import type { GroupedIssue } from "@/lib/group";
import { sortGrouped } from "@/lib/group";
import { CATEGORY_LABELS, DOMAIN_CATEGORIES } from "@/lib/rules";
import { IssueCard } from "./IssueCard";

const selectClass = "field h-9";

export function IssueExplorer({ scan, domain, issues }: { scan: Scan; domain: Domain; issues: GroupedIssue[] }) {
  const multiPage = scan.pages.length > 1;
  const inDomain = issues.filter((i) => (i.domain ?? "accessibility") === domain);
  const a11y = domain === "accessibility";
  // Every area except the journey can have warnings and manual checks, so all get the switch.
  const sources =
    domain === "journey"
      ? null
      : [
          { id: "automated", label: "Errors", hint: a11y ? "WCAG 2.2 A/AA failures. These lower the score." : "Confirmed problems. These lower the score." },
          {
            id: "warning",
            label: "Warnings",
            hint: a11y
              ? "Best-practice problems that affect real users, but aren't WCAG failures on their own. Not scored."
              : "Worth improving, but not a confirmed problem. Not scored.",
          },
          { id: "needs-review", label: "Needs manual check", hint: "We found something, but a person must decide if it passes. Not scored." },
        ].map((s) => ({ ...s, count: inDomain.filter((i) => i.source === s.id).length }));
  // Open on the first type that has something, so warnings aren't hidden behind an empty "Errors" list.
  const [source, setSource] = useState<string>(sources?.find((s) => s.count > 0)?.id ?? (sources ? "automated" : "observed"));
  const [impact, setImpact] = useState<Impact | "all">("all");
  const [category, setCategory] = useState<IssueCategory | "all">("all");
  const [page, setPage] = useState("all");

  const visible = sortGrouped(
    inDomain.filter(
      (i) =>
        (domain === "journey" || i.source === source) &&
        (impact === "all" || i.impact === impact) &&
        (category === "all" || i.category === category) &&
        (page === "all" || i.pages.some((p) => p.url === page)),
    ),
  );

  const filtered = impact !== "all" || category !== "all" || page !== "all";
  const current = sources?.find((s) => s.id === source);
  const elsewhere = sources?.filter((s) => s.id !== source && s.count > 0) ?? [];
  function clearFilters() {
    setImpact("all");
    setCategory("all");
    setPage("all");
  }

  return (
    <section aria-label="Issues" className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        {sources && (
          <div role="group" aria-label="Issue type" className="inline-flex flex-wrap rounded-[20px] border border-[#e4e6ea] bg-white p-1">
            {sources.map((s) => (
              <button
                key={s.id}
                type="button"
                aria-pressed={source === s.id}
                onClick={() => setSource(s.id)}
                className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
                  source === s.id ? "bg-ink text-white" : "text-muted hover:text-ink"
                }`}
              >
                {s.label} ({s.count})
              </button>
            ))}
          </div>
        )}
        <label className="flex items-center gap-2 text-sm text-muted">
          Severity
          <select className={selectClass} value={impact} onChange={(e) => setImpact(e.target.value as Impact | "all")}>
            <option value="all">All</option>
            <option value="critical">Critical</option>
            <option value="serious">Serious</option>
            <option value="moderate">Moderate</option>
            <option value="minor">Minor</option>
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm text-muted">
          Area
          <select className={selectClass} value={category} onChange={(e) => setCategory(e.target.value as IssueCategory | "all")}>
            <option value="all">All</option>
            {DOMAIN_CATEGORIES[domain].map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
        </label>
        {multiPage && (
          <label className="flex items-center gap-2 text-sm text-muted">
            Page
            <select className={`${selectClass} max-w-56`} value={page} onChange={(e) => setPage(e.target.value)}>
              <option value="all">All pages</option>
              {scan.pages
                .filter((p) => !p.error)
                .map((p) => (
                  <option key={p.url} value={p.url}>
                    {p.title}
                  </option>
                ))}
            </select>
          </label>
        )}
        <p className="flex w-full flex-wrap justify-between gap-2 text-sm text-muted sm:order-last" aria-live="polite">
          <span>{current?.hint}</span>
          <span>
          {visible.length} {domain === "journey" ? "concern" : source === "warning" ? "warning" : source === "automated" ? "error" : "item"}
          {visible.length === 1 ? "" : "s"}
          </span>
        </p>
      </div>

      {visible.length === 0 ? (
        <div className="card p-8 text-center text-muted">
          <p>
            {inDomain.length === 0
              ? "Nothing found in this area. Nice work."
              : filtered
                ? "No issues match these filters."
                : `No ${current?.id === "automated" ? "errors" : current?.id === "warning" ? "warnings" : "manual checks"} in this area.`}
          </p>
          {/* Never a dead end: offer the way to what was found. */}
          {inDomain.length > 0 && (
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {filtered && (
                <button type="button" onClick={clearFilters} className="btn-ghost h-9 text-sm">
                  Clear filters
                </button>
              )}
              {!filtered &&
                elsewhere.map((s) => (
                  <button key={s.id} type="button" onClick={() => setSource(s.id)} className="btn-ghost h-9 text-sm">
                    Show {s.label.toLowerCase()} ({s.count})
                  </button>
                ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          {visible.map((issue) => (
            <IssueCard key={issue.id} issue={issue} multiPage={multiPage} scanId={scan.id} />
          ))}
        </div>
      )}
    </section>
  );
}
