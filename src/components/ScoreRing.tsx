import { useId } from "react";
import { scoreBand } from "@/lib/scoring";

const TONE = {
  good: { stroke: "#1f7a4d", light: "#7fd3a4", text: "text-[#1f6b45]" },
  fair: { stroke: "#eda800", light: "#fbdc8a", text: "text-gold-text" },
  poor: { stroke: "#c2410c", light: "#f6a57f", text: "text-[#9a3412]" },
};

/** Circular score gauge. Number and label are real text for screen readers. */
export function ScoreRing({ score, size = 176, compact, caption = true, gradient, word }: { score: number; size?: number; compact?: boolean; caption?: boolean; /** Light to full colour around the ring. */ gradient?: boolean; /** Replaces the score's own word, e.g. for a critical problem. */ word?: { label: string; tone: keyof typeof TONE } }) {
  const band = word ?? scoreBand(score);
  const tone = TONE[band.tone];
  const fill = useId();
  const r = 42;
  const circumference = 2 * Math.PI * r;
  const offset = circumference * (1 - score / 100);

  const ring = (
    <div className="relative flex-none" style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" className="size-full -rotate-90" aria-hidden="true">
        {gradient && (
          // Light at the top right, full colour at the bottom left (the drawing is turned a quarter).
          <linearGradient id={fill} gradientUnits="userSpaceOnUse" x1="90" y1="90" x2="15" y2="15">
            <stop stopColor={tone.light} />
            <stop offset="1" stopColor={tone.stroke} />
          </linearGradient>
        )}
        <circle cx="50" cy="50" r={r} fill="none" stroke="#eef0f3" strokeWidth={compact ? 11 : 8} />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke={gradient ? `url(#${fill})` : tone.stroke}
          strokeWidth={compact ? 11 : 8}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
        />
      </svg>
      {/* Number and "/100" on one line, sized from the ring so even 100/100 fits inside it. */}
      <div className="absolute inset-0 flex items-baseline justify-center" style={{ lineHeight: `${size}px` }}>
        <span className={`${compact ? "text-xl" : ""} font-medium tracking-[-0.04em] text-ink`} style={{ lineHeight: "inherit", fontSize: compact ? undefined : size * 0.27 }}>
          {score}
        </span>
        {!compact && (
          <span aria-hidden="true" className="ml-0.5 text-muted" style={{ fontSize: Math.max(12, size * 0.11) }}>
            /100
          </span>
        )}
        <span className="sr-only"> out of 100</span>
      </div>
    </div>
  );
  if (compact || !caption) return ring;
  return (
    <figure className="flex flex-col items-center gap-3">
      {ring}
      <figcaption className={`text-sm font-medium ${tone.text}`}>{band.label}</figcaption>
    </figure>
  );
}
