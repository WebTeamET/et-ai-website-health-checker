// Shared data model for scans. Used by the Next.js app and the scanner worker.
// Kept free of Node/browser imports so both sides can import it.

export type Impact = "critical" | "serious" | "moderate" | "minor";

export type Viewport = "desktop" | "mobile";

/**
 * Where a finding came from.
 * - automated: a definite failure found by axe-core. Counts toward the score.
 * - needs-review: axe-core or our own heuristic could not decide. A person must
 *   check it. Never counts toward the score.
 * - ai: reserved for the separate AI analysis step (not in the MVP).
 * - warning: a best-practice recommendation or likely problem that isn't a
 *   WCAG A/AA failure on its own. Shown, never scored.
 * - observed: a business-journey usability concern seen on public pages.
 *   Never scored and never presented as measured lost sales.
 */
export type IssueSource = "automated" | "needs-review" | "warning" | "ai" | "observed";

/** Release readiness group, from the Encircle audit service language. */
export type ReleaseGroup = "blocker" | "fix-soon" | "can-wait";

/** Which part of the audit a finding belongs to. */
// ---- Public data (gathered automatically, no client access) ----------------
export interface RealSpeedMetric {
  /** 75th percentile of real Chrome visits (ms; CLS is unitless). */
  p75: number;
  rating: "good" | "needs-improvement" | "poor";
}

export interface TechInfo {
  name: string;
  /** Only when the site reveals it. */
  version?: string;
  /** Run by the provider (Shopify, Cloudflare…), so there is no version to update. */
  managed?: boolean;
  /** Newest release of the product. */
  newest?: string;
  /** The version to move to, when the one in use is behind or no longer supported. */
  better?: string;
  status: "current" | "update" | "unsupported" | "hidden" | "unknown" | "managed";
}

export interface PublicData {
  fetchedAt: string;
  /** Google Chrome UX Report: real visitors over the last 28 days. */
  realSpeed?: {
    status: "ok" | "no-data" | "no-key" | "quota" | "error";
    /** "page" = this exact URL; "site" = the whole origin (page had too little traffic). */
    scope?: "page" | "site";
    device?: "phone";
    metrics?: Partial<Record<"lcp" | "inp" | "cls" | "fcp" | "ttfb", RealSpeedMetric>>;
    passesCoreWebVitals?: boolean;
    period?: string;
  };
  /** Google PageSpeed Insights lab test (Lighthouse, simulated mid-range phone on a slow 4G link):
   *  the same numbers people see on pagespeed.web.dev. Values in ms; CLS is unitless. */
  lab?: {
    status: "ok" | "no-key" | "quota" | "error";
    /** Lighthouse performance score, 0–100. */
    score?: number;
    metrics?: Partial<Record<"lcp" | "fcp" | "tbt" | "cls" | "si", number>>;
    lighthouseVersion?: string;
  };
  /** Tranco top-1M rank (lower = more popular). null = not in the top million. */
  popularity?: { rank: number | null; date?: string; change30d?: number };
  domain?: { registered?: string; expires?: string };
  robots?: { found: boolean; blocksAll?: boolean };
  sitemap?: { found: boolean; url?: string; pages?: number; lastModified?: string; /** First 500 page URLs. */ urls?: string[] };
  /** Platform / tools detected on the start page (e.g. WordPress, Shopify, Cloudflare). */
  tech?: string[];
  /** The same list with versions and whether a better one exists. Missing on older scans. */
  techInfo?: TechInfo[];
}

export type ScanErrorCode = "bot-protection" | "not-found" | "dns" | "timeout" | "http" | "other";

export type Domain = "accessibility" | "security" | "errors" | "seo" | "journey";

export type IssueCategory =
  // accessibility
  | "images"
  | "contrast"
  | "headings"
  | "forms"
  | "keyboard"
  | "aria"
  | "semantics"
  | "language"
  | "links-buttons"
  | "focus"
  | "reflow"
  | "media"
  // security
  | "https"
  | "headers"
  | "cookies"
  | "libraries"
  | "forms-security"
  | "info-leak"
  // errors
  | "js-errors"
  | "broken-resources"
  | "broken-links"
  | "performance"
  // search (SEO)
  | "page-titles"
  | "meta-descriptions"
  | "indexing"
  | "seo-links"
  | "seo-images"
  | "social-sharing"
  // business journey
  | "cta"
  | "next-step"
  | "forms-journey"
  | "contact"
  | "navigation";

export interface IssueNode {
  /** CSS selector path to the element. */
  target: string;
  /** Outer HTML snippet, trimmed. */
  html: string;
  /** Engine explanation of what failed on this element. */
  failureSummary?: string;
  /** Key of a small picture of the element (stored apart from the scan, see scanner/shots.ts). */
  shot?: string;
}

