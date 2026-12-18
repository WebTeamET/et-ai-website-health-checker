import Link from "next/link";
import { ToolNav } from "@/components/ToolNav";

export const metadata = { title: "How it works" };

type Level = "Error" | "Warning" | "Manual check" | "Observed";

const LEVEL_STYLE: Record<Level, string> = {
  Error: "bg-[#fdecec] text-[#9a1c1c] ring-[#f3b9b9]",
  Warning: "bg-[#fff4e5] text-[#8a4b00] ring-[#f5cf9a]",
  "Manual check": "bg-gold-wash text-gold-text ring-gold/60",
  Observed: "bg-sky-50 text-sky-900 ring-sky-200",
};

// The scan, step by step.
const FLOW = [
  { title: "You enter a URL", text: "Choose one page or up to 10 linked pages, desktop and/or mobile, and optional competitors." },
  { title: "Safety check", text: "We block private/internal addresses and only allow public http(s) sites. Scans are rate-limited." },
  { title: "Queued", text: "The web app saves the job. A separate scanner process picks it up, so the website stays fast." },
  { title: "Real browser visit", text: "Chrome opens each page like a visitor (desktop 1280px, iPhone 13). Business pages (contact, services, pricing) are visited first." },
  { title: "Checks run", text: "Accessibility, security, errors and journey checks run on the same page load: about 2–5 seconds a page." },
  { title: "Scored and grouped", text: "The same issue on many pages becomes one finding. Only confirmed errors affect the scores." },
  { title: "Report", text: "Scores, launch blockers, a ranked roadmap, and why each problem matters. Ask the AI to explain any finding for your platform." },
  { title: "Share and track", text: "Answer 3 quick questions to open the full report. Then email yourself the report, share a fix checklist with your team, compare with competitors, and opt in to monthly re-scans that email you what changed." },
];

