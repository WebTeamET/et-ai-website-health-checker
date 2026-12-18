// Extra accessibility checks that axe-core doesn't do, split into
//   errors   – WCAG 2.2 A/AA failures we can confirm by measuring the page;
//   warnings – best-practice problems that hurt real users but aren't WCAG failures alone;
//   review   – things we can detect but a person must judge.
// All checks only read and measure the page; the viewport and styles are restored after.
import type { Page } from "playwright";
import type { IssueNode, Viewport } from "../src/lib/types";
import { finding, type RawIssue } from "./findings";

const REFLOW_WIDTH = 320; // WCAG 1.4.10: content must fit 320 CSS px without horizontal scrolling
const MAX_NODES = 10;

type Found = { target: string; html: string; detail: string }[];

const toNodes = (found: Found): IssueNode[] =>
  found.slice(0, MAX_NODES).map((f) => ({ target: f.target, html: f.html, failureSummary: f.detail }));

/** Shared in-page helpers, injected as a string so every evaluate can use them. */
const HELPERS = `
  window.__a11y = {
    sel(el) {
      if (el.id) return "#" + CSS.escape(el.id);
      const parts = [];
      let n = el;
      while (n && n !== document.body && parts.length < 4) {
        const p = n.parentElement;
        const same = p ? Array.from(p.children).filter((c) => c.tagName === n.tagName) : [];
        parts.unshift(n.tagName.toLowerCase() + (same.length > 1 ? ":nth-of-type(" + (same.indexOf(n) + 1) + ")" : ""));
        n = p;
      }
      return parts.join(" > ");
    },
    html(el) {
      const h = el.outerHTML.replace(/\\s+/g, " ");
      const open = h.slice(0, h.indexOf(">") + 1);
      return (open.length > 220 ? open.slice(0, 220) + "…" : open);
    },
    visible(el) {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" && !el.closest("[aria-hidden=true]");
    },
  };
`;

