// Plain-language reason for each finding: who it affects and what it costs. Safe for visitors.
// How to fix it is in fixes.ts, which is for the team only: never import that file here or in
// a client component, or the text ends up in every visitor's browser.
import type { IssueCategory } from "./types";

export interface Guidance {
  /** Who is affected and what it costs the business. */
  consequence: string;
}

const RULES: Record<string, Guidance> = {
  "label-content-name-mismatch": {
    consequence:
      "The hidden name of a button or link differs from the words people see. Someone using voice control says what they see (\"click Read more\") and nothing happens.",
  },
  list: {
    consequence: "Screen readers can't announce the list properly, such as how many items it has, so menus and lists are harder to follow.",
  },
  "image-alt": {
    consequence:
      "Screen reader users hear the file name or nothing at all, so product photos, diagrams and image links lose their meaning. Search engines also lose image context.",
  },
  "color-contrast": {
    consequence:
      "People with low vision, colour blindness or a phone in bright sunlight can't read this text. That's roughly 1 in 12 men for colour blindness alone.",
  },
  "html-has-lang": {
    consequence:
      "Screen readers guess the language and may read English with the wrong accent or pronunciation, making the whole page hard to follow. Translation tools also guess wrongly.",
  },
  "html-lang-valid": {
    consequence: "An invalid language code is ignored, so screen readers fall back to guessing the language.",
  },
  label: {
    consequence:
      "Screen reader users hear \"edit text\" with no idea what to type, so they can't complete enquiry, sign-up or checkout forms. Lost form completions mean lost leads and sales.",
  },
  "select-name": {
    consequence: "Screen reader users can't tell what a dropdown is for (size? country? quantity?), which blocks form completion.",
  },
  "link-name": {
    consequence:
      "Links with no text (often icon or image links) are announced only as \"link\". Screen reader users can't tell where they go, so navigation and calls-to-action are missed.",
  },
  "button-name": {
    consequence:
      "Buttons with no accessible name are announced as just \"button\". Users can't tell which one opens the menu, closes a dialog or adds to cart.",
  },
  "heading-order": {
    consequence:
      "Screen reader users navigate by headings like a table of contents. Skipped levels (h2 → h4) make the structure confusing and sections easy to miss.",
  },
  "page-has-heading-one": {
    consequence: "Without an h1, screen reader users can't jump to the main content or quickly confirm which page they're on. It also weakens SEO signals.",
  },
  "empty-heading": {
    consequence: "Empty headings are announced as blank stops in the page outline, which confuses screen reader navigation.",
  },
  region: {
    consequence:
      "Content outside landmarks (header, nav, main, footer) is harder to reach for screen reader users who jump between page regions.",
  },
  "landmark-one-main": {
    consequence: "With no <main> landmark, keyboard and screen reader users can't skip straight past the header to the content.",
  },
  "target-size": {
    consequence:
      "Small, tightly packed tap targets cause mis-taps for people with tremors, larger fingers or anyone on a phone. It's a common source of mobile frustration.",
  },
  "focus-visible": {
    consequence:
      "Keyboard users can't see where they are on the page, so they get lost in menus and forms. This affects people with motor impairments and many power users.",
  },
  "keyboard-trap": {
    consequence: "Keyboard users get stuck and can't reach the rest of the page. For them the site is unusable past this point.",
  },
  "scrollable-region-focusable": {
    consequence: "Keyboard users can't scroll this area, so content inside it (tables, code, carousels) is unreachable.",
  },
  "nested-interactive": {
    consequence: "A control inside another control (a button inside a link) confuses screen readers and keyboard users, and one of them may be unreachable.",
  },
  "document-title": {
    consequence: "Without a page title, screen reader users and anyone with many tabs open can't tell pages apart. It also hurts search results.",
  },
  "meta-viewport": {
    consequence: "Disabling zoom stops people with low vision from enlarging text on mobile.",
  },
  "link-in-text-block": {
    consequence: "Links that differ from body text only by colour are invisible to many colour-blind users.",
  },
  "frame-title": {
    consequence: "Embedded content (maps, videos, forms) is announced only as \"frame\", so users don't know what it contains.",
  },
  // ---------------- Security ----------------
  "no-https": {
    consequence: "Browsers mark the page \"Not secure\". Logins, form entries and cookies can be read on public Wi-Fi, and Google ranks HTTPS pages higher.",
  },
  "no-https-redirect": {
    consequence: "People who type the address without https:// (most people) stay on the insecure version.",
  },
  "certificate-expiring": {
    consequence: "When the certificate expires, every visitor gets a full-page browser warning, and sales and enquiries stop.",
  },
  "mixed-content": {
    consequence: "Browsers block insecure scripts (breaking features) and show a broken padlock, which reduces trust at checkout.",
  },
  "missing-hsts": {
    consequence: "A visitor on public Wi-Fi can be silently downgraded to an insecure connection before your redirect kicks in.",
  },
  "missing-csp": {
    consequence: "If a plugin or third-party script is compromised, injected code can steal form data or card details (\"Magecart\" attacks).",
  },
  "missing-clickjacking-protection": {
    consequence: "Attackers can load your page invisibly inside theirs and trick users into clicking \"Pay\", \"Delete\" or \"Allow\".",
  },
  "missing-nosniff": {
    consequence: "Browsers may treat an uploaded or mislabeled file as a script, which opens the door to injection.",
  },
  "missing-referrer-policy": {
    consequence: "Full URLs, which may include search terms, order IDs or reset tokens, are shared with every external site and tracker you link to.",
  },
  "version-disclosure": {
    consequence: "Bots match exact version numbers against vulnerability databases, so your site becomes an easy target as soon as a bug is published.",
  },
  "insecure-cookies": {
    consequence: "Login or session cookies without HttpOnly can be stolen by any injected script, letting an attacker log in as your user.",
  },
  "vulnerable-library": {
    consequence: "Published exploits exist for these versions. Automated attack tools look for them specifically.",
  },
  "cms-version-exposed": {
    consequence: "Bots scan for exact CMS versions to target known exploits.",
  },
  "insecure-form": {
    consequence: "Passwords and personal details typed into this form travel unencrypted and can be captured. Browsers also show warnings.",
  },

  // ---------------- Critical errors ----------------
  "js-crash": {
    consequence: "When a script crashes, everything after it in that script stops: menus, sliders, add-to-cart, forms or analytics may silently fail.",
  },
  "console-errors": {
    consequence: "Console errors often mean a broken integration (chat, maps, payments, tracking) that nobody notices until customers complain.",
  },
  "broken-resources": {
    consequence: "Missing scripts or styles break layout and features; missing images look unprofessional and waste bandwidth on error pages.",
  },
  "broken-links": {
    consequence: "Visitors hit error pages and leave. Search engines see dead links as a sign of a poorly maintained site.",
  },
  "slow-load": {
    consequence: "Every extra second of load time costs conversions; over half of mobile visitors leave after 3 seconds.",
  },
  // ---------------- Extra accessibility checks ----------------
  "reflow-320": {
    consequence: "People who zoom in (common for low vision) have to scroll sideways on every line, which makes reading slow and tiring. This fails WCAG 1.4.10.",
  },
  "text-spacing": {
    consequence: "Visitors who widen spacing to read more easily lose part of the text. This fails WCAG 1.4.12.",
  },
  "audio-autoplay": {
    consequence: "Sound starting on its own drowns out screen readers, so blind visitors can't hear the page. This fails WCAG 1.4.2.",
  },
  "motion-autoplay": {
    consequence: "Constant movement distracts people with attention disorders and can make people with vestibular conditions feel ill (WCAG 2.2.2).",
  },
  "suspicious-alt": {
    consequence: "Screen readers read out the file name or a generic word like \"image\", which tells blind visitors nothing.",
  },
  "new-window-link": {
    consequence: "A new tab opens with no warning. Screen-reader and keyboard users lose their place and the Back button stops working.",
  },
  "small-text": {
    consequence: "Text under 12px is hard to read for many visitors, especially on phones and for older users.",
  },
  "justified-text": {
    consequence: "Justified text creates uneven gaps (\"rivers\") between words, which makes reading harder for people with dyslexia.",
  },
  "skip-link-missing": {
    consequence: "Keyboard users press Tab through every menu item on every page before they reach the content.",
  },
  // ---------------- Business journey (observed concerns) ----------------
  "no-next-step": {
    consequence: "Visitors who are ready to act have to hunt for the next step. Some will give up or go back to search results. (Observed concern: confirm with analytics.)",
  },
  "cta-below-fold": {
    consequence: "Visitors who don't scroll never see a way to act. On mobile the first screen is especially small. (Observed concern: confirm with scroll-depth data.)",
  },
  "long-form": {
    consequence: "Each extra field gives people another reason to stop. Long forms are one of the most common places enquiries are abandoned. (Observed concern.)",
  },
  "contact-hard-to-find": {
    consequence: "Visitors looking for a phone number, email or contact page may not find one quickly and leave for a competitor. (Observed concern.)",
  },
  "conversion-far": {
    consequence: "The more clicks between landing and enquiring, the more chances visitors drop off. (Observed concern, based on the pages we scanned.)",
  },
  "cta-broken": {
    consequence: "Visitors who click the main action land on an error page, the worst possible moment to lose them.",
  },
  "vague-links": {
    consequence: "\"Read more\" and \"Click here\" don't tell visitors (or screen readers) where they lead, so people skip them.",
  },
  "crowded-navigation": {
    consequence: "Too many menu choices slow decisions and bury the paths that lead to enquiries.",
  },
  "autocomplete-valid": {
    consequence: "Browsers and password managers can't autofill the field, which slows down everyone and especially people with motor or memory impairments.",
  },

  // ---- Search (SEO)
  "seo-title-missing": {
    consequence:
      "The title is the clickable headline in Google results and the text on the browser tab. Without it, Google invents one, and fewer people click.",
  },
  "seo-title-length": {
    consequence: "Titles over about 60 characters are cut off in Google with '…', often hiding the brand or the key offer.",
  },
  "seo-title-multiple": {
    consequence: "Two title tags usually means a theme and a plugin both add one. Google uses the first, which may not be the one you wrote.",
  },
  "seo-description-missing": {
    consequence:
      "The meta description is your sales pitch under the link in Google results. Without one, Google shows a random piece of page text, which often doesn't persuade people to click.",
  },
  "seo-description-length": {
    consequence: "Descriptions over about 160 characters get cut off; very short ones waste space that could persuade people to click.",
  },
  "seo-description-multiple": {
    consequence: "With two descriptions, search engines may pick either, so the one you wrote might not be used.",
  },
  "seo-duplicate-title": {
    consequence: "When several pages share a title, Google can't tell which one to show and may show the wrong page, or none.",
  },
  "seo-duplicate-description": {
    consequence: "A description repeated across pages is usually a theme default. Google tends to ignore it and pick its own text.",
  },
  "seo-noindex": {
    consequence:
      "'noindex' removes the page from Google entirely. Correct for thank-you or login pages, but a costly mistake on a real page, often left over from a staging site.",
  },
  "seo-canonical-other-site": {
    consequence: "The canonical tag tells Google which address is the original. Pointing at another domain asks Google to list that domain instead of this page.",
  },
  "seo-canonical-missing": {
    consequence: "Without a canonical tag, copies of the address (with tracking codes, http/https, www or a trailing slash) can split ranking strength.",
  },
  "seo-link-text": {
    consequence: "\"Read more\" doesn't tell Google or visitors what the linked page is about, so that page gets less help in search. PageSpeed Insights reports this too.",
  },
  "seo-crawlable-links": {
    consequence: "Google finds pages by following links. Links without a real address are dead ends for it.",
  },
  "seo-robots-blocked": {
    consequence: "Search engines are told not to open this page, so it's unlikely to bring visitors from search.",
  },
  "seo-robots-invalid": {
    consequence: "Search engines may ignore the broken lines, so pages could be opened or hidden by mistake.",
  },
  "seo-canonical-invalid": {
    consequence: "Google may ignore the tag, or treat this page as a copy of another and leave it out of search.",
  },
  "seo-hreflang": {
    consequence: "Visitors can land on the wrong language or country version of the page.",
  },
  "seo-image-alt": {
    consequence: "Google can't tell what these images show, so they're less likely to appear in image search.",
  },
  "seo-social-missing": {
    consequence: "Links shared on WhatsApp, LinkedIn or Facebook show no proper title or image, so fewer people click them.",
  },
};

