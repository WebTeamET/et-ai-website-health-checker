// The guided version's five questions, and what each answer changes. Every answer does
// something: which problems come first, how much is scanned, and what can stop visitors.
// Keep the ids: saved scans refer to them.
import type { GroupedIssue } from "./group";
import type { Domain, IssueCategory, ScanBrief, ScanMode, Viewport } from "./types";

export type BriefAnswers = ScanBrief & { pages: string; device: string };

export const BRIEF_QUESTIONS: { id: keyof BriefAnswers; title: string; why: string; options: [id: string, label: string][] }[] = [
  {
    id: "goal",
    title: "What do you want to improve?",
    why: "We put these problems first in your report.",
    options: [
      ["sales", "More customers or enquiries"],
      ["google", "Better Google ranking"],
      ["speed", "A faster website"],
      ["accessibility", "Easy to use for everyone"],
      ["security", "Better security"],
      ["all", "Check everything equally"],
    ],
  },
  {
    id: "site",
    title: "What kind of website is it?",
    why: "We give extra weight to what matters for this kind of website.",
    options: [
      ["shop", "Online shop"],
      ["business", "Business or service"],
      ["content", "Blog or news"],
      ["software", "Web app or software"],
      ["other", "Something else"],
    ],
  },
  {
    id: "pages",
    title: "How much should we check?",
    why: "More pages find more problems, but take longer.",
    options: [
      ["1", "Only one page"],
      ["5", "Up to 5 pages"],
      ["10", "Up to 10 pages"],
    ],
  },
  {
    id: "device",
    title: "What do your visitors use most?",
    why: "We test on the screens your visitors use.",
    options: [
      ["both", "Phone and computer"],
      ["mobile", "Mostly phone"],
      ["desktop", "Mostly computer"],
    ],
  },
  {
    id: "action",
    title: "What should visitors do on your website?",
    why: "We show what can stop them from doing it.",
    options: [
      ["buy", "Buy something"],
      ["contact", "Call or contact us"],
      ["book", "Book or ask for a quote"],
      ["signup", "Sign up or log in"],
      ["read", "Read and learn"],
    ],
  },
];

export const briefLabel = (id: keyof BriefAnswers, value: string | undefined) =>
  BRIEF_QUESTIONS.find((q) => q.id === id)?.options.find(([v]) => v === value)?.[1] ?? "";

/** Clean answers from a request, or undefined if any is missing or unknown. */
export function readBrief(input: unknown): ScanBrief | undefined {
  const raw = (input ?? {}) as Record<string, unknown>;
  const pick = (id: keyof ScanBrief) => BRIEF_QUESTIONS.find((q) => q.id === id)!.options.find(([v]) => v === raw[id])?.[0];
  const [goal, site, action] = [pick("goal"), pick("site"), pick("action")];
  return goal && site && action ? { goal, site, action } : undefined;
}

export const scanSettings = (a: BriefAnswers): { mode: ScanMode; maxPages: number; viewports: Viewport[] } => ({
  mode: a.pages === "1" ? "single" : "site",
  maxPages: Number(a.pages),
  viewports: a.device === "both" ? ["desktop", "mobile"] : [a.device as Viewport],
});

type Where = Pick<GroupedIssue, "domain" | "category">;
const domainOf = (i: Where) => i.domain ?? "accessibility";

/** `area` is the row marked "Your goal"; `view` is the section the goal card opens. */
export const GOALS: Record<string, { area: Domain; view: Domain | "speed"; matches: (i: Where) => boolean }> = {
  sales: { area: "journey", view: "journey", matches: (i) => domainOf(i) === "journey" || i.category === "broken-links" },
  google: { area: "seo", view: "seo", matches: (i) => domainOf(i) === "seo" },
  speed: { area: "errors", view: "speed", matches: (i) => i.category === "performance" },
  accessibility: { area: "accessibility", view: "accessibility", matches: (i) => domainOf(i) === "accessibility" },
  security: { area: "security", view: "security", matches: (i) => domainOf(i) === "security" },
};

const ALSO_MATTERS: Record<string, Domain[]> = {
  shop: ["security", "journey"],
  business: ["journey"],
  content: ["seo"],
  software: ["errors", "accessibility"],
};

/** Kinds of problems that can stop a visitor from doing what the owner wants. */
const ACTIONS: Record<string, { label: string; categories: IssueCategory[] }> = {
  buy: { label: "buying", categories: ["cta", "next-step", "links-buttons", "forms", "forms-security", "https", "broken-links"] },
  contact: { label: "contacting you", categories: ["cta", "next-step", "links-buttons", "forms", "broken-links"] },
  book: { label: "booking or asking for a quote", categories: ["cta", "next-step", "links-buttons", "forms", "broken-links"] },
  signup: { label: "signing up or logging in", categories: ["links-buttons", "forms", "forms-security", "keyboard", "https"] },
  read: { label: "reading your pages", categories: ["contrast", "headings", "images", "reflow", "media", "broken-links"] },
};
export const actionLabel = (brief: ScanBrief | undefined) => (brief?.action ? ACTIONS[brief.action]?.label : undefined);
export const blocksAction = (issue: Where, brief: ScanBrief | undefined) => Boolean(brief?.action && ACTIONS[brief.action]?.categories.includes(issue.category));

/** Does this problem affect what the visitor wants to improve? */
export const matchesGoal = (issue: Where, brief: ScanBrief | undefined) => Boolean(brief && GOALS[brief.goal]?.matches(issue));

/** Multiplies a problem's priority for the kind of website and what visitors should do there. */
export function briefBoost(issue: Where, brief: ScanBrief | undefined): number {
  if (!brief) return 1;
  return (ALSO_MATTERS[brief.site]?.includes(domainOf(issue)) ? 1.5 : 1) * (blocksAction(issue, brief) ? 2 : 1);
}