const AREAS: { id: string; title: string; scored: string; intro: string; checks: { name: string; how: string; level: Level; wcag?: string }[] }[] = [
  {
    id: "accessibility",
    title: "Accessibility (WCAG 2.2 AA)",
    scored: "Scored from Errors only",
    intro:
      "Uses axe-core (the engine behind Google Lighthouse and Microsoft Accessibility Insights) plus Encircle's own measurements. Runs on every device you choose.",
    checks: [
      { name: "Missing image alt text", how: "Reads every <img>, image button, SVG and image role for a text alternative.", level: "Error", wcag: "1.1.1" },
      { name: "Colour contrast", how: "Measures text colour against its real background; needs 4.5:1 (3:1 for large text). Shown as a warning: brand colours and image backgrounds need a designer's judgement.", level: "Warning", wcag: "1.4.3" },
      { name: "Form fields without labels", how: "Every input, select and textarea must have a programmatic label.", level: "Error", wcag: "1.3.1 / 4.1.2" },
      { name: "Links and buttons without names", how: "Checks each link/button has text or an accessible name screen readers can read.", level: "Error", wcag: "2.4.4 / 4.1.2" },
      { name: "Page language, title, zoom blocked", how: "Checks <html lang>, <title> and that the viewport meta tag doesn't block zooming.", level: "Error", wcag: "3.1.1 / 2.4.2 / 1.4.4" },
      { name: "ARIA mistakes", how: "Invalid roles, attributes and states, hidden elements that can still receive focus.", level: "Error", wcag: "4.1.2" },
      { name: "Touch target size", how: "Clickable items must be at least 24×24px or spaced apart.", level: "Error", wcag: "2.5.8" },
      { name: "Reflow at 320px", how: "Resizes the page to 320px wide (= 400% zoom) and tests whether it scrolls sideways; finds the element that sticks out.", level: "Error", wcag: "1.4.10" },
      { name: "Text spacing", how: "Applies the WCAG spacing values (line 1.5, letters 0.12em, words 0.16em) and finds text that gets cut off.", level: "Error", wcag: "1.4.12" },
      { name: "Audio that autoplays", how: "Finds <video>/<audio> set to autoplay with sound.", level: "Error", wcag: "1.4.2" },
      { name: "Heading order, landmarks, one H1", how: "axe-core best-practice rules about page structure.", level: "Warning" },
      { name: "Alt text that's a file name", how: "Flags alt text like \"IMG_2041.jpg\" or \"image\".", level: "Warning", wcag: "1.1.1" },
      { name: "Links opening a new tab silently", how: "Finds target=\"_blank\" links that don't say they open a new tab.", level: "Warning" },
      { name: "Text under 12px, justified paragraphs", how: "Measures the computed font size and alignment of visible text.", level: "Warning" },
      { name: "No “Skip to content” link", how: "Checks the first Tab stop on pages with a large menu.", level: "Warning", wcag: "2.4.1" },
      { name: "Visible keyboard focus", how: "Presses Tab 20 times and compares each element's style focused vs not focused.", level: "Manual check", wcag: "2.4.7" },
      { name: "Keyboard trap", how: "Detects focus getting stuck on one element while tabbing.", level: "Manual check", wcag: "2.1.2" },
      { name: "Contrast on images/gradients, etc.", how: "Items axe-core can't decide (e.g. text over a photo) are passed to you.", level: "Manual check" },
      { name: "Looping background video", how: "Finds looping autoplay video with no built-in controls; you check for a pause button.", level: "Manual check", wcag: "2.2.2" },
    ],
  },
  {
    id: "security",
    title: "Security (passive)",
    scored: "Scored",
    intro: "We only read what any visitor's browser receives. Nothing is attacked or probed: this is not a penetration test.",
    checks: [
      { name: "HTTPS and http→https redirect", how: "Checks the page uses HTTPS and that the http:// address redirects to it.", level: "Error" },
      { name: "Certificate expiry", how: "Reads the TLS certificate and warns under 21 days left.", level: "Error" },
      { name: "Security headers", how: "HSTS, Content-Security-Policy, clickjacking protection, nosniff, Referrer-Policy.", level: "Error" },
      { name: "Mixed content", how: "Finds http:// files loaded on an https:// page.", level: "Error" },
      { name: "Cookie flags", how: "Checks cookies for Secure, HttpOnly and SameSite.", level: "Error" },
      { name: "Outdated libraries", how: "Detects old jQuery (< 3.5) and AngularJS versions with known vulnerabilities.", level: "Error" },
      { name: "Version disclosure", how: "Server/X-Powered-By headers and CMS generator tags revealing versions.", level: "Error" },
      { name: "Insecure forms", how: "Password fields or forms posting over plain http.", level: "Error" },
    ],
  },
  {
    id: "errors",
    title: "Critical errors",
    scored: "Scored",
    intro: "Collected while the page loads, so they add almost no time.",
    checks: [
      { name: "JavaScript crashes", how: "Uncaught errors thrown by the page's scripts.", level: "Error" },
      { name: "Console errors", how: "Errors the page logs to the browser console (analytics noise filtered out).", level: "Error" },
      { name: "Missing files", how: "Images, scripts, styles and fonts that return 404/500.", level: "Error" },
      { name: "Broken internal links", how: "Checks up to 25 same-site links per page (HEAD, then GET).", level: "Error" },
      { name: "Slow pages", how: "Load time over 4 seconds (serious over 8 seconds).", level: "Error" },
    ],
  },
  {
    id: "seo",
    title: "Search (SEO)",
    scored: "Scored",
    intro:
      "Reads each page's <head> after it loads, the way Google sees it. Shows a page-by-page table of titles and descriptions so you can see exactly where they're missing. Errors and the score follow Google Lighthouse (PageSpeed Insights), page by page; the site score is the average of the scanned pages.",
    checks: [
      { name: "Missing page title", how: "No <title>, or an empty one.", level: "Error" },
      { name: "Missing meta description", how: "No <meta name=\"description\">, or an empty one.", level: "Error" },
      { name: "Links without descriptive text", how: "Links that only say “Read more”, “Click here” and similar (the same word list as Lighthouse).", level: "Error" },
      { name: "Links Google can't follow", how: "Links with no real address.", level: "Error" },
      { name: "Blocked from search", how: "noindex, or a robots.txt rule, that applies to every search engine. Correct on staging sites.", level: "Error" },
      { name: "robots.txt, canonical and hreflang mistakes", how: "Lines or tags search engines can't understand.", level: "Error" },
      { name: "Images without alt text", how: "The same result as the accessibility check.", level: "Error" },
      { name: "Duplicate titles / descriptions", how: "The same title or description on two or more scanned pages.", level: "Warning" },
      { name: "Title or description length", how: "Titles over 60 or under 10 characters; descriptions over 160 or under 50.", level: "Warning" },
      { name: "Hidden from some search engines", how: "noindex for named search engines only. Sometimes intentional, so a person confirms.", level: "Manual check" },
      { name: "Canonical link", how: "Missing, or pointing at a different domain (often a staging site).", level: "Warning" },
      { name: "Social sharing preview", how: "Missing og:title or og:image, so shared links look bare.", level: "Warning" },
    ],
  },
  {
    id: "journey",
    title: "Business journey",
    scored: "Not scored",
    intro:
      "Reads each page like a first-time customer. Results are observed usability concerns: we never claim lost sales without your analytics data.",
    checks: [
      { name: "No next step", how: "Important pages (service, product, pricing) with no clear call to action.", level: "Observed" },
      { name: "Call to action below the fold", how: "Main button not visible on the first screen (checked on mobile too).", level: "Observed" },
      { name: "Long forms", how: "Counts visible fields: over 6 is a concern, over 10 serious.", level: "Observed" },
      { name: "Contact hard to find", how: "No contact link in the header and no clickable phone/email on the home page.", level: "Observed" },
      { name: "Clicks to enquire", how: "Counts clicks from the start page to a contact, booking or checkout page.", level: "Observed" },
      { name: "Buttons to broken pages", how: "Calls to action that lead to an error page.", level: "Observed" },
      { name: "Crowded menus", how: "Home-page menus with over 12 items.", level: "Observed" },
      { name: "Page attention", how: "Which pages are easy or hard to reach: in the menu, linked from home, clicks away, linked from how many pages, listed in the sitemap but never linked. Uses real visits when analytics is added.", level: "Observed" },
    ],
  },
];

