"use client";

// Accessible tabs (WAI-ARIA tabs pattern): arrow keys move between tabs,
// Home/End jump to the ends, and the active tab is kept in the URL hash
// so a refresh or shared link opens the same tab.
import { useEffect, useRef, useState } from "react";

export interface TabDef {
  id: string;
  label: string;
  count?: number;
  /** Highlight the count (e.g. there are blockers). */
  alert?: boolean;
}

export function useHashTab(ids: string[], fallback: string) {
  const [active, setActive] = useState(fallback);
  useEffect(() => {
    const read = () => {
      const h = window.location.hash.slice(1);
      if (ids.includes(h)) setActive(h);
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
    // ids is a stable list per render of the results page
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const select = (id: string) => {
    setActive(id);
    history.replaceState(null, "", `#${id}`);
  };
  return [active, select] as const;
}

export function TabList({
  tabs,
  active,
  onSelect,
  label,
  variant = "underline",
}: {
  tabs: TabDef[];
  active: string;
  onSelect: (id: string) => void;
  label: string;
  /** "pill": bold filled tabs, for the main report's category tabs. */
  variant?: "underline" | "pill";
}) {
  const pill = variant === "pill";
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});

  function onKey(e: React.KeyboardEvent, index: number) {
    let next = -1;
    if (e.key === "ArrowRight") next = (index + 1) % tabs.length;
    if (e.key === "ArrowLeft") next = (index - 1 + tabs.length) % tabs.length;
    if (e.key === "Home") next = 0;
    if (e.key === "End") next = tabs.length - 1;
    if (next < 0) return;
    e.preventDefault();
    onSelect(tabs[next].id);
    refs.current[tabs[next].id]?.focus();
  }

  return (
    <div role="tablist" aria-label={label} className={`flex overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${pill ? "gap-1.5 p-1" : "gap-1"}`}>
      {tabs.map((t, i) => {
        const selected = t.id === active;
        return (
          <button
            key={t.id}
            ref={(el) => {
              refs.current[t.id] = el;
            }}
            id={`tab-${t.id}`}
            role="tab"
            type="button"
            aria-selected={selected}
            aria-controls={`panel-${t.id}`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onSelect(t.id)}
            onKeyDown={(e) => onKey(e, i)}
            className={
              pill
                ? `flex flex-none items-center gap-2 rounded-full px-4 py-2.5 text-sm font-medium whitespace-nowrap transition-colors ${
                    selected ? "bg-ink text-white shadow-sm" : "bg-white text-ink/80 ring-1 ring-ink/10 hover:ring-ink/30"
                  }`
                : `relative flex flex-none items-center gap-2 rounded-t-lg px-4 py-3 text-sm font-medium whitespace-nowrap transition-colors ${
                    selected ? "text-ink" : "text-muted hover:text-ink"
                  }`
            }
          >
            {t.label}
            {t.count !== undefined && (
              <span
                className={`rounded-full px-1.5 py-px font-mono text-xs ${
                  t.alert ? "bg-[#d92d20] text-white" : selected ? (pill ? "bg-gold text-ink" : "bg-ink text-white") : "bg-[#eceef1] text-muted"
                }`}
              >
                {t.count}
              </span>
            )}
            {selected && !pill && <span aria-hidden="true" className="absolute inset-x-3 -bottom-px h-[3px] rounded-full bg-gold" />}
          </button>
        );
      })}
    </div>
  );
}

export function TabPanel({ id, active, children }: { id: string; active: string; children: React.ReactNode }) {
  if (id !== active) return null;
  return (
    <div role="tabpanel" id={`panel-${id}`} aria-labelledby={`tab-${id}`} tabIndex={0} className="space-y-6 focus-visible:outline-offset-8">
      {children}
    </div>
  );
}