export interface Issue {
  /** Stable within a scan: `${pageIndex}:${ruleId}:${source}` */
  id: string;
  ruleId: string;
  domain: Domain;
  engine: "axe-core" | "encircle";
  title: string;
  description: string;
  helpUrl?: string;
  impact: Impact;
  source: IssueSource;
  category: IssueCategory;
  releaseGroup: ReleaseGroup;
  /** WCAG success criteria such as "1.1.1". Empty for best-practice rules. */
  wcag: string[];
  /** True when the rule is a best practice, not a WCAG requirement. */
  bestPractice: boolean;
  viewports: Viewport[];
  pageUrl: string;
  nodes: IssueNode[];
  /** Elements that failed, when more than `nodes` keeps (nodes are capped). Missing = nodes.length. */
  total?: number;
}

/** How to fix a finding. Only for signed-in Encircle staff. */
export interface Fix {
  /** What to change, in plain language. */
  action: string;
  /** Optional before/after code example. */
  before?: string;
  after?: string;
  /** How to confirm the fix worked. */
  verify: string;
}

export interface PageResult {
  url: string;
  title: string;
  /** 0–100, based on automated issues only. */
  score: number;
  issues: Issue[];
  viewports: Viewport[];
  error?: string;
  /** Desktop load time (navigation start → load event), ms. */
  loadMs?: number;
  /** Per-domain scores for this page. */
  scores?: Record<Domain, number>;
  /** Journey facts seen on desktop (or the first viewport). */
  journey?: JourneyPage;
  /** Lab speed metrics from our one test load (ms; cls is unitless). Not real-visitor data. */
  vitals?: { lcp?: number; cls?: number; fcp?: number; ttfb?: number };
  /** Website platform and tools detected on the page. */
  tech?: string[];
  /** Analytics / marketing tags found on the page (e.g. "Google Analytics 4"). */
  tracking?: string[];
  /** Same-site links on the page, kept for the journey map (capped). */
  journeyLinks?: string[];
  /** Search basics read from the page head (title, description, canonical, robots…). */
  seo?: SeoFacts;
  /** Element counts: extra warnings, good practices, structure and ARIA (see src/lib/element-report.ts). */
  elementFacts?: import("./element-report").ElementFacts;
}

/** What search engines and social networks read from a page's <head>. */
export interface SeoFacts {
  /** Text of the first <title>, trimmed. Empty string = missing or blank. */
  title: string;
  titleCount: number;
  /** content of the first <meta name="description">. Empty string = missing or blank. */
  description: string;
  descriptionCount: number;
  canonical?: string;
  /** Combined meta robots + X-Robots-Tag, lower case (e.g. "noindex, follow"). */
  robots?: string;
  h1Count: number;
  /** Lighthouse's checks could not run, so this page gets no SEO score. */
  unscored?: boolean;
  /** Lighthouse SEO audits with nothing to test on this page; left out of the score. */
  notApplicable?: string[];
  ogTitle?: string;
  ogImage?: string;
}

// ---- Business journey -----------------------------------------------------
export type PageType =
  | "home"
  | "landing"
  | "service"
  | "product"
  | "pricing"
  | "contact"
  | "booking"
  | "checkout"
  | "about"
  | "content"
  | "other";

export interface JourneyPage {
  url: string;
  viewport: Viewport;
  type: PageType;
  title: string;
  h1: string;
  ctas: { text: string; href: string; aboveFold: boolean; inNav?: boolean }[];
  hasTel: boolean;
  hasMailto: boolean;
  contactInHeader: boolean;
  navCount: number;
  /** Links in the header / main menu. */
  navHrefs?: string[];
  vagueLinks: string[];
  forms: { fields: number; required: number; labels: string[] }[];
}

export type JourneyStage = "entry" | "explore" | "convert" | "other";

export interface JourneyMap {
  nodes: {
    url: string;
    title: string;
    type: PageType;
    stage: JourneyStage;
    concerns: number;
    hasCta: boolean;
    isConversionPoint: boolean;
  }[];
  /** CTA links between scanned pages: "Home → Contact via 'Get a quote'". */
  edges: { from: string; to: string; via: string; kind?: "cta" | "link" }[];
  /** Fewest clicks from the start page to a conversion point, among scanned pages. */
  clicksToConvert: number | null;
  conversionPoints: string[];
}

