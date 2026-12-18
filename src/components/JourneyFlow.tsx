"use client";

// Sankey-style journey flow: Entry → Explore → Convert.
// Bands show the links between scanned pages. With imported analytics, node size
// is real sessions; without it, size is how many scanned pages link there.
// We never draw or claim drop-off numbers we didn't measure.
import { useMemo, useState } from "react";
import type { JourneyMap, JourneyStage, PageType } from "@/lib/types";

export type TrafficByUrl = Record<string, { value: number; label: string }>;

const W = 1000;
const NODE_W = 14;
const COL_X: Record<"entry" | "explore" | "convert", number> = { entry: 70, explore: 490, convert: 900 };
const COLOR: Record<"entry" | "explore" | "convert", string> = { entry: "#3b6cf6", explore: "#d6338a", convert: "#f59f0b" };
const CONVERSION = "#16a34a";

const TYPE_LABEL: Record<PageType, string> = {
  home: "Home", landing: "Landing", service: "Service", product: "Product", pricing: "Pricing", contact: "Contact",
  booking: "Booking", checkout: "Checkout", about: "About", content: "Article", other: "Page",
};

const colOf = (s: JourneyStage) => (s === "other" ? "explore" : s);

function pathOf(url: string) {
  try {
    return new URL(url).pathname || "/";
  } catch {
    return url;
  }
}

interface LaidNode {
  url: string;
  title: string;
  type: PageType;
  col: "entry" | "explore" | "convert";
  conversion: boolean;
  concerns: number;
  hasCta: boolean;
  weight: number;
  x: number;
  y: number;
  h: number;
  out: number;
  in: number;
  traffic?: { value: number; label: string };
}

