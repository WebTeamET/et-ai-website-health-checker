// Maps axe-core rule ids and tags onto the categories, WCAG criteria and
// release groups shown in the UI.
import type { Domain, Impact, IssueCategory, ReleaseGroup } from "./types";

const CATEGORY_BY_RULE: Record<string, IssueCategory> = {
  // Images
  "image-alt": "images",
  "input-image-alt": "images",
  "role-img-alt": "images",
  "svg-img-alt": "images",
  "area-alt": "images",
  "object-alt": "images",
  "image-redundant-alt": "images",
  // Contrast
  "color-contrast": "contrast",
  "color-contrast-enhanced": "contrast",
  "link-in-text-block": "contrast",
  // Headings
  "heading-order": "headings",
  "page-has-heading-one": "headings",
  "empty-heading": "headings",
  "p-as-heading": "headings",
  // Forms
  label: "forms",
  "label-title-only": "forms",
  "select-name": "forms",
  "form-field-multiple-labels": "forms",
  "autocomplete-valid": "forms",
  "input-button-name": "forms",
  // Keyboard
  "scrollable-region-focusable": "keyboard",
  tabindex: "keyboard",
  accesskeys: "keyboard",
  "frame-focusable-content": "keyboard",
  "nested-interactive": "keyboard",
  "keyboard-trap": "keyboard",
  // Language
  "html-has-lang": "language",
  "html-lang-valid": "language",
  "html-xml-lang-mismatch": "language",
  "valid-lang": "language",
  // Links and buttons
  "link-name": "links-buttons",
  "button-name": "links-buttons",
  "identical-links-same-purpose": "links-buttons",
  "target-size": "links-buttons",
  // Focus (Encircle heuristic)
  "focus-visible": "focus",
  // Zoom / reflow / spacing
  "meta-viewport": "reflow",
  "meta-viewport-large": "reflow",
  "reflow-320": "reflow",
  "text-spacing": "reflow",
  "small-text": "reflow",
  // Media
  "no-autoplay-audio": "media",
  "video-caption": "media",
  "audio-autoplay": "media",
  "motion-autoplay": "media",
};

export function categoryFor(ruleId: string): IssueCategory {
  if (CATEGORY_BY_RULE[ruleId]) return CATEGORY_BY_RULE[ruleId];
  if (ruleId.startsWith("aria-")) return "aria";
  return "semantics";
}

export const CATEGORY_LABELS: Record<IssueCategory, string> = {
  images: "Image alt text",
  contrast: "Colour contrast",
  headings: "Heading structure",
  forms: "Form labels",
  keyboard: "Keyboard access",
  aria: "ARIA attributes",
  semantics: "HTML semantics",
  language: "Page language",
  "links-buttons": "Link & button labels",
  focus: "Focus visibility",
  reflow: "Zoom, reflow & spacing",
  media: "Audio & video",
  https: "HTTPS & certificates",
  headers: "Security headers",
  cookies: "Cookie security",
  libraries: "Outdated libraries",
  "forms-security": "Form security",
  "info-leak": "Information exposure",
  "js-errors": "JavaScript errors",
  "broken-resources": "Broken files",
  "broken-links": "Broken links",
  performance: "Load speed",
  "page-titles": "Page titles",
  "meta-descriptions": "Meta descriptions",
  indexing: "Indexing & canonical",
  "seo-links": "Links",
  "seo-images": "Image alt text",
  "social-sharing": "Social sharing preview",
  cta: "Calls to action",
  "next-step": "Next step",
  "forms-journey": "Form length",
  contact: "Contact details",
  navigation: "Navigation",
};

