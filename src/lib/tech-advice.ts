// Plain-language notes for the technology list on the result screen: what each product does
// for the site, why keeping it updated matters, and a rough time to upgrade.
// Kept factual and general (no claims about a specific site being hacked or at risk of a named attack).
import type { TechInfo } from "./types";
import type { Effort } from "./roadmap";

export type TechRole = "Platform" | "Plugin" | "Framework" | "Library" | "Language" | "Web server" | "Hosting";

const ROLE: Record<string, TechRole> = {
  WordPress: "Platform", Drupal: "Platform", Joomla: "Platform", Magento: "Platform", Shopify: "Platform", Wix: "Platform",
  Squarespace: "Platform", Webflow: "Platform", "HubSpot CMS": "Platform",
  WooCommerce: "Plugin", Elementor: "Plugin",
  "Next.js": "Framework", Nuxt: "Framework", Gatsby: "Framework", React: "Framework", Vue: "Framework", Angular: "Framework", Laravel: "Framework",
  jQuery: "Library", Bootstrap: "Library", "Tailwind CSS": "Library",
  PHP: "Language",
  nginx: "Web server", Apache: "Web server", LiteSpeed: "Web server",
};

/** What the product is for, and why updates matter for it. Shown under the name. */
const WHY: Record<string, string> = {
  WordPress: "Runs the whole site. Most WordPress break-ins use holes that newer versions have already fixed.",
  WooCommerce: "Runs the shop and checkout. Updates fix payment and security bugs and keep it working with WordPress.",
  Elementor: "The page builder. Older versions have had publicly known security holes, fixed in later releases.",
  Drupal: "Runs the whole site. Drupal publishes security fixes only for supported versions.",
  Joomla: "Runs the whole site. Older Joomla versions have known security holes that updates close.",
  Magento: "Runs the shop. Unpatched Magento stores are a common target for card-skimming code.",
  "Next.js": "The framework the site is built on. Updates bring security fixes and faster pages.",
  Nuxt: "The framework the site is built on. Updates bring security fixes and faster pages.",
  Gatsby: "Builds the site's pages. Updates keep its plugins and security fixes current.",
  React: "Powers the interactive parts of the pages. Updates bring speed and security fixes.",
  Vue: "Powers the interactive parts of the pages. Vue 2 no longer gets fixes; Vue 3 does.",
  Angular: "The framework the site is built on. Each version is supported for a limited time only.",
  Laravel: "The framework behind the site. Only recent versions get security fixes.",
  jQuery: "A helper library for menus, sliders and forms. Old versions have known cross-site scripting weaknesses.",
  Bootstrap: "The site's layout and components. Older versions have known cross-site scripting fixes in later releases.",
  "Tailwind CSS": "The site's styling. Updating is optional; it doesn't run on visitors' devices.",
  PHP: "The language the server runs. Unsupported versions get no security fixes, and newer ones are faster.",
  nginx: "The web server. Updates fix security holes that attackers scan for automatically.",
  Apache: "The web server. Updates fix security holes that attackers scan for automatically.",
  LiteSpeed: "The web server. Your host usually keeps it updated.",
};

/** What the status means for the owner, in one short sentence. */
export const STATUS_NOTE: Record<TechInfo["status"], string> = {
  unsupported: "No longer supported: it gets no security fixes at all. Plan an upgrade.",
  update: "A newer release in the same line fixes bugs and security holes. Usually a quick update.",
  current: "Up to date. Nothing to do.",
  hidden: "The site hides its version, which is good practice. We can't tell if it's current.",
  unknown: "We couldn't check this version against the public release list.",
  managed: "Kept up to date for you by the provider.",
};

export function roleOf(name: string): TechRole {
  return ROLE[name] ?? (/(cloud|vercel|netlify|engine|akamai|fastly|front)/i.test(name) ? "Hosting" : "Library");
}

export function whyOf(t: TechInfo): string {
  if (t.status === "managed") return "Hosted service: the provider runs and updates it.";
  return WHY[t.name] ?? "Part of how the site is built. Supported versions get security and bug fixes.";
}

/**
 * Rough time to upgrade (AI-speed, see EFFORT_INFO). Same main version (e.g. 6.4 → 6.7): a quick update.
 * A new main version or an unsupported one: needs testing first, so a bigger job. Estimates only.
 */
export function upgradeEffort(t: TechInfo): Effort | null {
  if (t.status === "unsupported") return "L";
  if (t.status !== "update" || !t.version || !t.better) return null;
  const major = (v: string) => v.split(".")[0];
  return major(t.version) === major(t.better) ? "S" : "L";
}

/** Needs attention first, then the rest. */
const ORDER: TechInfo["status"][] = ["unsupported", "update", "current", "hidden", "unknown", "managed"];
export const byUrgency = (a: TechInfo, b: TechInfo) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status);