export function JourneyFlow({ map, traffic }: { map: JourneyMap; traffic?: TrafficByUrl }) {
  const [active, setActive] = useState<string | null>(null);
  const hasTraffic = !!traffic && map.nodes.some((n) => traffic[n.url]);

  const layout = useMemo(() => {
    const order = ["entry", "explore", "convert"] as const;
    // Only forward edges (left → right) are drawn as bands.
    const rank = { entry: 0, explore: 1, convert: 2 };
    const nodesBase = map.nodes.map((n) => ({ ...n, col: colOf(n.stage) }));
    const colByUrl = new Map(nodesBase.map((n) => [n.url, n.col]));
    const forward = map.edges.filter((e) => {
      const a = colByUrl.get(e.from);
      const b = colByUrl.get(e.to);
      return a && b && rank[b] > rank[a];
    });

    const maxRows = Math.max(...order.map((c) => nodesBase.filter((n) => n.col === c).length), 1);
    const H = Math.max(300, maxRows * 70);
    const GAP = 22;

    const nodes: LaidNode[] = [];
    for (const c of order) {
      const inCol = nodesBase.filter((n) => n.col === c);
      const weights = inCol.map((n) =>
        hasTraffic ? Math.max(traffic![n.url]?.value ?? 0, 1) : 1 + forward.filter((e) => e.to === n.url).length,
      );
      const total = weights.reduce((a, b) => a + b, 0) || 1;
      const usable = H - GAP * Math.max(inCol.length - 1, 0);
      let y = 0;
      inCol.forEach((n, i) => {
        // Square-root scale keeps small pages visible next to the home page.
        const h = Math.max(22, (Math.sqrt(weights[i]) / inCol.reduce((s, _, j) => s + Math.sqrt(weights[j]), 0)) * usable);
        nodes.push({
          url: n.url,
          title: n.title,
          type: n.type,
          col: c,
          conversion: n.isConversionPoint,
          concerns: n.concerns,
          hasCta: n.hasCta,
          weight: weights[i] / total,
          x: COL_X[c],
          y,
          h,
          out: forward.filter((e) => e.from === n.url).length,
          in: forward.filter((e) => e.to === n.url).length,
          traffic: traffic?.[n.url],
        });
        y += h + GAP;
      });
      // Centre shorter columns vertically.
      const used = y - GAP;
      const shift = (H - used) / 2;
      nodes.filter((n) => n.col === c).forEach((n) => (n.y += shift));
    }

    // Bands: each node's height is shared by its outgoing (left) and incoming (right) bands.
    const byUrl = new Map(nodes.map((n) => [n.url, n]));
    const outOffset = new Map<string, number>();
    const inOffset = new Map<string, number>();
    const bands = forward.map((e) => {
      const a = byUrl.get(e.from)!;
      const b = byUrl.get(e.to)!;
      const t = Math.max(3, Math.min(a.h / Math.max(a.out, 1), b.h / Math.max(b.in, 1)));
      const y1 = a.y + (outOffset.get(a.url) ?? 0);
      const y2 = b.y + (inOffset.get(b.url) ?? 0);
      outOffset.set(a.url, (outOffset.get(a.url) ?? 0) + t);
      inOffset.set(b.url, (inOffset.get(b.url) ?? 0) + t);
      const x1 = a.x + NODE_W;
      const x2 = b.x;
      const mx = (x1 + x2) / 2;
      const d = `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2} L${x2},${y2 + t} C${mx},${y2 + t} ${mx},${y1 + t} ${x1},${y1 + t} Z`;
      return { key: `${e.from}->${e.to}`, d, color: COLOR[a.col], from: e.from, to: e.to, cta: e.kind !== "link" };
    });

    // Dead ends: pages before the Convert column with no onward path to another scanned page.
    const deadEnds = nodes
      .filter((n) => n.col !== "convert" && n.out === 0)
      .map((n) => ({ url: n.url, d: `M${n.x + NODE_W},${n.y} h70 v${n.h} h-70 Z`, y: n.y, h: n.h, x: n.x + NODE_W }));

    return { nodes, bands, deadEnds, H };
  }, [map, traffic, hasTraffic]);

  const { nodes, bands, deadEnds, H } = layout;
  const activeNode = nodes.find((n) => n.url === active);
  const PAD_TOP = 54; // room for column titles

  return (
    <div className="overflow-x-auto">
      <div className="relative min-w-[600px]" style={{ height: H + PAD_TOP + 20 }} onMouseLeave={() => setActive(null)}>
        {/* Column titles */}
        {(["entry", "explore", "convert"] as const).map((c, i) => (
          <div
            key={c}
            className="absolute top-0 text-xs"
            style={{ left: `${(COL_X[c] / W) * 100}%`, transform: c === "convert" ? "translateX(-80%)" : undefined }}
          >
            <span className="font-mono text-gold-text">0{i + 1}</span>{" "}
            <span className="font-medium text-ink">{c === "entry" ? "Entry" : c === "explore" ? "Explore" : "Convert"}</span>
            <span className="block text-muted">{nodes.filter((n) => n.col === c).length} {nodes.filter((n) => n.col === c).length === 1 ? "page" : "pages"}</span>
          </div>
        ))}

        <svg
          aria-hidden="true"
          className="absolute inset-x-0"
          style={{ top: PAD_TOP, height: H }}
          width="100%"
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
        >
          <defs>
            <linearGradient id="dead" x1="0" x2="1">
              <stop offset="0" stopColor="#dc2626" stopOpacity="0.28" />
              <stop offset="1" stopColor="#dc2626" stopOpacity="0" />
            </linearGradient>
          </defs>
          {bands.map((b) => {
            const lit = !active || b.from === active || b.to === active;
            return <path key={b.key} d={b.d} fill={b.color} fillOpacity={lit ? (b.cta ? 0.32 : 0.18) : 0.05} />;
          })}
          {deadEnds.map((d) => (
            <path key={d.url} d={d.d} fill="url(#dead)" opacity={!active || active === d.url ? 1 : 0.3} />
          ))}
          {nodes.map((n) => (
            <rect key={n.url} x={n.x} y={n.y} width={NODE_W} height={n.h} rx="2" fill={n.conversion ? CONVERSION : COLOR[n.col]} />
          ))}
        </svg>

        {/* Labels + focusable hit areas (HTML, so keyboard and screen readers work) */}
        {nodes.map((n) => {
          const leftPct = (n.x / W) * 100;
          const labelRight = n.col === "convert";
          return (
            <button
              key={n.url}
              type="button"
              onMouseEnter={() => setActive(n.url)}
              onFocus={() => setActive(n.url)}
              onBlur={() => setActive(null)}
              onClick={() => setActive((v) => (v === n.url ? null : n.url))}
              className={`absolute flex max-w-[min(210px,19%)] flex-col rounded-md bg-white/85 px-2 py-1 text-left text-xs shadow-[0_1px_2px_rgb(16_24_40/0.06)] hover:bg-white ${labelRight ? "items-end text-right" : ""}`}
              style={{
                top: PAD_TOP + n.y + Math.min(n.h / 2, 40) - 18,
                left: labelRight ? undefined : `calc(${leftPct}% + 18px)`,
                right: labelRight ? `calc(${100 - leftPct}% + 4px)` : undefined,
              }}
            >
              <span className="w-full truncate font-medium text-ink">{n.title}</span>
              <span className="text-muted">
                {TYPE_LABEL[n.type]}
                {n.traffic && ` · ${n.traffic.value.toLocaleString()} ${n.traffic.label}`}
                {n.concerns > 0 && <span className="text-[#b42318]"> · ⚠ {n.concerns}</span>}
                {/* Extra detail for screen readers, added to the visible text so voice control still works. */}
                <span className="sr-only">
                  . {n.concerns} concerns. {n.out} onward paths.
                </span>
              </span>
            </button>
          );
        })}

        {/* Detail card for the hovered / focused page */}
        {activeNode && (
          <div
            role="status"
            className="pointer-events-none absolute z-10 w-[290px] overflow-hidden rounded-xl bg-white shadow-[0_12px_32px_-8px_rgb(16_24_40/0.3)] ring-1 ring-black/5"
            style={{
              top: Math.min(PAD_TOP + activeNode.y + activeNode.h / 2 + 24, H - 40),
              left: `clamp(0px, calc(${(activeNode.x / W) * 100}% - 120px), calc(100% - 290px))`,
            }}
          >
            <p className="break-words bg-ink px-4 py-2.5 text-center text-sm font-medium text-white">{activeNode.title}</p>
            <dl className="grid grid-cols-3 divide-x divide-[#eceef1] py-3 text-center">
              <div>
                <dt className="font-mono text-xs tracking-[0.08em] text-muted uppercase">{activeNode.traffic ? activeNode.traffic.label : "Type"}</dt>
                <dd className="mt-1 text-lg font-medium text-[#3b6cf6]">
                  {activeNode.traffic ? activeNode.traffic.value.toLocaleString() : TYPE_LABEL[activeNode.type]}
                </dd>
              </div>
              <div>
                <dt className="font-mono text-xs tracking-[0.08em] text-[#b42318] uppercase">Concerns</dt>
                <dd className="mt-1 text-lg font-medium text-[#b42318]">{activeNode.concerns}</dd>
              </div>
              <div>
                <dt className="font-mono text-xs tracking-[0.08em] text-[#15803d] uppercase">Paths on</dt>
                <dd className="mt-1 text-lg font-medium text-[#15803d]">{activeNode.col === "convert" ? "Goal" : activeNode.out}</dd>
              </div>
            </dl>
            <p className="border-t border-[#eceef1] px-4 py-2 text-xs text-muted">
              {activeNode.conversion
                ? "Conversion point: visitors can enquire, book or buy here."
                : activeNode.out === 0
                  ? "Dead end: no link onward to the other pages we scanned."
                  : !activeNode.hasCta
                    ? "No clear call to action on this page."
                    : pathOf(activeNode.url)}
            </p>
          </div>
        )}
      </div>

      {/* Legend */}
      <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted">
        <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-[#3b6cf6]" />Entry</li>
        <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-[#d6338a]" />Explore</li>
        <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-[#f59f0b]" />Convert</li>
        <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-[#16a34a]" />Conversion point</li>
        <li className="flex items-center gap-1.5"><span className="h-2.5 w-5 rounded-sm bg-gradient-to-r from-[#dc2626]/40 to-transparent" />Dead end</li>
        <li>Darker bands = call-to-action links · {hasTraffic ? "Size = real sessions from your data" : "Size = links from other scanned pages"}</li>
      </ul>
    </div>
  );
}