export interface ScanSummary {
  /** Accessibility score (kept as `score` for history and comparisons). */
  score: number;
  /** Score per audit area. */
  scores: Record<Domain, number>;
  /** Confirmed issue types per audit area. */
  byDomain: Record<Domain, number>;
  /** Observed business-journey concerns (not scored). */
  journeyConcerns?: number;
  /** Scan time in seconds. */
  durationSec?: number;
  pagesScanned: number;
  pagesFailed: number;
  /** Number of distinct automated issue types across the whole scan. */
  totalIssues: number;
  /** Number of failing elements across all automated issues. */
  affectedElements: number;
  needsReview: number;
  /** Distinct accessibility warning types (best practice / likely problems). */
  warnings?: number;
  byImpact: Record<Impact, number>;
  byRelease: Record<ReleaseGroup, number>;
}

export type ScanStatus = "queued" | "running" | "done" | "failed";
export type ScanMode = "single" | "site";

/** Answers from the guided version (see src/lib/brief.ts). They order and focus the report. */
export interface ScanBrief {
  goal: string;
  site: string;
  /** What visitors should do there. Missing on the first guided scans. */
  action?: string;
}

export interface Scan {
  id: string;
  url: string;
  /** Hostname, for grouping scans of the same site on the dashboard. */
  site: string;
  mode: ScanMode;
  maxPages: number;
  viewports: Viewport[];
  status: ScanStatus;
  progress: {
    stage: string;
    pagesDone: number;
    pagesTotal: number;
  };
  createdAt: string;
  startedAt?: string;
  finishedAt?: string;
  error?: string;
  /** Machine-readable failure reason, so the UI can show specific help. */
  errorCode?: ScanErrorCode;
  pages: PageResult[];
  summary?: ScanSummary;
  engineVersion?: string;
  /** What a finished scan had to leave out (time limit), in plain words. */
  notChecked?: string[];
  /** How many times a scanner has started this scan. */
  attempts?: number;
  /** Scans started together (a site + its competitors) share a groupId. */
  groupId?: string;
  /** "competitor" scans are benchmarks; they never appear as the user's own site history. */
  role?: "primary" | "competitor";
  /** How this scan was started. */
  /** "team": started by signed-in staff. */
  trigger?: "manual" | "schedule" | "team";
  /** Business journey map built from the scanned pages. */
  journey?: JourneyMap;
  /** Real public data about the site (speed from Chrome users, popularity, domain, sitemap). */
  publicData?: PublicData;
  /**
   * Hashed owner ids (see src/lib/owner.ts) allowed to manage this scan: add
   * competitors, see it under "My scans". Never sent to the browser.
   */
  owners?: string[];
  /** Missing = started from the normal form. */
  brief?: ScanBrief;
  /** Started by a visitor: the full report needs their details for this scan. Missing on older scans. */
  askDetails?: boolean;
}

/** A scan as sent to the browser. `locked` = only the free preview; pages are empty. */
export type PublicScan = Omit<Scan, "owners"> & {
  /** Only for signed-in staff: how to fix each finding, by rule. */
  fixes?: Record<string, Fix>;
  /** We don't know this visitor yet: offer the details popup after showing the result. */
  askContact?: boolean;
  /** What this browser's own visitor told us last time, to fill in forms for them. */
  knownContact?: ContactDetails;
  locked?: { /** Critical problems found. */ critical: number; /** They gave their name already: don't ask again. */ nameKnown?: boolean; /** Problem counts for the graphs. */ urgency: Partial<Record<ReleaseGroup, number>>; areas: Partial<Record<Domain, number>>; total: number; top: { title: string; why: string }[]; hours: [number, number]; /** Problem counts by report category. */ sections: Partial<Record<string, number>>; /** Unrounded time to fix. */ fixHours: [number, number]; /** Some speed figure was read. */ speedMeasured?: boolean; /** Problems that affect the visitor's goal. */ goalCount?: number; /** Launch blockers outside that goal. */ urgent?: number; /** Problems that can stop visitors from doing what the owner wants. */ actionCount?: number };
};

// ---- Site context: optional data that refines the analysis --------------

/** Data sources the user can import (CSV today; read-only API connections later). */
export type DataSource = "ga4" | "gsc" | "clarity" | "ads";

/** One page's numbers from an imported report, keyed by normalised path. */
export interface PageMetrics {
  path: string;
  /** e.g. { sessions: 1200, views: 3400 } or { clicks: 80, impressions: 9000 } */
  metrics: Record<string, number>;
}

export interface DataImport {
  source: DataSource;
  /** CSV file name, or a label such as "Google Analytics API" for connected data. */
  fileName: string;
  importedAt: string;
  rows: PageMetrics[];
  /** Metric columns we recognised, for display. */
  columns: string[];
  /** "csv" = uploaded file; "api" = pulled from a read-only Google connection. */
  via?: "csv" | "api";
  /** When an uploaded CSV's data is deleted. Set at upload; not used for "api" data. */
  expiresAt?: string;
  /** Whole-site totals for the period (API data only), e.g. { sessions: 12000 }. */
  totals?: Record<string, number>;
  /** Date range the numbers cover, e.g. "2026-11-17 to 2026-12-14". */
  period?: string;
}

