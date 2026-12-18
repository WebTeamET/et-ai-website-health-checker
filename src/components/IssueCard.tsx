"use client";

import { useState } from "react";
import type { GroupedIssue } from "@/lib/group";
import { CATEGORY_LABELS } from "@/lib/rules";
import { guidanceFor } from "@/lib/guidance";
import { ImpactBadge, ReleaseBadge, SourceBadge } from "./Badges";
import { AiExplain } from "./AiExplain";
import { useFix } from "./Team";

function pathOf(url: string) {
  try {
    const u = new URL(url);
    return u.pathname + u.search || "/";
  } catch {
    return url;
  }
}

/** First line of the engine's explanation, minus the "Fix any of the following:" preamble. */
function evidenceLine(summary?: string): string | undefined {
  return summary
    ?.split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !/^Fix (any|all) of the following:?$/i.test(l))[0];
}

/**
 * One issue as a compact row that expands into evidence → likely consequence, and for
 * signed-in staff also → recommended action → how to verify.
 * `open` renders it expanded with no toggle (used in the printable report).
 */
export function IssueCard({ issue, multiPage, open: forceOpen, scanId }: { issue: GroupedIssue; multiPage: boolean; open?: boolean; scanId?: string }) {
  const [openState, setOpen] = useState(false);
  const open = forceOpen || openState;
  const g = guidanceFor(issue.ruleId, issue.category);
  const fix = useFix(issue.ruleId); // staff only
  const firstNode = issue.pages[0]?.nodes[0];
  const evidence = evidenceLine(firstNode?.failureSummary);
  const panelId = `detail-${issue.id.replace(/[^a-z0-9-]/gi, "-")}`;
  const spread = multiPage
    ? `${issue.pages.length} page${issue.pages.length === 1 ? "" : "s"} · ${issue.totalNodes} item${issue.totalNodes === 1 ? "" : "s"}`
    : `${issue.totalNodes} item${issue.totalNodes === 1 ? "" : "s"}`;

  const header = (
    <>
      <ReleaseBadge group={issue.releaseGroup} />
      <span className="min-w-0 flex-1">
        <span className="block font-medium text-ink">{issue.title}</span>
        <span className="mt-0.5 block text-xs text-muted">
          {CATEGORY_LABELS[issue.category]} · {spread}
          {issue.wcag.length > 0 && ` · WCAG ${issue.wcag.join(", ")}`}
        </span>
      </span>
      <span className="hidden flex-none items-center gap-2 @xl:flex">
        <ImpactBadge impact={issue.impact} />
      </span>
    </>
  );

  return (
    <article className="card overflow-hidden">
      {forceOpen ? (
        <div className="flex items-center gap-3 px-5 py-4">{header}</div>
      ) : (
        <h3>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => setOpen((v) => !v)}
            className="flex w-full items-center gap-3 px-5 py-4 text-left hover:bg-[#fafafb]"
          >
            {header}
            <span aria-hidden="true" className={`flex-none text-muted transition-transform ${open ? "rotate-180" : ""}`}>
              ▾
            </span>
          </button>
        </h3>
      )}

      {open && (
        <div id={panelId} className="border-t border-[#eceef1] px-5 pt-4 pb-5">
          <div className="flex flex-wrap items-center gap-2">
            <SourceBadge source={issue.source} />
            <span className="@xl:hidden">
              <ImpactBadge impact={issue.impact} />
            </span>
            <span className="text-xs text-muted">Seen on {issue.viewports.join(" & ")}</span>
          </div>
          <p className="mt-3 text-muted">{issue.description}</p>

          <ol className="mt-4 grid gap-3 @4xl:grid-cols-2">
            <Step n={1} title="Evidence">
              <p>
                Found on {issue.totalNodes} item{issue.totalNodes === 1 ? "" : "s"}
                {multiPage && ` across ${issue.pages.length} page${issue.pages.length === 1 ? "" : "s"}`}.
                {evidence && <> {evidence.replace(/\.$/, "")}.</>}
              </p>
              {firstNode && (
                <pre tabIndex={0} className="mt-2 overflow-x-auto rounded-lg bg-ink p-2.5 text-xs text-[#f3f1ea]">
                  <code>{firstNode.html}</code>
                </pre>
              )}
            </Step>
            <Step n={2} title={issue.source === "observed" ? "Possible consequence" : "Likely consequence"}>
              <p>{g.consequence}</p>
            </Step>
            {fix && (
              <>
                <Step n={3} title="Recommended action" highlight>
                  <p>{fix.action}</p>
                  {fix.before && fix.after && (
                    <div className="mt-2 grid min-w-0 gap-2">
                      <CodeBlock label="Before" code={fix.before} />
                      <CodeBlock label="After" code={fix.after} good />
                    </div>
                  )}
                  {!fix.before && fix.after && (
                    <div className="mt-2 min-w-0">
                      <CodeBlock label="Example" code={fix.after} good />
                    </div>
                  )}
                </Step>
                <Step n={4} title="How to verify the fix">
                  <p>{fix.verify}</p>
                </Step>
              </>
            )}
          </ol>

          {fix && scanId && !forceOpen && <AiExplain scanId={scanId} issueKey={issue.id} />}

          {!forceOpen && (
            <details className="mt-4">
              <summary className="cursor-pointer text-sm font-medium text-gold-text hover:underline">
                Show all {issue.totalNodes} affected item{issue.totalNodes === 1 ? "" : "s"}
              </summary>
              <div className="mt-3 space-y-4">
                {issue.pages.map((page) => (
                  <div key={page.url}>
                    {multiPage && <p className="mb-2 break-all font-mono text-xs text-muted">{pathOf(page.url)}</p>}
                    <ul className="space-y-2">
                      {page.nodes.map((node, i) => (
                        <li key={`${node.target}-${i}`} className="tile p-3">
                          <p className="text-xs text-muted">
                            Where: <code className="break-all text-ink">{node.target}</code>
                          </p>
                          <pre tabIndex={0} className="mt-2 overflow-x-auto rounded-lg bg-ink p-3 text-xs text-[#f3f1ea]">
                            <code>{node.html}</code>
                          </pre>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </details>
          )}

          {issue.helpUrl && (
            <a
              href={issue.helpUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-block text-sm font-medium text-gold-text underline underline-offset-2"
            >
              Learn more<span className="sr-only"> about {issue.title} (opens in a new tab)</span>
            </a>
          )}
        </div>
      )}
    </article>
  );
}

function Step({ n, title, highlight, children }: { n: number; title: string; highlight?: boolean; children: React.ReactNode }) {
  return (
    <li className={`min-w-0 rounded-xl p-4 text-sm ${highlight ? "border border-gold/50 bg-gold-wash/70" : "tile"}`}>
      <p className="mb-1.5 flex items-center gap-2 font-mono text-xs tracking-[0.08em] text-muted uppercase">
        <span aria-hidden="true" className="grid size-5 place-items-center rounded-full bg-ink text-xs text-white">
          {n}
        </span>
        {title}
      </p>
      <div className="text-ink/90">{children}</div>
    </li>
  );
}

function CodeBlock({ label, code, good }: { label: string; code: string; good?: boolean }) {
  return (
    <div className="min-w-0">
      <p className={`font-mono text-xs tracking-[0.08em] uppercase ${good ? "text-[#1f6b45]" : "text-[#9a1c1c]"}`}>
        {good ? "✓ " : "✗ "}
        {label}
      </p>
      <pre tabIndex={0} className="mt-1 overflow-x-auto rounded-lg bg-ink p-2.5 text-xs text-[#f3f1ea]">
        <code>{code}</code>
      </pre>
    </div>
  );
}
