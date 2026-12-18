// What people look at in their report, so the team sees what they care about without asking.
// Only these sections are recorded. Mention it in the privacy policy.
import type { Lead } from "./types";

const SECTIONS: Record<string, string> = {
  journey: "Business journey",
  seo: "Search (SEO)",
  speed: "Speed",
  accessibility: "Accessibility",
  security: "Security",
  errors: "Critical errors",
  compare: "Competitors",
};

export const isTrackedSection = (id: unknown): id is string => typeof id === "string" && Object.hasOwn(SECTIONS, id);

/** Sections they opened, most visited first. */
export const interestedIn = (lead: Lead): string[] =>
  Object.entries(lead.views ?? {})
    .filter(([id]) => isTrackedSection(id))
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => SECTIONS[id]);