export interface SiteSettings {
  site: string;
  /** Start URL and options used for scheduled re-scans. */
  url: string;
  mode: ScanMode;
  maxPages: number;
  viewports: Viewport[];
  competitors: string[];
  schedule: "off" | "weekly" | "monthly";
  lastScheduledAt?: string;
  /** People who get an email after each scheduled re-scan. */
  watchers?: Watcher[];
  /** Hashed owner ids of visitors who scanned this site: they may change the schedule. */
  owners?: string[];
  /**
   * Legacy: imports used to be stored here, visible to anyone. They now live in
   * per-owner private data (OwnerSiteData) and this field is never sent out.
   */
  imports?: Partial<Record<DataSource, DataImport>>;
}

export interface Watcher {
  email: string;
  /** Secret for the confirm and unsubscribe links. */
  token: string;
  since: string;
  /** Monthly emails start only after the person clicks the confirm link. Missing = legacy, confirmed. */
  confirmed?: boolean;
}

/**
 * One visitor's private data about one site. Stored per owner, so nobody else
 * scanning the same domain can see it.
 */
export interface OwnerSiteData {
  site: string;
  imports: Partial<Record<DataSource, DataImport>>;
  /** Proof that this visitor controls the site (meta tag), required before Google connections. */
  verification?: { token: string; verifiedAt?: string };
  google?: {
    ga4PropertyId?: string;
    gscSiteUrl?: string;
    connectedAt: string;
    lastSyncAt?: string;
    lastError?: string;
  };
}

/** Site settings as the browser sees them: shared settings plus the visitor's own private data. */
export type SiteView = Omit<SiteSettings, "watchers" | "owners" | "imports"> & {
  watcherCount: number;
  /** Hours uploaded CSV data is kept before it's deleted. */
  csvHours: number;
  /** True when this visitor scanned the site and may manage it. */
  canManage: boolean;
  imports: Partial<Record<DataSource, DataImport>>;
  verification?: { token: string; verified: boolean };
  google?: OwnerSiteData["google"];
  /** Service-account email the client adds as a Viewer; absent when the server has no Google credentials. */
  googleAccount?: string;
}

/** Someone who asked for the report by email, or for a repair plan (a lead for Encircle). */
export interface Lead {
  id: string;
  /** Missing = "report" (leads saved before repair requests existed). */
  kind?: "report" | "repair" | "access" | "scan";
  email: string;
  name?: string;
  phone?: string;
  /** Company website they typed. Not checked: show it as text, never as a link. */
  company?: string;
  message?: string;
  /** Agreed that Encircle may contact them about fixing the issues. */
  contactOk: boolean;
  watch: boolean;
  scanId: string;
  site: string;
  createdAt: string;
  /** Older leads only: they confirmed their email with a code (that step was removed). */
  verifiedAt?: string;
  answers?: LeadAnswers;
  health?: number;
  top?: string[];
  /** Set by the team on the Leads page. Missing = "new". */
  status?: LeadStatus;
  /** Day to get back to them (YYYY-MM-DD), set by the team. */
  followUpOn?: string;
  /** Last time they saved the PDF. */
  pdfAt?: string;
  /** Scans whose result the worker still has to email them: ids separated by commas. */
  reportDue?: string;
  /** Report sections they opened, and in how many visits. Shows what they care about. */
  views?: Record<string, number>;
  /** Scans this person gave their details for. */
  scanIds?: string[];
  /** Scans in the same browser by someone with another email: not theirs, but already unlocked there. */
  earlierScanIds?: string[];
}

/** What a visitor fills in to see their result. */
export interface ContactDetails {
  name: string;
  email: string;
  company: string;
  contactOk: boolean;
}

export interface LeadAnswers {
  role: string;
  /** Older leads only: no longer asked. */
  need?: string;
  when: string;
  budget: string;
}

export const LEAD_STATUSES = ["new", "contacted", "client", "closed"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

/** Shared "fix checklist" state for one scan, keyed by grouped issue id. */
export interface Checklist {
  items: Record<string, { done: boolean; at: string }>;
}

/** Lightweight row for the dashboard list. */
export type ScanListItem = Pick<
  Scan,
  "id" | "url" | "site" | "mode" | "status" | "createdAt" | "finishedAt" | "summary" | "error" | "groupId" | "role" | "trigger" | "owners" | "askDetails"
>;