export const DOMAIN_CATEGORIES: Record<Domain, IssueCategory[]> = {
  accessibility: ["images", "contrast", "headings", "forms", "keyboard", "aria", "semantics", "language", "links-buttons", "focus", "reflow", "media"],
  security: ["https", "headers", "cookies", "libraries", "forms-security", "info-leak"],
  errors: ["js-errors", "broken-resources", "broken-links", "performance"],
  seo: ["page-titles", "meta-descriptions", "indexing", "seo-links", "seo-images", "social-sharing"],
  journey: ["cta", "next-step", "forms-journey", "contact", "navigation"],
};

export const DOMAIN_LABELS: Record<Domain, string> = {
  accessibility: "Accessibility",
  security: "Security",
  errors: "Critical errors",
  seo: "Search (SEO)",
  journey: "Business journey",
};

/**
 * axe tags WCAG criteria as e.g. "wcag111" (1.1.1) or "wcag1410" (1.4.10).
 * The first digit is the principle, the second the guideline, the rest the criterion.
 */
export function wcagFromTags(tags: string[]): string[] {
  const out = new Set<string>();
  for (const tag of tags) {
    const m = /^wcag(\d)(\d)(\d{1,2})$/.exec(tag);
    if (m) out.add(`${m[1]}.${m[2]}.${m[3]}`);
  }
  return [...out];
}

/**
 * WCAG rules Encircle reports as warnings (not scored) by product decision.
 * Colour contrast fails WCAG 1.4.3 (AA), but automated results often depend on
 * backgrounds, images and brand colours that need a designer's judgement.
 * Remove a rule from this set to treat it as an error again.
 */
export const WARNING_RULES = new Set(["color-contrast", "color-contrast-enhanced", "link-in-text-block"]);

export function isBestPractice(tags: string[]): boolean {
  return tags.includes("best-practice") && wcagFromTags(tags).length === 0;
}

/**
 * Release grouping. Critical WCAG failures block release; serious ones should be
 * fixed soon; the rest can wait. Best-practice rules never block release.
 */
export function releaseGroupFor(impact: Impact, bestPractice: boolean): ReleaseGroup {
  if (bestPractice) return impact === "critical" || impact === "serious" ? "fix-soon" : "can-wait";
  if (impact === "critical") return "blocker";
  if (impact === "serious") return "fix-soon";
  return "can-wait";
}

export const RELEASE_LABELS: Record<ReleaseGroup, string> = {
  blocker: "Launch blocker",
  "fix-soon": "Fix soon",
  "can-wait": "Can wait",
};

/** Checks automated tools cannot make. Shown on every report. */
export const MANUAL_CHECKLIST: { title: string; wcag: string; detail: string }[] = [
  {
    title: "Alt text is meaningful",
    wcag: "1.1.1",
    detail: "Tools can see that alt text exists, not that it describes the image correctly.",
  },
  {
    title: "Keyboard-only journey works",
    wcag: "2.1.1",
    detail: "Complete your key journeys (menu, forms, checkout) using only Tab, Shift+Tab, Enter and Space.",
  },
  {
    title: "Focus order is logical",
    wcag: "2.4.3",
    detail: "Focus should move in the same order as the visual layout and never land on hidden items.",
  },
  {
    title: "Focus is not hidden",
    wcag: "2.4.11",
    detail: "Sticky headers, cookie banners and chat widgets must not cover the focused element.",
  },
  {
    title: "Content reflows at 320px and 200% zoom",
    wcag: "1.4.10 / 1.4.4",
    detail: "No horizontal scrolling or cut-off text when zoomed in.",
  },
  {
    title: "Video and audio have captions or transcripts",
    wcag: "1.2.2 / 1.2.3",
    detail: "Automated tools cannot judge caption accuracy.",
  },
  {
    title: "Form errors are clear",
    wcag: "3.3.1 / 3.3.3",
    detail: "Submit forms with mistakes and check that errors are described in text and announced.",
  },
  {
    title: "Screen reader pass",
    wcag: "4.1.2",
    detail: "Listen to the main pages with VoiceOver or NVDA to confirm names, roles and states make sense.",
  },
];
