import type { CSSProperties } from "react";

// Card backdrop used inside each box: a white card whose top part (the icon and name) is a
// band in the category's own colour (blue, violet, teal, amber, green, rose, slate) with
// a dot pattern. Numbers and text below sit on plain white, so they stay easy to read. Drop <PatternFill /> as the first child of a box that is
// `relative isolate overflow-hidden`. Decorative only: aria-hidden and left out of the PDF.

/** Per-category colours: `rgb` ("r g b") drives the band, stripes and border; `bg` is a flat tint of it. */
export const CARD_TONE: Record<string, { bg: string; solid: string; rgb: string }> = {
  performance: { bg: "#e8f0ff", solid: "#f2f6ff", rgb: "59 100 200" },
  links: { bg: "#efe9ff", solid: "#f6f2ff", rgb: "110 80 200" },
  accessibility: { bg: "#e3f5f1", solid: "#eef9f6", rgb: "20 130 110" },
  seo: { bg: "#fff3d6", solid: "#fff8e8", rgb: "190 130 0" },
  security: { bg: "#e6f4e6", solid: "#eff8ef", rgb: "40 130 60" },
  mobile: { bg: "#ffe8ee", solid: "#fff2f5", rgb: "200 60 90" },
  platform: { bg: "#eceff3", solid: "#f4f6f8", rgb: "60 70 90" },
};


/** The same dot pattern on every card's header band, drawn in that category's colour. */
function bandPattern(rgb: string): { image: string; size: string } {
  return { image: `radial-gradient(rgb(${rgb} / 0.28) 1.4px, transparent 1.6px)`, size: "12px 12px" };
}

/** Colour tint, dot pattern and bottom line of a category band, for any box (panel headers too). */
export function bandStyle(tone?: string): CSSProperties {
  const c = CARD_TONE[tone && CARD_TONE[tone] ? tone : "platform"];
  const pattern = bandPattern(c.rgb);
  return {
    backgroundColor: `rgb(${c.rgb} / 0.10)`,
    backgroundImage: pattern.image,
    backgroundSize: pattern.size,
    borderBottom: `1px solid rgb(${c.rgb} / 0.25)`,
  };
}

/** Very light solid category colour for a panel header (no pattern), with a matching bottom line. */
export function headerStyle(tone?: string): CSSProperties {
  const c = CARD_TONE[tone && CARD_TONE[tone] ? tone : "platform"];
  return { backgroundColor: c.solid, borderBottom: `1px solid rgb(${c.rgb} / 0.2)` };
}

export function PatternFill({ tone, band = 60 }: { tone?: string; /** Height of the coloured header band, in px. */ band?: number }) {
  return (
    <span aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-white print:hidden">
      <span
        className="absolute inset-x-0 top-0"
        style={{ height: band, ...bandStyle(tone) }}
      />
    </span>
  );
}
