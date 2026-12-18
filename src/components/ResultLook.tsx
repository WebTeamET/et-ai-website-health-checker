"use client";

// Shared pieces of the result page look (approved prototype, styles in globals.css "Result page look").
import { useEffect, useRef, useState, type ButtonHTMLAttributes, type MouseEvent, type ReactNode } from "react";

/** Pill path along the button's edge (1px in), starting top centre, clockwise. */
function pillPath(w: number, h: number) {
  const i = 1, r = (h - 2 * i) / 2;
  return `M ${w / 2} ${i} H ${w - i - r} A ${r} ${r} 0 0 1 ${w - i - r} ${h - i} H ${i + r} A ${r} ${r} 0 0 1 ${i + r} ${i} Z`;
}

/** The reference site's button (see .ec-btn in globals.css): comet ring, bubble hover.
 *  A link when `href` is given, otherwise a button. `gold` gives the filled gold version. */
export function OrbitButton({
  href,
  gold,
  outline,
  target,
  className = "",
  children,
  ...rest
}: { href?: string; target?: string; gold?: boolean; /** Plain dark outline, no comet (the reference's second button). */ outline?: boolean; children: ReactNode } & ButtonHTMLAttributes<HTMLButtonElement>) {
  const ref = useRef<HTMLElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Redraw the ring whenever the button changes size (text change, wrapping, zoom).
    const ro = new ResizeObserver(() => setSize({ w: el.offsetWidth, h: el.offsetHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // The hover bubble grows from where the mouse came in (keyboard focus: from the centre).
  function onEnter(e: MouseEvent<HTMLElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--x", `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty("--y", `${e.clientY - r.top}px`);
  }
  const d = size && size.w > 0 ? pillPath(size.w, size.h) : null;
  const ring = d && !outline && (
    <svg className="ec-btn-orbit" aria-hidden="true" focusable="false">
      <path className="t" d={d} />
      {[false, true].map((twin) => (
        <g key={String(twin)} className={twin ? "twin" : undefined}>
          <path className="c1" d={d} pathLength={100} />
          <path className="c2" d={d} pathLength={100} />
          <path className="c3" d={d} pathLength={100} />
        </g>
      ))}
    </svg>
  );
  const cls = `ec-btn ${gold ? "ec-btn-gold" : ""} ${outline ? "ec-btn-outline" : ""} ${d ? "has-orbit" : ""} ${className}`;
  if (href)
    return (
      <a ref={ref as React.RefObject<HTMLAnchorElement>} href={href} target={target} className={cls} onMouseEnter={onEnter}>
        {ring}
        {children}
      </a>
    );
  return (
    <button ref={ref as React.RefObject<HTMLButtonElement>} type="button" {...rest} className={cls} onMouseEnter={onEnter}>
      {ring}
      {children}
    </button>
  );
}

/** Plain white page behind the report, as on the reference page (the hero panel carries the glows). */
export function ResultBackdrop() {
  return <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 bg-white print:hidden" />;
}

/** Hero grid: faint lines, with a gold copy lit in a circle round the mouse. Decorative. */
export function HeroGrid() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    const host = el?.parentElement;
    if (!el || !host) return;
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      el.style.setProperty("--gx", `${e.clientX - r.left}px`);
      el.style.setProperty("--gy", `${e.clientY - r.top}px`);
      el.style.setProperty("--on", "1");
    };
    const leave = () => el.style.setProperty("--on", "0");
    host.addEventListener("pointermove", move);
    host.addEventListener("pointerleave", leave);
    return () => {
      host.removeEventListener("pointermove", move);
      host.removeEventListener("pointerleave", leave);
    };
  }, []);
  return <div ref={ref} aria-hidden="true" className="ec-hero-grid pointer-events-none absolute inset-0 print:hidden" />;
}

/** Outline pill label with a pulsing gold dot ("Your result · site.com"). */
export function LivePill({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <span className={`ec-label ${className}`}>
      <span aria-hidden="true" className="ec-ping" />
      {children}
    </span>
  );
}

/** Counts up from 0 to `to` once (about 1.2s). Shows the final number straight away when
    the visitor asks for reduced motion, and to screen readers (callers keep the real number in text). */
export function useCountUp(to: number, ms = 1200) {
  const [n, setN] = useState(to);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const start = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / ms);
      setN(Math.round(to * (1 - Math.pow(1 - p, 3)))); // ease-out
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to, ms]);
  return n;
}

/** Scroll reveal for the sections inside `ref` that have the `ec-reveal` class: marks each one
 *  (data-in) the first time it comes into view, which starts its fade-up (globals.css). */
export function useReveal<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const els = [...root.querySelectorAll<HTMLElement>(".ec-reveal")];
    if (!("IntersectionObserver" in window)) {
      els.forEach((e) => e.setAttribute("data-in", ""));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          e.target.setAttribute("data-in", "");
          io.unobserve(e.target);
        }
      },
      { rootMargin: "0px 0px -12% 0px" },
    );
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, []);
  return ref;
}