export default function HowItWorks() {
  return (
    <div className="page-wide">
      <ToolNav current="how" />

      <header className="mt-10">
        <h1 className="h-display text-[clamp(2rem,1.4rem+2vw,2.8rem)]">How the health check works</h1>
        <p className="mt-3 max-w-2xl text-[17px] text-muted">
          Every check, how we test it, and how the result is labelled. Nothing here needs a login, plugin or code on
          your site.
        </p>
      </header>

      <section aria-labelledby="flow-heading" className="mt-10">
        <h2 id="flow-heading" className="text-xl font-medium">
          The flow
        </h2>
        <ol className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {FLOW.map((s, i) => (
            <li key={s.title} className="card p-5">
              <span className="font-mono text-xs text-gold-text">{String(i + 1).padStart(2, "0")}</span>
              <h3 className="mt-2 font-medium">{s.title}</h3>
              <p className="mt-1 text-sm text-muted">{s.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="levels-heading" className="card mt-10 p-6">
        <h2 id="levels-heading" className="text-xl font-medium">
          What the labels mean
        </h2>
        <dl className="mt-4 grid gap-4 sm:grid-cols-2 2xl:grid-cols-4">
          {(
            [
              ["Error", "A confirmed failure (for accessibility: a WCAG 2.2 A/AA failure). Lowers the score. Fix these."],
              ["Warning", "A best-practice problem that affects real users, but isn't a WCAG failure on its own. Not scored."],
              ["Manual check", "We found something a machine can't judge. A person decides if it passes. Not scored."],
              ["Observed", "A business-journey concern seen on the page. Not scored, not a claim of lost sales."],
            ] as [Level, string][]
          ).map(([level, text]) => (
            <div key={level} className="flex gap-3">
              <dt>
                <span className={`inline-flex w-28 justify-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${LEVEL_STYLE[level]}`}>
                  {level}
                </span>
              </dt>
              <dd className="text-sm text-muted">{text}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 text-sm text-muted">
          <strong className="font-medium text-ink">Scores:</strong> each error costs critical 10, serious 6, moderate 3,
          minor 1 point (plus a little per extra element, capped). Page score = 100 − cost; site score = the average of
          the pages.
        </p>
      </section>

      {AREAS.map((area) => (
        <section key={area.id} aria-labelledby={`${area.id}-heading`} className="mt-10">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id={`${area.id}-heading`} className="text-xl font-medium">
              {area.title}
            </h2>
            <span className="text-sm text-muted">{area.scored}</span>
          </div>
          <p className="mt-1 max-w-3xl text-sm text-muted">{area.intro}</p>
          <div className="card mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="font-mono text-xs tracking-[0.08em] text-muted uppercase">
                <tr>
                  <th scope="col" className="w-[30%] px-5 py-3 font-normal">Check</th>
                  <th scope="col" className="px-5 py-3 font-normal">How we test it</th>
                  <th scope="col" className="w-44 px-5 py-3 font-normal">Result</th>
                </tr>
              </thead>
              <tbody>
                {area.checks.map((c) => (
                  <tr key={c.name} className="border-t border-[#eceef1] align-top">
                    <th scope="row" className="px-5 py-3 font-medium">
                      {c.name}
                      {c.wcag && <span className="block text-xs font-normal text-muted">WCAG {c.wcag}</span>}
                    </th>
                    <td className="px-5 py-3 text-muted">{c.how}</td>
                    <td className="px-5 py-3">
                      <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ring-1 ring-inset ${LEVEL_STYLE[c.level]}`}>
                        {c.level}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}

      <p className="mt-12 border-t border-[#e4e6ea] pt-6 text-center text-sm text-muted">
        <Link href="/" className="font-medium text-ink underline underline-offset-2">
          Run a free scan
        </Link>{" "}
        · Automated testing finds only part of accessibility issues, so a clean scan never means “fully compliant”.
      </p>
    </div>
  );
}
