# Access Check by Encircle

A free website health check. Enter a URL and it scans public pages in a real browser (desktop screen) and reports on four areas:

| Area | What it checks | Scored? |
|---|---|---|
| **Accessibility** | WCAG 2.2 AA with axe-core, plus keyboard focus visibility and focus traps | Yes |
| **Security** (passive) | HTTPS and http→https redirect, certificate expiry, HSTS/CSP/clickjacking/nosniff/referrer headers, server version disclosure, mixed content, cookie flags, outdated jQuery/AngularJS, CMS version exposure, insecure forms | Yes |
| **Critical errors** | JavaScript crashes, console errors, missing files, broken same-site links, slow loads | Yes |
| **Search (SEO)** | Missing/empty titles and meta descriptions, duplicates across pages, length, noindex (meta or X-Robots-Tag), canonical problems, social preview tags, plus a page-by-page table of titles and descriptions | Yes, like Lighthouse |
| **Business journey** | Pages with no next action, calls to action below the first screen, long forms, hard-to-find contact details, vague links, crowded menus, clicks from start page to an enquiry/booking/checkout page, action buttons that lead to error pages, plus a journey map (Entry → Explore → Convert) | No: labelled *observed usability concerns* |

Every finding is shown as **evidence → likely consequence → recommended action → how to verify**. Security checks only read what any browser receives; nothing is probed or attacked. Journey findings never claim lost sales without analytics data.

## Features

- **Scan from a URL only:** public pages, no CMS password, plugin or code install.
- **Findings:** evidence (failing HTML) and likely consequence. Signed-in staff also see how to fix it, before/after code, how to verify it and the AI explanation. That text (`src/lib/fixes.ts`) stays on the server for everyone else.
- **Release readiness:** launch blockers / fix soon / can wait, plus an achievable score.
- **Improvement roadmap:** Now / Next / Later, ranked by severity × reach ÷ effort, with an hours estimate.
- **Competitor benchmark:** up to 2 competitors scanned the same way, side by side.
- **Baseline and progress:** each re-scan shows what was fixed, what's new and what's still open.
- **Weekly re-scans:** the worker re-scans the site and its competitors automatically.
- **Your data (optional):** CSV exports from GA4, Search Console, Microsoft Clarity and Google Ads rank fixes by real traffic and add rage-click / ad-spend evidence.
- **Reports:** printable PDF and JSON download.

> Automated testing finds only part of accessibility issues. The tool never labels a site "fully compliant" and keeps confirmed issues separate from items that need a human review.

## Search engines

Pages are hidden from Google (`noindex`) unless `ALLOW_INDEXING=true` is set before the build. Set it on the live public site.

## Run it

```bash
npm install
npx playwright install chromium   # optional: falls back to installed Google Chrome
cp .env.example .env.local        # optional settings
npm run dev                       # web app on :3000 + scanner worker
```

`npm run dev` starts two processes: the Next.js app (`next dev`) and the scanner worker (`scanner/worker.ts`). Run **one** worker per data folder. Both read `.env.local`; restart after changing it.

To scan a local site (e.g. `http://localhost:5500`), start with `ALLOW_PRIVATE_HOSTS=true npm run dev`. Never set this in production.

## Vercel (no separate worker)

