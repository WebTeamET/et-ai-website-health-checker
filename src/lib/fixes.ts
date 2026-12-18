// How to fix each finding. TEAM ONLY: sent to signed-in Encircle staff, never to visitors.
// Server code only. Written by hand for the most common rules, with a fallback per category.
import { isAdmin } from "./admin";
import type { Fix, Issue, IssueCategory } from "./types";

const RULES: Record<string, Fix> = {
  "label-content-name-mismatch": {
    action:
      "Make the aria-label start with the visible text, or remove the aria-label so the visible text is used.",
    before: `<a href="/services" aria-label="Our offer">View services</a>`,
    after: `<a href="/services">View services</a>`,
    verify: "Re-scan the page, or turn on Voice Control and say \"click\" followed by the visible text.",
  },
  list: {
    action: "Put only <li> items directly inside each <ul> or <ol>. Move any other element, such as a <div>, inside an <li>.",
    before: `<ul>\n  <div>Web design</div>\n</ul>`,
    after: `<ul>\n  <li>Web design</li>\n</ul>`,
    verify: "Re-scan the page. A screen reader should announce the list with the right number of items.",
  },
  "image-alt": {
    action:
      "Add an alt attribute to every image. Describe what the image shows or does in a few words. For purely decorative images use an empty alt (alt=\"\") so they are skipped.",
    before: `<img src="team.jpg">`,
    after: `<img src="team.jpg" alt="Our five-person support team in the Rajkot office">\n<img src="divider.svg" alt="">  <!-- decorative -->`,
    verify:
      "Re-scan the page. Then turn on VoiceOver (Cmd+F5) or NVDA and move through the images: each should be announced with a useful description, or skipped if decorative.",
  },
  "color-contrast": {
    action:
      "Darken the text or lighten the background until normal text reaches 4.5:1 contrast (3:1 for large text of 24px, or 19px bold). Adjust the design token, not each element, so the fix holds site-wide.",
    before: `.price { color: #9ca3af; } /* 2.5:1 on white */`,
    after: `.price { color: #4b5563; } /* 7.6:1 on white */`,
    verify:
      "Re-scan the page, or check the colour pair in a contrast checker (e.g. WebAIM). Confirm hover, focus and disabled states as well.",
  },
  "html-has-lang": {
    action: "Add a lang attribute to the <html> element with the page's main language.",
    before: `<html>`,
    after: `<html lang="en">`,
    verify: "Re-scan the page, or view the page source and confirm <html lang=\"…\"> is present on every template.",
  },
  "html-lang-valid": {
    action: "Use a valid BCP 47 language code such as en, en-GB, hi or gu.",
    before: `<html lang="english">`,
    after: `<html lang="en">`,
    verify: "Re-scan the page and confirm the rule no longer appears.",
  },
  label: {
    action:
      "Give every form field a visible <label> connected with for/id. Placeholder text is not a label: it disappears when typing starts.",
    before: `<input type="email" placeholder="Email">`,
    after: `<label for="email">Email address</label>\n<input id="email" type="email" autocomplete="email">`,
    verify:
      "Re-scan the page. Click each label: the cursor should jump into its field. With a screen reader, tab into each field and confirm its name is announced.",
  },
  "select-name": {
    action: "Connect a visible <label> to the <select>, or add aria-label if a visible label truly isn't possible.",
    before: `<select name="size">…</select>`,
    after: `<label for="size">Size</label>\n<select id="size" name="size">…</select>`,
    verify: "Re-scan the page, then tab to the dropdown with a screen reader on and confirm its name is read out.",
  },
  "link-name": {
    action:
      "Give every link text that says where it goes. For icon-only links add an aria-label, or visually hidden text, and make sure any image inside has alt text.",
    before: `<a href="/cart"><svg>…</svg></a>`,
    after: `<a href="/cart" aria-label="View cart (2 items)"><svg aria-hidden="true">…</svg></a>`,
    verify: "Re-scan the page. With a screen reader, open the links list (VoiceOver: VO+U) and check every link makes sense on its own.",
  },
  "button-name": {
    action: "Add visible text to the button, or an aria-label for icon-only buttons. Hide the decorative icon from assistive tech.",
    before: `<button><i class="icon-close"></i></button>`,
    after: `<button aria-label="Close dialog"><i class="icon-close" aria-hidden="true"></i></button>`,
    verify: "Re-scan the page, then tab to each button with a screen reader on and confirm a clear name is announced.",
  },
  "heading-order": {
    action: "Use headings in order (h1 → h2 → h3) based on structure, not looks. Change the visual size with CSS instead of the heading level.",
    before: `<h2>Services</h2>\n<h4>Web development</h4>`,
    after: `<h2>Services</h2>\n<h3 class="text-sm">Web development</h3>`,
    verify: "Re-scan the page. Use a headings outline tool (e.g. HeadingsMap extension) and confirm levels never skip.",
  },
  "page-has-heading-one": {
    action: "Add one h1 that describes the page's main purpose, usually the visible page title.",
    verify: "Re-scan the page and confirm exactly one h1 is present.",
  },
  "empty-heading": {
    action: "Remove empty heading tags, or put real text in them. Don't use headings for spacing.",
    verify: "Re-scan the page and confirm the rule no longer appears.",
  },
  region: {
    action: "Wrap page content in semantic landmarks: <header>, <nav>, <main>, <footer>. Every visible piece of content should sit inside one.",
    before: `<div class="top">…</div>\n<div class="content">…</div>`,
    after: `<header>…</header>\n<main>…</main>\n<footer>…</footer>`,
    verify: "Re-scan the page. With VoiceOver, open the landmarks list (VO+U) and confirm all content is covered.",
  },
  "landmark-one-main": {
    action: "Wrap the primary content of each page template in a single <main> element.",
    before: `<div id="content">…</div>`,
    after: `<main id="content">…</main>`,
    verify: "Re-scan the page and confirm one main landmark exists on every template.",
  },
  "target-size": {
    action: "Make interactive targets at least 24×24 CSS pixels, or leave enough space around them. 44×44 is a better goal for primary actions.",
    before: `.social a { width: 16px; height: 16px; }`,
    after: `.social a { min-width: 44px; min-height: 44px; display: inline-grid; place-items: center; }`,
    verify: "Re-scan on the mobile view, then try tapping each control on a real phone.",
  },
  "focus-visible": {
    action:
      "Never remove focus outlines without a replacement. Add a clear :focus-visible style with at least 3:1 contrast against the background.",
    before: `*:focus { outline: none; }`,
    after: `:focus-visible { outline: 2px solid #141414; outline-offset: 3px; }`,
    verify: "Press Tab through the whole page. Every focused element should show an obvious indicator, including inside menus and modals.",
  },
  "keyboard-trap": {
    action: "Make sure Tab and Shift+Tab can always move focus away. Modals must trap focus only while open and close with Escape.",
    verify: "Tab into the component and out again in both directions. Open and close any modals with Escape.",
  },
  "scrollable-region-focusable": {
    action: "Make the scrollable container focusable with tabindex=\"0\" and give it an accessible name, or make sure it contains focusable content.",
    before: `<div class="table-wrap" style="overflow:auto">…</div>`,
    after: `<div class="table-wrap" style="overflow:auto" tabindex="0" role="region" aria-label="Pricing table">…</div>`,
    verify: "Tab to the area and use the arrow keys to scroll it.",
  },
  "nested-interactive": {
    action: "Separate the controls so none is nested inside another interactive element.",
    verify: "Re-scan the page and tab through the component to confirm each control is reached once.",
  },
  "document-title": {
    action: "Give every page a unique, descriptive <title>, e.g. \"Pricing | Brand name\".",
    verify: "Re-scan, or check the browser tab title on each template.",
  },
  "meta-viewport": {
    action: "Remove user-scalable=no and maximum-scale from the viewport meta tag.",
    before: `<meta name="viewport" content="width=device-width, maximum-scale=1, user-scalable=no">`,
    after: `<meta name="viewport" content="width=device-width, initial-scale=1">`,
    verify: "On a phone, pinch-zoom the page and confirm it zooms.",
  },
  "link-in-text-block": {
    action: "Underline links inside paragraphs, or give them another non-colour cue.",
    before: `p a { text-decoration: none; color: #2563eb; }`,
    after: `p a { text-decoration: underline; text-underline-offset: 2px; }`,
    verify: "View the page in greyscale (OS colour filters) and confirm links are still identifiable.",
  },
  "frame-title": {
    action: "Add a short descriptive title attribute to every iframe.",
    before: `<iframe src="https://maps.google.com/…"></iframe>`,
    after: `<iframe src="https://maps.google.com/…" title="Map to our office"></iframe>`,
    verify: "Re-scan the page and confirm the rule no longer appears.",
  },
  "no-https": {
    action: "Install a free certificate (Let's Encrypt, or your host's one-click SSL) and serve every page over HTTPS.",
    verify: "Open the page: the address bar shows a padlock with no warnings. Re-scan to confirm.",
  },
  "no-https-redirect": {
    action: "Add a permanent (301) redirect from http:// to https:// at the server, CDN or hosting panel.",
    before: `# nginx: site answers on port 80 with content`,
    after: `server {\n  listen 80;\n  server_name example.com www.example.com;\n  return 301 https://$host$request_uri;\n}`,
    verify: "Visit http://yourdomain.com: it should jump to https:// straight away. Re-scan to confirm.",
  },
  "certificate-expiring": {
    action: "Renew the certificate now and turn on auto-renewal (Let's Encrypt/certbot, or your host's auto-SSL).",
    verify: "Click the padlock → certificate details and check the new expiry date. Re-scan to confirm.",
  },
  "mixed-content": {
    action: "Change every http:// file URL to https:// (or a relative URL). In WordPress, a search-replace of the old URL usually fixes it.",
    before: `<script src="http://cdn.example.com/widget.js"></script>`,
    after: `<script src="https://cdn.example.com/widget.js"></script>`,
    verify: "Open DevTools → Console and reload: no \"Mixed Content\" warnings. Re-scan to confirm.",
  },
  "missing-hsts": {
    action: "Send the Strict-Transport-Security header on HTTPS responses. Start with a short max-age, then raise it to one year.",
    before: `(no header)`,
    after: `Strict-Transport-Security: max-age=31536000; includeSubDomains`,
    verify: "DevTools → Network → click the page request → Response Headers shows strict-transport-security. Re-scan to confirm.",
  },
  "missing-csp": {
    action: "Add a Content-Security-Policy listing where scripts may load from. Start in Report-Only mode to avoid breaking the site, then enforce.",
    before: `(no header)`,
    after: `Content-Security-Policy-Report-Only: default-src 'self'; script-src 'self' https://www.googletagmanager.com; img-src 'self' data: https:; frame-ancestors 'self'`,
    verify: "Check the header in DevTools → Network, browse key pages and confirm no CSP violations in the console, then switch to enforcing.",
  },
  "missing-clickjacking-protection": {
    action: "Send X-Frame-Options: SAMEORIGIN, or the modern CSP frame-ancestors 'self'.",
    before: `(no header)`,
    after: `Content-Security-Policy: frame-ancestors 'self'\nX-Frame-Options: SAMEORIGIN`,
    verify: "Re-scan, or try embedding the page in an iframe on another domain: it should refuse to load.",
  },
  "missing-nosniff": {
    action: "Add the X-Content-Type-Options header to all responses.",
    after: `X-Content-Type-Options: nosniff`,
    verify: "Check the response headers in DevTools → Network. Re-scan to confirm.",
  },
  "missing-referrer-policy": {
    action: "Set a Referrer-Policy header.",
    after: `Referrer-Policy: strict-origin-when-cross-origin`,
    verify: "Check the response headers in DevTools → Network. Re-scan to confirm.",
  },
  "version-disclosure": {
    action: "Hide version details: server_tokens off (nginx), ServerTokens Prod (Apache), and remove X-Powered-By (expose_php = Off in PHP).",
    before: `Server: Apache/2.4.29 (Ubuntu)\nX-Powered-By: PHP/7.2.24`,
    after: `Server: Apache`,
    verify: "Check the response headers in DevTools → Network. Re-scan to confirm.",
  },
  "insecure-cookies": {
    action: "Set Secure and HttpOnly on session cookies, and SameSite=Lax (or Strict) unless cross-site use is needed.",
    before: `Set-Cookie: session=abc123; Path=/`,
    after: `Set-Cookie: session=abc123; Path=/; Secure; HttpOnly; SameSite=Lax`,
    verify: "DevTools → Application → Cookies: the Secure and HttpOnly columns are ticked. Re-scan to confirm.",
  },
  "vulnerable-library": {
    action: "Upgrade to the latest supported version (jQuery 3.7+), test the pages that use it, or remove the library if it's no longer needed. AngularJS apps need a migration plan.",
    before: `<script src="/js/jquery-1.12.4.min.js"></script>`,
    after: `<script src="/js/jquery-3.7.1.min.js"></script>`,
    verify: "In the browser console run jQuery.fn.jquery and confirm the new version. Re-scan to confirm.",
  },
  "cms-version-exposed": {
    action: "Keep the CMS updated, and remove the generator tag (WordPress: remove_action('wp_head', 'wp_generator')).",
    before: `<meta name="generator" content="WordPress 5.8.1">`,
    after: `(tag removed)`,
    verify: "View the page source and search for \"generator\". Re-scan to confirm.",
  },
  "insecure-form": {
    action: "Serve the page over HTTPS and make sure the form posts to an https:// address.",
    before: `<form action="http://example.com/login" method="post">`,
    after: `<form action="https://example.com/login" method="post">`,
    verify: "Submit the form with DevTools → Network open and confirm the request URL starts with https://.",
  },
  "js-crash": {
    action: "Open DevTools → Console on the page, find the error and its file, and fix or remove the failing code (often an outdated plugin or a missing dependency).",
    verify: "Reload with the console open: no red uncaught errors. Re-scan to confirm.",
  },
  "console-errors": {
    action: "Review each message in DevTools → Console. Fix what is yours; remove or update third-party scripts that fail.",
    verify: "Reload with the console open and confirm the errors are gone. Re-scan to confirm.",
  },
  "broken-resources": {
    action: "Fix the file paths, restore the missing files, or remove the references. Check that build/deploy steps copy every asset.",
    verify: "DevTools → Network, reload and filter by status 4xx/5xx: nothing listed. Re-scan to confirm.",
  },
  "broken-links": {
    action: "Update each link to the correct page, or add a 301 redirect from the old URL to its replacement.",
    verify: "Click each link listed (or re-scan) and confirm it opens a working page.",
  },
  "slow-load": {
    action: "Compress and resize images (WebP/AVIF), lazy-load below-the-fold media, remove unused scripts and plugins, and use caching or a CDN.",
    verify: "Run PageSpeed Insights on the page and re-scan: load time should drop under 3–4 seconds.",
  },
  "reflow-320": {
    action: "Let wide elements shrink: use max-width: 100% on images and media, flexible grids, and allow long words/URLs to wrap. Tables and code can scroll inside their own box.",
    before: `.hero { width: 1200px; }\nimg { width: 800px; }`,
    after: `.hero { max-width: 1200px; width: 100%; }\nimg { max-width: 100%; height: auto; }\n.long-url { overflow-wrap: anywhere; }`,
    verify: "In Chrome, zoom to 400% on a 1280px window (or set DevTools to 320px wide). You should only scroll up and down. Re-scan to confirm.",
  },
  "text-spacing": {
    action: "Avoid fixed heights on boxes that contain text. Use min-height and padding instead, so the box grows with its content.",
    before: `.card-title { height: 48px; overflow: hidden; }`,
    after: `.card-title { min-height: 48px; }`,
    verify: "Apply the WCAG text-spacing bookmarklet (line-height 1.5, letter-spacing 0.12em, word-spacing 0.16em) and check no text is cut off. Re-scan to confirm.",
  },
  "audio-autoplay": {
    action: "Don't autoplay sound. If you must, start muted or provide a pause/mute control as the first thing on the page.",
    before: `<video src="intro.mp4" autoplay></video>`,
    after: `<video src="intro.mp4" autoplay muted playsinline controls></video>`,
    verify: "Load the page with sound on: nothing should play until you press play. Re-scan to confirm.",
  },
  "motion-autoplay": {
    action: "Add a visible pause button for background videos, or stop the loop after 5 seconds. Respect prefers-reduced-motion.",
    after: `@media (prefers-reduced-motion: reduce) { .bg-video { display: none; } }\n<button aria-pressed="false">Pause background video</button>`,
    verify: "Check there's a visible, keyboard-reachable control that pauses the video.",
  },
  "suspicious-alt": {
    action: "Describe what the image shows or does. If it's decorative, use alt=\"\" so screen readers skip it.",
    before: `<img src="team.jpg" alt="IMG_2041.jpg">`,
    after: `<img src="team.jpg" alt="Our five-person support team in the Rajkot office">`,
    verify: "Read each alt text without seeing the image: does it tell you what you'd miss?",
  },
  "new-window-link": {
    action: "Open links in the same tab where possible. Otherwise say so in the link text or an icon with hidden text.",
    before: `<a href="/brochure.pdf" target="_blank">Brochure</a>`,
    after: `<a href="/brochure.pdf" target="_blank">Brochure <span class="sr-only">(opens in a new tab)</span></a>`,
    verify: "Listen with a screen reader (VoiceOver: Cmd+F5): the link should announce that it opens a new tab.",
  },
  "small-text": {
    action: "Use at least 16px for body text and 12px for the smallest labels, in rem units so it scales with browser settings.",
    before: `.footer-note { font-size: 10px; }`,
    after: `.footer-note { font-size: 0.75rem; /* 12px */ }`,
    verify: "Check the smallest text on a phone at arm's length. Re-scan to confirm.",
  },
  "justified-text": {
    action: "Use left-aligned text for paragraphs.",
    before: `p { text-align: justify; }`,
    after: `p { text-align: left; }`,
    verify: "Check long paragraphs have an even right edge only where it's natural (ragged right).",
  },
  "skip-link-missing": {
    action: "Add a \"Skip to content\" link as the first focusable element. It can stay hidden until it receives focus.",
    after: `<a class="skip-link" href="#main">Skip to content</a>\n…\n<main id="main">`,
    verify: "Load the page and press Tab once: a \"Skip to content\" link should appear and jump to the main content.",
  },
  "no-next-step": {
    action: "Add one clear primary action that matches the page's purpose, e.g. \"Get a quote\" on a service page or \"Add to cart\" on a product page. Repeat it at the end of long pages.",
    before: `<section>…service details…</section>\n<!-- page ends -->`,
    after: `<section>…service details…</section>\n<a class="btn-primary" href="/contact?service=seo">Get a free SEO quote</a>`,
    verify: "Ask someone new to the site to find how to enquire from this page; time it. Then watch the button's clicks in analytics.",
  },
  "cta-below-fold": {
    action: "Place the main action in the first screen, usually in the hero next to the headline, and keep a contact/action link in the header.",
    verify: "Open the page on a phone and a laptop without scrolling: a clear action button should be visible. Re-scan to confirm.",
  },
  "long-form": {
    action: "Keep only the fields needed to reply (often name, email or phone, and message). Make the rest optional, or ask later in a follow-up or a second step.",
    before: `Name, Company, Job title, Email, Phone, Address, City, Budget, Timeline, Message`,
    after: `Name, Email or phone, How can we help?  (+ optional: Budget)`,
    verify: "Count the visible fields and test-submit the form on mobile. If you have analytics, compare form starts with submissions.",
  },
  "contact-hard-to-find": {
    action: "Put a \"Contact\" link in the main navigation, and show a clickable phone number (tel:) or email in the header or footer on every page.",
    after: `<header>…<a href="/contact">Contact</a> <a href="tel:+919999999999">+91 99999 99999</a></header>`,
    verify: "From the home page, find contact details in under 5 seconds on mobile and desktop. Re-scan to confirm.",
  },
  "conversion-far": {
    action: "Link directly to the contact, booking or purchase page from the home page and key service/product pages, ideally within 1–2 clicks.",
    verify: "Click from the home page to an enquiry, booking or checkout and count the steps. Re-scan to confirm.",
  },
  "cta-broken": {
    action: "Fix the link target or add a redirect, and test every primary button after each release.",
    verify: "Click each action button listed and confirm it opens a working page. Re-scan to confirm.",
  },
  "vague-links": {
    action: "Write link text that names the destination, e.g. \"Read our SEO case study\" instead of \"Read more\".",
    before: `<a href="/case-studies/seo">Read more</a>`,
    after: `<a href="/case-studies/seo">Read the SEO case study</a>`,
    verify: "Read only the links on the page: each should make sense on its own.",
  },
  "crowded-navigation": {
    action: "Group related items under clear headings, move secondary links to the footer, and keep the main paths (services, pricing, contact) prominent.",
    verify: "Ask a first-time visitor to find your main service and contact page from the menu; note any hesitation.",
  },
  "autocomplete-valid": {
    action: "Use a valid autocomplete token such as name, email, tel, street-address or postal-code.",
    before: `<input name="phone" autocomplete="phone-number">`,
    after: `<input name="phone" type="tel" autocomplete="tel">`,
    verify: "Re-scan, then check that the browser offers autofill on the form.",
  },
  "seo-title-missing": {
    action:
      "Give every page its own title of about 50–60 characters: what the page offers first, brand last. In WordPress, set it in your SEO plugin (Yoast, Rank Math); in Shopify, under the page's 'Search engine listing'.",
    before: `<head>\n  <!-- no title -->\n</head>`,
    after: `<head>\n  <title>Emergency Plumber in Rajkot, 24/7 | Brand Name</title>\n</head>`,
    verify: "Re-scan, then check the browser tab shows the new title. Google updates its results after it next crawls the page (days to weeks).",
  },
  "seo-title-length": {
    action: "Rewrite the title to roughly 50–60 characters, putting the most important words first.",
    before: `<title>Welcome to Our Company Website Where We Offer the Best Services in the Region | Brand</title>`,
    after: `<title>Accounting Services for Small Businesses | Brand</title>`,
    verify: "Re-scan and confirm the warning is gone.",
  },
  "seo-title-multiple": {
    action: "Keep one title: switch off the theme's title output or the plugin's, so only one remains.",
    verify: "View the page source (Ctrl+U) and search for <title>: there should be exactly one.",
  },
  "seo-description-missing": {
    action:
      "Write a unique description of about 120–155 characters for each page: what it offers and why to click. Set it in your SEO plugin or the platform's 'Search engine listing' settings.",
    before: `<head>\n  <title>Pricing | Brand</title>\n</head>`,
    after: `<head>\n  <title>Pricing | Brand</title>\n  <meta name="description" content="Simple monthly plans from ₹999. No setup fee, cancel any time. Compare plans and start a free 14-day trial.">\n</head>`,
    verify: "Re-scan. To check how Google might show it, paste the address into a SERP preview tool.",
  },
  "seo-description-length": {
    action: "Aim for 120–155 characters with the main benefit first.",
    verify: "Re-scan and confirm the warning is gone.",
  },
  "seo-description-multiple": {
    action: "Remove the duplicate: usually turn off the theme's description so only the SEO plugin's remains.",
    verify: "View the page source and search for name=\"description\": there should be exactly one.",
  },
  "seo-duplicate-title": {
    action: "Give each listed page its own title that describes that specific page.",
    verify: "Re-scan the whole site and confirm each page title is unique.",
  },
  "seo-duplicate-description": {
    action: "Write a specific description for each listed page, or remove the site-wide default so each page sets its own.",
    verify: "Re-scan the whole site and confirm each description is unique.",
  },
  "seo-noindex": {
    action:
      "If the page should be found in Google, remove 'noindex': in WordPress check Settings → Reading → 'Discourage search engines' and the page's SEO plugin settings. Also check the server or CDN isn't sending an X-Robots-Tag header.",
    before: `<meta name="robots" content="noindex, nofollow">`,
    after: `<!-- remove it, or: -->\n<meta name="robots" content="index, follow">`,
    verify: "Re-scan, then use Google Search Console's URL Inspection to request indexing.",
  },
  "seo-canonical-other-site": {
    action: "Point the canonical at this page's own public address (usually the page itself). Check for a leftover staging or old domain in the SEO plugin settings.",
    before: `<link rel="canonical" href="https://staging.example.com/pricing">`,
    after: `<link rel="canonical" href="https://www.example.com/pricing">`,
    verify: "Re-scan, and check URL Inspection in Search Console shows 'User-declared canonical' as this page.",
  },
  "seo-canonical-missing": {
    action: "Add a self-referencing canonical link to each page. Most SEO plugins do this automatically once switched on.",
    after: `<link rel="canonical" href="https://www.example.com/pricing">`,
    verify: "Re-scan and confirm each page has a canonical pointing to itself.",
  },
  "seo-link-text": {
    action: "Name the destination in the link, e.g. \"Read the Shopify Plus guide\". If the design needs short text, add hidden text inside the link; aria-label alone doesn't fix this check.",
    before: `<a href="/blog/shopify-plus">Read more</a>`,
    after: `<a href="/blog/shopify-plus">Read the Shopify Plus guide</a>`,
    verify: "Re-scan, or run PageSpeed Insights and check that \"Links have descriptive text\" passes.",
  },
  "seo-crawlable-links": {
    action: "Give every link a real address in href. If it only does something on the page (opens a menu, changes language), use a <button> instead.",
    before: `<a onclick="openPricing()">Pricing</a>`,
    after: `<a href="/pricing">Pricing</a>`,
    verify: "Right-click the link and choose \"Open in new tab\": the right page should open.",
  },
  "seo-robots-blocked": {
    action: "On a live site, remove the Disallow rule that matches this page from robots.txt. On a staging site, leave it as it is.",
    before: `User-agent: *\nDisallow: /`,
    after: `User-agent: *\nDisallow:`,
    verify: "Open /robots.txt on the site, then use URL Inspection in Google Search Console.",
  },
  "seo-robots-invalid": {
    action: "Correct the lines shown. If /robots.txt shows a web page instead of plain text, add a real robots.txt file.",
    after: `User-agent: *\nDisallow:\nSitemap: https://www.example.com/sitemap.xml`,
    verify: "Open /robots.txt in a browser: it should be plain text. Then re-scan.",
  },
  "seo-canonical-invalid": {
    action: "Use one canonical tag per page, with the page's own full address.",
    after: `<link rel="canonical" href="https://www.example.com/pricing">`,
    verify: "Re-scan and confirm the canonical is the page's own address.",
  },
  "seo-hreflang": {
    action: "Use a valid language code (en, en-GB, hi) and a full address in every hreflang tag.",
    after: `<link rel="alternate" hreflang="en-GB" href="https://www.example.com/uk/">`,
    verify: "Re-scan and confirm the finding is gone.",
  },
  "seo-image-alt": {
    action: "Add short alt text that describes each meaningful image. Use an empty alt (alt=\"\") for decoration.",
    before: `<img src="team.jpg">`,
    after: `<img src="team.jpg" alt="Our support team at the Rajkot office">`,
    verify: "Re-scan: this finding and the matching accessibility one should both be gone.",
  },
  "seo-social-missing": {
    action: "Add Open Graph tags with a title and a 1200×630 image. SEO plugins (Yoast, Rank Math) and Shopify themes have a 'Social' section for this.",
    after: `<meta property="og:title" content="Pricing | Brand">\n<meta property="og:image" content="https://www.example.com/share/pricing.jpg">`,
    verify: "Paste the address into LinkedIn's Post Inspector or Facebook's Sharing Debugger and check the preview.",
  },
};