export async function extraAccessibilityChecks(page: Page, pageUrl: string, viewport: Viewport): Promise<RawIssue[]> {
  await page.evaluate(HELPERS);
  const issues: RawIssue[] = [];
  const base = { domain: "accessibility" as const, pageUrl };

  // ---------------- Warnings & media (read-only) ----------------
  const content = await page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const h = (window as any).__a11y;
    const pick = (el: Element, detail: string) => ({ target: h.sel(el), html: h.html(el), detail });

    // Alt text that is a file name or a generic word tells a screen-reader user nothing.
    const BAD_ALT = /^(image|img|photo|picture|pic|graphic|banner|icon|untitled|placeholder|spacer|logo\d*|dsc[_-]?\d+|img[_-]?\d+)$|\.(jpe?g|png|gif|webp|svg|avif)$/i;
    const badAlt = Array.from(document.querySelectorAll("img[alt]"))
      .filter((img) => BAD_ALT.test((img.getAttribute("alt") ?? "").trim()))
      .map((img) => pick(img, `alt="${img.getAttribute("alt")}" doesn't describe the image`));

    // Links that open a new tab without saying so.
    const HINT = /new (tab|window)|opens|external/i;
    const newTab = Array.from(document.querySelectorAll("a[target=_blank]"))
      .filter((a) => h.visible(a))
      .filter((a) => !HINT.test(`${a.textContent} ${a.getAttribute("aria-label") ?? ""} ${a.getAttribute("title") ?? ""}`))
      .map((a) => pick(a, `"${(a.textContent ?? "").trim().slice(0, 60) || a.getAttribute("href")}" opens a new tab without warning`));

    // Very small text (under 12px).
    const small: { target: string; html: string; detail: string }[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const seen = new Set<Element>();
    while (walker.nextNode() && small.length < 30) {
      const t = walker.currentNode.textContent?.trim() ?? "";
      const el = walker.currentNode.parentElement;
      if (t.length < 4 || !el || seen.has(el) || !h.visible(el)) continue;
      seen.add(el);
      const size = parseFloat(getComputedStyle(el).fontSize);
      if (size < 12) small.push(pick(el, `${size}px text: "${t.slice(0, 50)}"`));
    }

    // Long justified paragraphs create uneven gaps that are hard to read (dyslexia).
    const justified = Array.from(document.querySelectorAll("p, li, div"))
      .filter((el) => getComputedStyle(el).textAlign === "justify" && (el.textContent ?? "").trim().length > 200 && h.visible(el))
      .slice(0, 10)
      .map((el) => pick(el, "text-align: justify on a long block of text"));

    // Skip link: on pages with a big menu, the first Tab stop should jump to the content.
    const navLinks = document.querySelectorAll("nav a, header a").length;
    const first = document.querySelector("a[href], button, input, select, textarea, [tabindex]:not([tabindex='-1'])");
    const hasSkip = !!first && /^#/.test(first.getAttribute("href") ?? "") && /skip|main|content/i.test(first.textContent ?? "");
    const skip = navLinks > 8 && !hasSkip && first ? [pick(first, `First Tab stop is "${(first.textContent ?? "").trim().slice(0, 40)}", not a skip link (${navLinks} menu links)`)] : [];

    // Media that starts by itself.
    const media = Array.from(document.querySelectorAll("video[autoplay], audio[autoplay]"));
    const audioAutoplay = media
      .filter((m) => !(m as HTMLMediaElement).muted && !m.hasAttribute("muted"))
      .map((m) => pick(m, `<${m.tagName.toLowerCase()}> plays sound automatically`));
    const motion = media
      .filter((m) => m.tagName === "VIDEO" && (m as HTMLMediaElement).loop && !m.hasAttribute("controls") && h.visible(m))
      .map((m) => pick(m, "Looping autoplay video with no built-in pause control"));

    return { badAlt, newTab, small, justified, skip, audioAutoplay, motion };
  });

  if (content.audioAutoplay.length)
    issues.push(
      finding({
        ...base,
        ruleId: "audio-autoplay",
        category: "media",
        impact: "serious",
        wcag: ["1.4.2"],
        title: "Audio plays automatically",
        description: "Sound that starts on its own talks over screen readers and startles visitors. WCAG requires a way to stop it, or no autoplay.",
        nodes: toNodes(content.audioAutoplay),
      }),
    );
  if (content.motion.length)
    issues.push(
      finding({
        ...base,
        source: "needs-review",
        ruleId: "motion-autoplay",
        category: "media",
        impact: "moderate",
        wcag: ["2.2.2"],
        title: "Looping video may have no pause button",
        description: "Moving content that lasts over 5 seconds needs a way to pause it. Check whether there's a visible pause control nearby.",
        nodes: toNodes(content.motion),
      }),
    );
  const warn = (ruleId: string, category: "images" | "links-buttons" | "reflow" | "keyboard", title: string, description: string, found: Found, wcag: string[] = []) => {
    if (found.length) issues.push(finding({ ...base, source: "warning", ruleId, category, impact: "minor", wcag, title, description, nodes: toNodes(found) }));
  };
  warn("suspicious-alt", "images", "Alt text looks like a file name or placeholder", "Screen readers will read this text aloud. It should describe what the image shows or does.", content.badAlt, ["1.1.1"]);
  warn("new-window-link", "links-buttons", "Links open a new tab without warning", "Unexpected new tabs disorient screen-reader and keyboard users, and break the Back button.", content.newTab);
  warn("small-text", "reflow", "Very small text (under 12px)", "Small text is hard to read for many visitors, especially on mobile and for older users.", content.small);
  warn("justified-text", "reflow", "Justified text on long paragraphs", "Uneven word spacing makes text harder to read, particularly for people with dyslexia.", content.justified);
  warn("skip-link-missing", "keyboard", "No “Skip to content” link", "Keyboard users have to Tab through every menu link on every page before reaching the content.", content.skip);

  // ---------------- Errors that need the page changed temporarily ----------------
  const original = page.viewportSize();

  // 1. Reflow (WCAG 1.4.10): at 320px wide, the page must not scroll sideways.
  try {
    await page.setViewportSize({ width: REFLOW_WIDTH, height: 720 });
    await page.waitForTimeout(350);
    const reflow = await page.evaluate((vw) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const h = (window as any).__a11y;
      // Can the visitor actually scroll sideways? (Off-screen menus hidden with overflow don't count.)
      window.scrollTo(5000, 0);
      const scrollable = window.scrollX > 4;
      window.scrollTo(0, 0);
      if (!scrollable) return [];
      // WCAG exception: content that needs two dimensions (tables, code, maps, media).
      const EXEMPT = "table, pre, code, canvas, video, iframe, svg, [role=table], [role=grid], [role=img]";
      const scrollsInside = (el: Element) => {
        for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
          const o = getComputedStyle(p).overflowX;
          if (o === "auto" || o === "scroll" || o === "hidden" || o === "clip") return true;
        }
        return false;
      };
      const out: { target: string; html: string; detail: string }[] = [];
      for (const el of Array.from(document.body.querySelectorAll("*"))) {
        const r = el.getBoundingClientRect();
        if (r.right <= vw + 2 || r.width === 0 || !h.visible(el) || el.closest(EXEMPT) || scrollsInside(el)) continue;
        // Report the outermost element that overflows, not all of its children.
        const parentRight = el.parentElement?.getBoundingClientRect().right ?? 0;
        if (parentRight > vw + 2 && el.parentElement !== document.body) continue;
        out.push({ target: h.sel(el), html: h.html(el), detail: `${Math.round(r.width)}px wide, ends at ${Math.round(r.right)}px on a ${vw}px screen` });
        if (out.length >= 10) break;
      }
      return out.length ? out : [{ target: "body", html: "<body>", detail: `Page scrolls sideways at ${vw}px wide` }];
    }, REFLOW_WIDTH);
    if (reflow.length)
      issues.push(
        finding({
          ...base,
          ruleId: "reflow-320",
          category: "reflow",
          impact: "serious",
          wcag: ["1.4.10"],
          title: "Content doesn't fit when zoomed in (sideways scrolling at 320px)",
          description: "At 400% zoom (or a 320px-wide screen) visitors must scroll left and right to read. WCAG requires content to reflow into one column.",
          nodes: toNodes(reflow),
        }),
      );
  } finally {
    if (original) await page.setViewportSize(original);
  }

  // 2. Text spacing (WCAG 1.4.12): with wider letter/line spacing, no text may be cut off.
  await page.waitForTimeout(150);
  const spacing = await page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const h = (window as any).__a11y;
    const candidates = Array.from(document.body.querySelectorAll("*")).filter((el) => {
      const s = getComputedStyle(el);
      const clips = /hidden|clip/.test(s.overflowX + s.overflowY);
      const ownText = Array.from(el.childNodes).some((n) => n.nodeType === 3 && (n.textContent ?? "").trim().length > 2);
      return clips && ownText && h.visible(el);
    });
    const clipped = (el: Element) => el.scrollHeight > el.clientHeight + 2 || el.scrollWidth > el.clientWidth + 2;
    // Carousels and sliders overflow on purpose: skip anything already clipped.
    const before = new Map(candidates.map((el) => [el, clipped(el)]));
    const style = document.createElement("style");
    style.id = "__a11y-spacing";
    style.textContent =
      "* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }";
    document.head.appendChild(style);
    const out = candidates
      .filter((el) => !before.get(el) && clipped(el))
      .slice(0, 10)
      .map((el) => ({ target: h.sel(el), html: h.html(el), detail: `Text is cut off: "${(el.textContent ?? "").trim().slice(0, 50)}"` }));
    style.remove();
    return out;
  });
  if (spacing.length)
    issues.push(
      finding({
        ...base,
        ruleId: "text-spacing",
        category: "reflow",
        impact: "moderate",
        wcag: ["1.4.12"],
        title: "Text gets cut off when spacing is increased",
        description: "People with dyslexia or low vision often widen letter and line spacing. When they do, this text is clipped by a fixed-size box.",
        nodes: toNodes(spacing),
      }),
    );

  return issues.map((i) => ({ ...i, viewports: [viewport] }));
}