On Vercel the web app runs the scans itself, after it has sent its response (`src/lib/run-scans.ts`). Set `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `APP_URL` and `CRON_SECRET` (for the daily job in `vercel.json`). A scan has about 3 minutes to open pages; a large site gets a report of the pages read by then.

## How it fits together

```
Browser ──► Next.js app (src/app)            Scanner worker (scanner/)
            • POST /api/scans  → queues  ──►  • Playwright opens each page (desktop)      
            • GET  /api/scans/:id  ◄── reads  • axe-core WCAG 2.2 AA + keyboard check
            • results, report, dashboard      • passive security, errors, journey
                         ▲                    • scores, writes results
                         └──── data/scans/*.json (src/lib/store.ts) ◄──┘
```

Scanning and the web app are separate processes, as the brief requires. The planned AI analysis step will be a third worker that reads finished scans and adds tailored explanations.

| Path | What it does |
|---|---|
| `scanner/worker.ts` | Job loop: claims queued scans, crawls same-site pages, merges viewports, scores |
| `scanner/scan-page.ts` | One page × one viewport: axe-core + keyboard focus heuristic |
| `scanner/security.ts` | Passive security checks (per page and per site: certificate, http→https) |
| `scanner/errors.ts`, `scanner/collect.ts` | JS crashes, console errors, failed files, broken links, load time |
| `scanner/journey.ts` | Page type, calls to action, forms and contact details per page; site journey map and concerns |
| `src/lib/store.ts`, `src/lib/db/` | Everything that is saved. `store.ts` has the rules (privacy, automatic deletion); `db/` reads and writes Supabase, or files when Supabase isn't set up |
| `src/lib/url-safety.ts` | SSRF protection: blocks private, loopback and cloud-metadata addresses, including redirects |
| `src/components/ScanWorkspace.tsx` | Home page: form, then progress and the report beside it (`/?scan=<id>&view=<section>`). Sections are in `ReportViews.tsx`. The detailed report is `/scans/<id>` |
| `src/lib/scoring.ts` | 0–100 score from confirmed issues only (formula documented in the file) |
| `src/lib/rules.ts` | Categories, WCAG mapping, release groups, manual checklist |
| `src/lib/guidance.ts` | Consequence / action / before-after code / verification for each rule |
| `src/lib/group.ts` | Groups the same issue across pages into one finding |
| `src/lib/roadmap.ts` | Now / Next / Later ranking and effort estimates |
| `src/lib/diff.ts` | Fixed / new / still-open comparison between two scans |
| `src/lib/imports.ts` | CSV parsing for GA4, Search Console, Clarity and Google Ads exports |

## Storage (Supabase)

Without setup, everything is saved as files in `./data`. That is fine for local work. For the live site use Supabase:

1. Create a Supabase project just for this tool, in a region close to your clients.
2. **SQL Editor** → paste `supabase/schema.sql` → Run. It can be run again safely.
3. Put `SUPABASE_URL` and `SUPABASE_SECRET_KEY` in `.env.local` (and in the live server's settings, for both the website and the scanner).
4. Stop the app, run `npm run db:copy` to copy what is in `./data`, then start the app again. It can be run again safely: it never overwrites or deletes.

Security: row level security is on with no policies and the public roles have no rights, so only the secret key can read the tables. Leads and alert emails are personal data: limit who can open the Supabase project. Automatic deletion (leads, CSV data) works the same, but Supabase backups keep deleted rows until those backups expire.

If only one of the two settings is filled in, the app stops with an error instead of saving leads in the wrong place. Test emails still go to `./data/outbox` when email isn't set up. Hourly limits are kept in memory, so they are counted per server.

## Public data (automatic, no client access)

Every scan also collects real public data about the site (`scanner/public-data.ts`), in parallel with the page checks:

| Data | Source | Needs |
|---|---|---|
| Real-visitor speed (LCP, INP, CLS, TTFB at p75, Core Web Vitals pass/fail) | Google Chrome UX Report, last 28 days | `GOOGLE_API_KEY` (free). Without it, keyless PageSpeed is tried, but its shared daily quota is usually used up. |
| Popularity rank and 30-day trend | Tranco top-1M list | Nothing |
| Domain age and renewal date | RDAP (public WHOIS successor) | Nothing |
| Sitemap size, last update, robots.txt blocking | The site's own robots.txt / sitemap.xml | Nothing |
| Platform, libraries and hosting, with versions when the site shows them (`scanner/tech.ts`) | Page HTML, scripts and response headers | Nothing |
| Newest and supported versions | endoflife.date (only the product name is sent) | Nothing |

Only the scanned site's address is sent to these services. Small sites often have no Chrome UX data and no Tranco rank; the report says so plainly instead of guessing.
CSV imports (GA4, Search Console, Clarity, Ads) remain optional for visit-level detail only the owner can see.
Uploaded CSV data is **deleted automatically after 24 hours** (`CLIENT_DATA_HOURS`), or at once with "Delete all CSV data now". Expired data is never served; the worker removes it from disk within about a minute, or after the scan it's running. Google API data isn't covered: "Disconnect" removes it. Server backups need their own retention rule.

## Guided version (`/audit-v2`)

The same tool with five questions first, then the website address. The home page is unchanged. Questions and their effect live in `src/lib/brief.ts`: the goal, kind of website and what visitors should do there order the problems (report, PDF, emails), and the report says what can stop visitors from doing it; pages and devices set what is scanned. The answers are saved with the scan and shown on `/leads`.

## Questions before the full report

Home page: a popup over the blurred panel asks for a first name, email and company website (optional) partway through every scan (the server holds back the score until then). Returning visitors see their details filled in and only confirm. Each result is emailed (at most 10 a day per address) and each scan is counted on `/leads`. Another email in the same browser becomes a separate lead. The score, graphs and top 3 problems follow; 3 one-click questions open the full report (asked once per person). The team gets an alert (`LEAD_NOTIFY_EMAIL`, the support inbox) for each scan in both versions. Under the score, "Get my free fix plan" opens the repair form with their details filled in. The sections they open are noted on their lead (`src/lib/interest.ts`, shown as "Interested in" on `/leads`): mention this in the privacy policy. The team gets an alert (`LEAD_NOTIFY_EMAIL`) for each scan. Guided version: its questions and the details come before the scan, and the full report opens without more questions.

- **Questions and choices:** `src/lib/lead-questions.ts` (home page version; also decides Hot / Warm / Cold. Without answers: hot from 3 scans; warm if they saved the PDF, opened a section or agreed to be contacted; else cold).
- **The lock is on the server** (`src/lib/access.ts`): locked visitors only receive the preview, from the pages and from the API. Shared report links ask for details (home page version: also the questions).
- **Emails aren't confirmed with a code**, to keep this short, so some will be wrong or fake. Typing an address never changes another visitor's lead.
- `LEAD_GATE=off` turns the questions off.
- **Team view:** after signing in at `/leads`, staff open any report without questions, see the fixes, have no scan limit, and their own scans are not listed as visitors.
- **`/leads`** (password: `ADMIN_PASSWORD`) lists leads with their answers, status and delete. Leads are deleted after `LEAD_MONTHS` (default 12), except clients.

**Guided version:** the email is asked after the five questions, before the website address. The worker emails the result when the scan is done.

**Save as PDF** (`/api/scans/[id]/pdf`) makes the file on the web server, so that server needs Chromium or Chrome, like the worker. It lists problems without the fixes, carries Encircle's name on every page, and links to the online report when `APP_URL` is set. `/leads` shows who saved it.

**`/leads`** has two lists: *People* (answers, next step, status, follow-up date) and *Websites checked* (every website someone scanned, how often, and how far they got: only scanned, gave email, opened the full report, asked for a repair plan). `data/visitors` links a browser to its lead; it holds no personal data itself.

## Leads, monitoring and sharing

| Feature | Where | Needs |
|---|---|---|
| **Email me the report.** Sends the report and checklist links, saves a lead in `data/leads`, notifies `LEAD_NOTIFY_EMAIL`. A separate opt-in says whether Encircle may get in touch. | Overview tab and the "Email me" button | `RESEND_API_KEY`, `EMAIL_FROM`, `APP_URL` |
| **Repair plan request.** `/scans/[id]/repair`: a short form with the site, top 3 fixes and estimated hours attached. Saves a lead in `data/leads` and emails `LEAD_NOTIFY_EMAIL`. If no email goes out, the visitor is told and given the contact link. | "Get a repair plan" on the results and report | `LEAD_NOTIFY_EMAIL`, `RESEND_API_KEY`, `EMAIL_FROM`, `APP_URL` |
| **Monthly re-scans with alerts.** Opt-in on the email form, **confirmed from the inbox** (double opt-in) before anything is scheduled, so nobody can sign someone else up. The worker re-scans every 30 days and emails each confirmed watcher what's new, what was fixed and the score change. Confirm and unsubscribe links show a page with a button (POST), so email link scanners can't trigger them. | Email form | Same as above. The worker must be running. |
| **Shared fix checklist.** `/scans/[id]/fixes`: anyone with the link can tick items off; progress is saved in `data/checklists`. | "Fix checklist" button | Nothing |
| **AI explanations.** "Explain this for my site" on each finding: Claude (`claude-opus-5-5`, low effort) explains it in plain words with steps for the detected platform. Cached in `data/ai`, 20 new explanations per visitor per hour and `AI_EXPLANATIONS_PER_HOUR` (default 200) in total. | Each expanded finding | `ANTHROPIC_API_KEY` |

`data/leads`, `data/outbox` and `data/sites` (watchers) contain email addresses, so treat `DATA_DIR` as personal data: keep it out of git and backups you share, and delete leads when they're no longer needed.

## Who can see what (no accounts yet)

Each browser gets a random secret in an httpOnly cookie (`ac_owner2`, `src/lib/owner.ts`); only its SHA-256 hash is stored.

| Thing | Who |
|---|---|
| Report, fix checklist (`/scans/[id]…`) | Anyone with the link who has answered the questions (others see the free preview). Scan ids are never listed publicly. |
| "My scans" (`/dashboard`, `GET /api/scans`) | Only scans started in this browser (and scheduled re-scans of sites it scanned) |
| Add competitors, change schedule | Only the visitor who ran the scan |
| Analytics (CSV uploads, Google data) | Only the visitor who added it. Stored per visitor in `data/private/<owner>/`, never per domain, so someone else scanning the same site sees nothing |

Losing the cookie (new browser, cleared cookies) means losing access to that private data, never exposing it.
Scans made before this change have no owner: they still open by link but don't appear under "My scans".

**Rate limits** use the client address from `X-Forwarded-For`, counted from the right (`TRUSTED_PROXY_HOPS`, default 1), so visitors can't fake it. Behind Cloudflare, set `TRUST_CF_CONNECTING_IP=true` (only if the origin accepts Cloudflare traffic only). Emails are also capped per recipient (3 a day) and in total (`EMAILS_PER_HOUR`, default 100).

## Google Analytics & Search Console (read-only, real numbers)

Data tab → "Connect Google Analytics & Search Console". Pulls real visits, users, page views (GA4) and search clicks / impressions (Search Console) for the last 28 days, per page and in total. Used to rank fixes by real traffic.

How it stays safe:
- **Read-only.** Scopes `analytics.readonly` and `webmasters.readonly`. The client adds our service account as a GA4 **Viewer** and a Search Console **Restricted** user; no passwords, removable any time.
- **Proof of ownership first.** Our service account may already see another client's data, so a visitor must add `<meta name="encircle-site-verification" content="…">` to the site's home page before connecting (`/api/sites/[site]/verify`). Without this, anyone could scan a client's domain and pull their analytics.
- **Site match.** The GA4 property's web stream must be the scanned domain; GA4 rows are filtered to that hostname; Search Console must list that domain.
- **Private per visitor**, as above.

Setup (once):
1. Google Cloud console → new project (e.g. "encircle-health-check") → enable **Google Analytics Data API**, **Google Analytics Admin API** and **Google Search Console API**.
2. IAM → Service accounts → create one with **no roles** → Keys → Add key → JSON.
3. Put the key in a server secret, never in git: `GOOGLE_SERVICE_ACCOUNT_JSON` (raw JSON or base64) or `GOOGLE_SERVICE_ACCOUNT_FILE` (a path outside the repo). Anyone with this key can read every connected client's analytics, so rotate it every few months and when someone with access leaves.
4. Clients copy the service-account email shown in the Data tab.

## Embed on the Encircle website

The tool is content-only (no header or footer), so it sits inside an Encircle page such as
`encircletechnologies.com/website-health-check`, like the Shopify Schema Builder. Two ways:

**1. iframe (simplest).** Host the app (e.g. `https://health.encircletechnologies.com`) and add this to the page:

```html
<iframe id="health-check" src="https://health.encircletechnologies.com/"
        title="Free Website Health Check" style="width:100%;border:0;min-height:900px" loading="lazy"></iframe>
<script>
  // The tool reports its height so the iframe never shows its own scrollbar.
  window.addEventListener("message", (e) => {
    if (e.origin !== "https://health.encircletechnologies.com") return;
    if (e.data?.type === "encircle-health-check:height")
      document.getElementById("health-check").style.height = e.data.height + "px";
  });
</script>
```

Only origins in `EMBED_ORIGINS` (default: encircletechnologies.com and www) may frame the tool (`frame-ancestors` header).
"Talk to an expert" links open in the full window (`target="_top"`).

**2. Same domain (best for SEO).** Proxy a path on the main site (e.g. `/website-health-check/*`) to this app
and set `basePath` in `next.config.ts` to match.

## Scoring

Each confirmed rule costs its weight (critical 10, serious 6, moderate 3, minor 1), plus a quarter of that weight for each extra element, capped at 2× per rule. Page score = 100 − cost. Site score = average page score. Accessibility, security and errors are scored separately with the same formula. **SEO is scored like Google Lighthouse** (same checks, weights and pass/fail rule, `scanner/seo-lighthouse.ts`), so one page gets the same SEO score as in PageSpeed Insights; the site score is the average of the scanned pages. Title/description length, duplicates and social tags are extra warnings and not scored. Accessibility results come in three levels: **Errors** (WCAG 2.2 A/AA failures, scored), **Warnings** (axe-core best-practice rules and Encircle checks such as file-name alt text or silent new tabs, not scored) and **Needs manual check** (not scored). Journey concerns are never scored. The full list of checks and how each is tested is at `/how-it-works`. The results page also shows the **achievable score** if blockers (and fix-soon items) were fixed.

## Roadmap (not built yet)

- **AI layer** (needs `ANTHROPIC_API_KEY`): tailored explanations and code fixes, proposed sitemap, user-journey analysis, strategy presentation, and an "Ask" chat about the site's results over time.
- **More API connections:** a Clarity data-export token; automatic weekly refresh of Google data (today it refreshes on connect and on "Refresh numbers").
- **Email progress digests**, accounts (Supabase) and white-label PDF.

## Known limits (MVP)

- File storage and an in-memory rate limit: fine for one server; move to Postgres/Redis before scaling. `listScans()` reads every scan file, which gets slow with thousands of scans.
- DNS rebinding isn't fully covered by the URL checks. Run the worker in an isolated network in production.
- PDF export uses the browser's print dialog ("Save as PDF").
- No accounts yet: ownership is per browser cookie (see "Who can see what").