const BY_CATEGORY: Record<IssueCategory, Fix> = {
  images: RULES["image-alt"],
  contrast: RULES["color-contrast"],
  headings: RULES["heading-order"],
  forms: RULES["label"],
  keyboard: {
    action: "Make sure every interactive element can be reached with Tab and used with Enter or Space, in a logical order.",
    verify: "Unplug the mouse and complete the page's main task using only the keyboard.",
  },
  aria: {
    action:
      "Fix or remove the invalid ARIA. Prefer native HTML elements (button, a, input) that have the right behaviour built in.",
    before: `<div role="button" aria-expanded="yes">Menu</div>`,
    after: `<button type="button" aria-expanded="false" aria-controls="menu">Menu</button>`,
    verify: "Re-scan the page, then use a screen reader to confirm the control's role, name and state are announced correctly.",
  },
  semantics: {
    action: "Correct the HTML of the marked elements so it matches what they are. The evidence for this finding shows the exact code.",
    verify: "Re-scan the page and confirm the rule no longer appears.",
  },
  language: RULES["html-has-lang"],
  "links-buttons": RULES["link-name"],
  focus: RULES["focus-visible"],
  https: RULES["no-https"],
  headers: RULES["missing-csp"],
  cookies: RULES["insecure-cookies"],
  libraries: RULES["vulnerable-library"],
  "forms-security": RULES["insecure-form"],
  "info-leak": RULES["version-disclosure"],
  "js-errors": RULES["js-crash"],
  "broken-resources": RULES["broken-resources"],
  "broken-links": RULES["broken-links"],
  performance: RULES["slow-load"],
  reflow: RULES["reflow-320"],
  media: RULES["audio-autoplay"],
  cta: RULES["cta-below-fold"],
  "next-step": RULES["no-next-step"],
  "forms-journey": RULES["long-form"],
  contact: RULES["contact-hard-to-find"],
  navigation: RULES["vague-links"],
  "page-titles": RULES["seo-title-missing"],
  "meta-descriptions": RULES["seo-description-missing"],
  indexing: RULES["seo-noindex"],
  "seo-links": RULES["seo-link-text"],
  "seo-images": RULES["seo-image-alt"],
  "social-sharing": RULES["seo-social-missing"],
};

export const fixFor = (ruleId: string, category: IssueCategory): Fix => RULES[ruleId] ?? BY_CATEGORY[category];

/** The fixes for these findings by rule, or undefined when the person isn't signed in as the team. */
export async function teamFixes(issues: Issue[]): Promise<Record<string, Fix> | undefined> {
  if (!(await isAdmin())) return undefined;
  return Object.fromEntries(issues.map((i) => [i.ruleId, fixFor(i.ruleId, i.category)]));
}
