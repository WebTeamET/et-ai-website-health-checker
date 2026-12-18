// Report sections for the main report, following Encircle's checklist:
// Performance · Broken links & crawl health · Accessibility · SEO & technical ·
// Security · Mobile & UX · Platform. Presentation only: scoring still uses the
// five audit areas in rules.ts, so scores and history don't change.
import type { Domain, IssueCategory } from "./types";
import { CATEGORY_LABELS } from "./rules";

export type SectionId = "performance" | "links" | "accessibility" | "seo" | "security" | "mobile" | "platform";

export interface ReportSection {
  id: SectionId;
  label: string;
  intro: string;
  /** Show this audit area's score (only where the section matches one area). */
  score?: Domain;
  /** Sub-categories we check, in order. Shown with ✓ when nothing was found. */
  subs: string[];
  /** Things in Encircle's checklist that this scan doesn't cover yet, said honestly. */
  notYet?: string;
}

export const SECTIONS: ReportSection[] = [
  {
    id: "performance",
    label: "Performance",
    intro: "How fast the pages load and become usable, on desktop and mobile.",
    subs: ["performance"],
    notYet: "Image formats and sizes, render-blocking files, fonts, caching and compression.",
  },
  {
    id: "links",
    label: "Broken links & crawl health",
    intro: "Links and files that fail to load, on the pages we checked.",
    subs: ["broken-links", "broken-resources"],
    notYet: "Redirect chains, broken #anchor links, soft 404s and orphan pages.",
  },
  {
    id: "accessibility",
    label: "Accessibility",
    intro: "Can everyone use the site, including keyboard and screen reader users (WCAG 2.2 AA).",
    score: "accessibility",
    subs: ["images", "contrast", "headings", "forms", "keyboard", "focus", "links-buttons", "aria", "semantics", "language", "reflow", "media"],
  },
  {
    id: "seo",
    label: "SEO & technical",
    intro: "Whether search engines can find, read and show your pages well.",
    score: "seo",
    subs: ["page-titles", "meta-descriptions", "indexing", "seo-links", "seo-images", "social-sharing"],
    notYet: "Structured data, hreflang, duplicate content, favicon and web manifest.",
  },
  {
    id: "security",
    label: "Security",
    intro: "What any browser can see about how safe the site is. Passive checks only: nothing is attacked.",
    score: "security",
    subs: ["https", "headers", "cookies", "libraries", "forms-security", "info-leak"],
  },
  {
    id: "mobile",
    label: "Mobile & UX",
    intro: "Reading and tapping on a phone, script errors, and where visitors may get stuck.",
    subs: ["text-size", "tap-targets", "js-errors", "cta", "next-step", "forms-journey", "contact", "navigation"],
  },
  {
    id: "platform",
    label: "Platform",
    intro: "The platform the site is built on, its version, and problems that come from it.",
    subs: ["platform"],
    notYet: "Plugin and theme checks, open xmlrpc.php, user listing and app script weight.",
  },
];

/** Sub-categories that aren't IssueCategories, or that read better under another name here. */
const SUB_LABELS: Record<string, string> = {
  "text-size": "Text size",
  "tap-targets": "Tap targets",
  "js-errors": "Console & script errors",
  platform: "Platform version",
};

/** Rules that belong somewhere other than their category's usual section. */
const RULE_SUB: Record<string, { section: SectionId; sub: string }> = {
  "small-text": { section: "mobile", sub: "text-size" },
  "target-size": { section: "mobile", sub: "tap-targets" },
  "cms-version-exposed": { section: "platform", sub: "platform" },
};

const CATEGORY_SECTION: Partial<Record<IssueCategory, SectionId>> = {
  performance: "performance",
  "broken-links": "links",
  "broken-resources": "links",
  "js-errors": "mobile",
  cta: "mobile",
  "next-step": "mobile",
  "forms-journey": "mobile",
  contact: "mobile",
  navigation: "mobile",
};

/** Which section and sub-category a finding is shown under. */
export function placeOf(issue: { ruleId: string; category: IssueCategory; domain?: Domain }): { section: SectionId; sub: string } {
  const byRule = RULE_SUB[issue.ruleId];
  if (byRule) return byRule;
  const section = CATEGORY_SECTION[issue.category] ?? ((issue.domain ?? "accessibility") as SectionId);
  return { section, sub: issue.category };
}

export const subLabel = (sub: string) => SUB_LABELS[sub] ?? CATEGORY_LABELS[sub as IssueCategory] ?? sub;

/** Platforms we name in the report, detected from the site (never asked). */
export const PLATFORMS = ["WordPress", "WooCommerce", "Shopify", "Next.js", "Wix", "Squarespace", "Webflow", "Drupal", "Joomla", "Magento"];
