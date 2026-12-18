// The short questions asked before the full report opens in the home page version. Change the wording or the
// choices here: the form, the server check, the emails and the Leads page all use this list.
// Keep the ids: saved leads refer to them.
import type { Lead, LeadAnswers } from "./types";

export interface Question {
  id: keyof LeadAnswers;
  title: string;
  /** Short name for the Leads page and emails. */
  label: string;
  options: [id: string, label: string][];
}

export const QUESTIONS: Question[] = [
  {
    id: "role",
    title: "What is your role?",
    label: "Role",
    options: [
      ["owner", "Business owner"],
      ["marketing", "Marketing"],
      ["developer", "Developer"],
      ["agency", "Agency"],
      ["other", "Other"],
    ],
  },
  {
    id: "when",
    title: "When do you want to fix it?",
    label: "When",
    options: [
      ["now", "As soon as possible"],
      ["soon", "In 1–3 months"],
      ["checking", "Just checking for now"],
    ],
  },
  {
    id: "budget",
    title: "What is your budget?",
    label: "Budget",
    options: [
      ["under-500", "Under $500"],
      ["500-2000", "$500 – $2,000"],
      ["2000-5000", "$2,000 – $5,000"],
      ["over-5000", "More than $5,000"],
      ["unsure", "Not sure yet"],
    ],
  },
];

/** No longer asked, but older leads answered it. */
const OLD_QUESTIONS: Question[] = [
  {
    id: "need",
    title: "What do you need most?",
    label: "Needs",
    options: [
      ["sales", "More sales or enquiries"],
      ["google", "Better Google ranking"],
      ["speed", "A faster website"],
      ["accessibility", "Accessibility"],
      ["new-site", "A new website"],
    ],
  },
];
/** For showing saved answers: what was asked, whenever that was. */
export const answeredQuestions = (answers: LeadAnswers) => [...QUESTIONS, ...OLD_QUESTIONS].filter((q) => answers[q.id]);

export function answerLabel(id: keyof LeadAnswers, value: string | undefined): string {
  return [...QUESTIONS, ...OLD_QUESTIONS].find((q) => q.id === id)?.options.find(([v]) => v === value)?.[1] ?? "—";
}

/** Returns clean answers, or null if any is missing or not one of the choices. */
export function readAnswers(input: unknown): LeadAnswers | null {
  const raw = (input ?? {}) as Record<string, unknown>;
  const out: Partial<LeadAnswers> = {};
  for (const q of QUESTIONS) {
    const choice = q.options.find(([v]) => v === raw[q.id]);
    if (!choice) return null;
    out[q.id] = choice[0];
  }
  return out as LeadAnswers;
}

/** What the team should do next. Never suggests contacting someone who didn't agree to it. */
export function nextStep(lead: Lead): string {
  const status = lead.status ?? "new";
  if (status === "client") return "Already a client.";
  if (status === "closed") return "Nothing to do.";
  if (!lead.contactOk) return "Don't contact them. They didn't agree to it.";
  if (status === "contacted") return lead.followUpOn ? "Follow up on the date you set." : "Waiting for an answer. Set a follow-up date.";
  if (lead.kind === "repair") return `${lead.phone ? "Call" : "Email"} them the same day. They asked for a repair plan.`;
  // They may be showing it to another developer, so be first.
  if (lead.pdfAt) return "They saved the PDF, maybe to show another developer. Contact them today.";
  const heat = leadHeat(lead);
  if (heat === "hot") return "Contact them within 1 day.";
  if (heat === "warm") return "Send their top 3 problems and offer a short call.";
  return "No rush. Check in with them in a month.";
}

export type Heat = "hot" | "warm" | "cold";

/** How likely this person is to become a client: from their answers, or from what they did. */
export function leadHeat(lead: Lead): Heat {
  if (lead.kind === "repair") return "hot"; // they asked for a repair plan
  if (!lead.answers) {
    // Interest only. Whether we may contact them is a separate question: see nextStep.
    if ((lead.scanIds?.length ?? 0) >= 3) return "hot"; // they keep coming back
    return lead.pdfAt || lead.contactOk || Object.keys(lead.views ?? {}).length > 0 ? "warm" : "cold";
  }
  const { when, budget } = lead.answers;
  if (when === "checking") return "cold";
  return when === "now" && budget !== "unsure" ? "hot" : "warm";
}