const BY_CATEGORY: Record<IssueCategory, Guidance> = {
  images: RULES["image-alt"],
  contrast: RULES["color-contrast"],
  headings: RULES["heading-order"],
  forms: RULES["label"],
  keyboard: {
    consequence: "Keyboard and switch users may be unable to reach or operate this part of the page.",
  },
  aria: {
    consequence:
      "Incorrect ARIA tells screen readers the wrong thing about a control (its role, name or state), which is often worse than no ARIA at all.",
  },
  semantics: {
    consequence: "Incorrect HTML structure makes the page harder to understand and navigate with assistive technology.",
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

export function guidanceFor(ruleId: string, category: IssueCategory): Guidance {
  return RULES[ruleId] ?? BY_CATEGORY[category];
}

// Everyday wording for the short report. The full report keeps the official rule names,
// so developers can look them up. Rules not listed here already have a plain title.
const PLAIN_TITLES: Record<string, string> = {
  "label-content-name-mismatch": "Some buttons and links don't work with voice control",
  "target-size": "Some buttons and links are too small to tap",
  "frame-title": "Embedded content (video, map or form) has no name",
  list: "Some lists are built incorrectly",
  listitem: "Some lists are built incorrectly",
  "scrollable-region-focusable": "A scrolling area can't be used with a keyboard",
  "image-alt": "Images have no description",
  "link-name": "Some links have no text",
  "button-name": "Some buttons have no text",
  "html-has-lang": "The page language is not set",
  "html-lang-valid": "The page language is set incorrectly",
  "document-title": "The page has no title",
  "select-name": "A dropdown has no label",
  label: "Form fields have no label",
  "autocomplete-valid": "Form fields can't be filled in automatically",
  "nested-interactive": "A button or link sits inside another one",
  "meta-viewport": "Visitors can't zoom in on their phone",
  "aria-allowed-attr": "Screen readers get wrong information about some items",
  "aria-prohibited-attr": "Screen readers get wrong information about some items",
  "aria-required-attr": "Screen readers get incomplete information about some items",
  "missing-csp": "No protection against injected scripts (CSP)",
  "missing-hsts": "Secure connection (HTTPS) is not enforced",
  "missing-nosniff": "A basic browser security setting is missing (nosniff)",
  "missing-referrer-policy": "Page addresses may be shared with other sites (no Referrer-Policy)",
  "console-errors": "Errors are happening behind the scenes",
  "seo-link-text": "Links don't say where they lead",
  "seo-crawlable-links": "Google can't follow some links",
  // warnings and manual checks
  "color-contrast": "Some text is hard to read (low contrast)",
  region: "Some content sits outside the page's main sections",
  "landmark-one-main": "The main content area is not marked",
  "landmark-unique": "Page sections have the same name",
  "landmark-no-duplicate-contentinfo": "The page has more than one footer",
  "landmark-contentinfo-is-top-level": "The footer is in the wrong place in the code",
  "heading-order": "Headings skip a level",
  "page-has-heading-one": "The page has no main heading",
  "empty-heading": "A heading is empty",
  "image-redundant-alt": "Image descriptions repeat the text beside them",
  "video-caption": "Videos may have no captions",
  "aria-allowed-role": "Some items are described wrongly to screen readers",
  "aria-valid-attr-value": "Screen readers may get wrong information about some items",
  "aria-dialog-name": "A pop-up has no name",
  "th-has-data-cells": "A table heading has no matching data",
  "empty-table-header": "A table heading is empty",
  "link-in-text-block": "Links look the same as normal text",
  "frame-title-unique": "Embedded items share the same name",
  bypass: "Keyboard users can't skip the menu",
  "label-title-only": "A form field has no visible label",
};

export function plainTitle(ruleId: string, title: string): string {
  return PLAIN_TITLES[ruleId] ?? title;
}
