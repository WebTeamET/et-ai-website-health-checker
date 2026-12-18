// Element report: every accessibility result for a page, sorted into six groups
// so people can see at a glance what is wrong, what to check and what is done well.
//   • Errors, Good practice, Structure, ARIA: counted by scanner/element-facts.ts,
//     one item type per published industry-standard rule (no extra rules).
//   • Contrast: confirmed colour-contrast failures from axe-core.
// Everything comes from the real scan of the page; nothing is estimated.
import type { IssueNode, PageResult } from "./types";

export type ElementGroup = "error" | "contrast" | "alert" | "feature" | "structure" | "aria";

export const ELEMENT_GROUPS: { id: ElementGroup; label: string; hint: string }[] = [
  { id: "error", label: "Errors", hint: "Failures that stop some people using the page. Fix these first." },
  { id: "contrast", label: "Contrast", hint: "Text that is too faint against its background to read easily." },
  { id: "alert", label: "Warnings", hint: "Likely problems. Someone should look at each one and decide." },
  { id: "feature", label: "Good practice", hint: "Things already helping visitors. Check they are done well." },
  { id: "structure", label: "Structure", hint: "Headings, lists and page regions that help people find their way." },
  { id: "aria", label: "ARIA", hint: "Extra information for screen readers. Wrong ARIA is worse than none, so check it." },
];

/** One item the scanner counted on a page (see scanner/element-facts.ts). */
export interface ElementFact {
  count: number;
  /** A few examples, so people can find the element. */
  samples?: IssueNode[];
}
/** Keyed by a ELEMENT_ITEMS key. */
export type ElementFacts = Record<string, ElementFact>;

/** Labels for the items the scanner counts itself, in display order. */
export const ELEMENT_ITEMS: Record<string, { category: ElementGroup; label: string; help: string }> = {
  // ---- Errors ----
  alt_missing: { category: "error", label: "Missing alternative text", help: "An image has no alt attribute, so screen readers can't say what it shows." },
  alt_link_missing: { category: "error", label: "Linked image missing alternative text", help: "A link's only content is an image with no alt text, so the link has no name." },
  alt_spacer_missing: { category: "error", label: "Spacer image missing alternative text", help: "A tiny layout image has no alt attribute. Give it alt=\"\" so it is skipped." },
  alt_input_missing: { category: "error", label: "Image button missing alternative text", help: "An image used as a button has no alt text, so the button has no name." },
  alt_area_missing: { category: "error", label: "Image map area missing alternative text", help: "A clickable area of an image map has no alt text." },
  alt_map_missing: { category: "error", label: "Image map missing alternative text", help: "An image map has no alt attribute." },
  longdesc_invalid: { category: "error", label: "Invalid longdesc", help: "The longdesc attribute is empty or doesn't point to a description page." },
  label_missing: { category: "error", label: "Missing form label", help: "A form field has no label, so people don't know what to type." },
  label_empty: { category: "error", label: "Empty form label", help: "A form field's label has no text." },
  label_multiple: { category: "error", label: "Multiple form labels", help: "A form field has more than one label." },
  aria_reference_broken: { category: "error", label: "Broken ARIA reference", help: "aria-labelledby or aria-describedby points to an id that doesn't exist." },
  aria_menu_broken: { category: "error", label: "Broken ARIA menu", help: "An element marked as a menu has no menu items." },
  title_invalid: { category: "error", label: "Missing or uninformative page title", help: "The page title is missing, empty or says “untitled”." },
  language_missing: { category: "error", label: "Language missing or invalid", help: "The page language isn't set, or a language code is invalid." },
  meta_refresh: { category: "error", label: "Page refreshes or redirects", help: "The page reloads or redirects by itself, which can interrupt readers." },
  heading_empty: { category: "error", label: "Empty heading", help: "A heading has no text." },
  button_empty: { category: "error", label: "Empty button", help: "A button has no text, so screen readers can't say what it does." },
  link_empty: { category: "error", label: "Empty link", help: "A link has no text, so screen readers can't say where it goes." },
  link_skip_broken: { category: "error", label: "Broken skip link", help: "A “skip to content” link is hidden or points to nothing." },
  th_empty: { category: "error", label: "Empty table header", help: "A table header cell has no text." },
  blink: { category: "error", label: "Blinking content", help: "Blinking text is distracting and can be hard to read." },
  marquee: { category: "error", label: "Marquee", help: "Scrolling marquee text is hard to read and can't be paused." },

  // ---- Warnings (collected, not shown in the report for now) ----
  redundant_link: { category: "alert", label: "Redundant link", help: "Two links next to each other go to the same page." },
  alt_long: { category: "alert", label: "Long alternative text", help: "Alt text over 100 characters." },
  label_orphaned: { category: "alert", label: "Orphaned form label", help: "A label isn't connected to any field." },
  noscript: { category: "alert", label: "Noscript element", help: "Content inside <noscript>." },
  heading_missing: { category: "alert", label: "No heading structure", help: "The page has no headings." },
  region_missing: { category: "alert", label: "No page regions", help: "No header, navigation, main or footer regions." },

  // ---- Good practice ----
  alt: { category: "feature", label: "Alternative text", help: "Images with alt text." },
  alt_null: { category: "feature", label: "Null or empty alternative text", help: "Images marked as decorative (alt=\"\"). Check they really are decorative." },
  alt_spacer: { category: "feature", label: "Null or empty alternative text on spacer", help: "Tiny layout images correctly marked as decorative." },
  alt_link: { category: "feature", label: "Linked image with alternative text", help: "Image links whose alt text names the link." },
  alt_input: { category: "feature", label: "Image button with alternative text", help: "Image buttons with alt text." },
  alt_map: { category: "feature", label: "Image map with alternative text", help: "Image maps with alt text." },
  alt_area: { category: "feature", label: "Image map area with alternative text", help: "Image map areas with alt text." },
  figure: { category: "feature", label: "Figure", help: "Images or charts wrapped in <figure>." },
  label: { category: "feature", label: "Form label", help: "Form fields with a connected label." },
  fieldset: { category: "feature", label: "Fieldset", help: "Groups of form fields in a <fieldset>." },
  link_skip: { category: "feature", label: "Skip link", help: "A link that jumps past the menu to the main content." },
  link_skip_target: { category: "feature", label: "Skip link target", help: "Where the skip link lands." },
  lang: { category: "feature", label: "Language", help: "The page or a part of it has a valid language set." },

  // ---- Structure ----
  h1: { category: "structure", label: "Heading level 1", help: "<h1> headings." },
  h2: { category: "structure", label: "Heading level 2", help: "<h2> headings." },
  h3: { category: "structure", label: "Heading level 3", help: "<h3> headings." },
  h4: { category: "structure", label: "Heading level 4", help: "<h4> headings." },
  h5: { category: "structure", label: "Heading level 5", help: "<h5> headings." },
  h6: { category: "structure", label: "Heading level 6", help: "<h6> headings." },
  ol: { category: "structure", label: "Ordered list", help: "<ol> lists." },
  ul: { category: "structure", label: "Unordered list", help: "<ul> lists." },
  dl: { category: "structure", label: "Definition/description list", help: "<dl> lists." },
  header: { category: "structure", label: "Header", help: "Page or section headers." },
  nav: { category: "structure", label: "Navigation", help: "Menus marked up as navigation." },
  search: { category: "structure", label: "Search", help: "Search regions." },
  main: { category: "structure", label: "Main content", help: "The main content region." },
  aside: { category: "structure", label: "Aside", help: "Complementary content." },
  footer: { category: "structure", label: "Footer", help: "Page or section footers." },
  region: { category: "structure", label: "Generic region", help: "Labelled regions (role=\"region\")." },
  table_data: { category: "structure", label: "Data table", help: "Tables with header cells." },
  table_caption: { category: "structure", label: "Table caption", help: "Tables with a <caption>." },
  th: { category: "structure", label: "Table header cell", help: "<th> cells without a scope." },
  th_col: { category: "structure", label: "Column header cell", help: "<th scope=\"col\"> cells." },
  th_row: { category: "structure", label: "Row header cell", help: "<th scope=\"row\"> cells." },
  iframe: { category: "structure", label: "Inline frame", help: "Embedded <iframe> content." },

  // ---- ARIA ----
  aria: { category: "aria", label: "ARIA", help: "Elements with an ARIA role, state or property." },
  aria_label: { category: "aria", label: "ARIA label", help: "aria-label or aria-labelledby gives an element its name." },
  aria_describedby: { category: "aria", label: "ARIA description", help: "aria-describedby adds a description." },
  aria_live_region: { category: "aria", label: "ARIA alert or live region", help: "Regions that announce updates." },
  aria_menu: { category: "aria", label: "ARIA menu", help: "Elements marked as a menu or menu bar." },
  aria_button: { category: "aria", label: "ARIA button", help: "Non-button elements given role=\"button\". Check they work with the keyboard." },
  aria_expanded: { category: "aria", label: "ARIA expanded", help: "aria-expanded on menus, accordions and toggles." },
  aria_haspopup: { category: "aria", label: "ARIA popup", help: "aria-haspopup on menu or dialog triggers." },
  aria_tabindex: { category: "aria", label: "ARIA tabindex", help: "tabindex of 0 or less." },
  aria_hidden: { category: "aria", label: "ARIA hidden", help: "aria-hidden=\"true\" hides content from screen readers. Check nothing important is hidden." },
};

/** Older scans (before element counts existed): the axe rules that match an error type above. */
const LEGACY_ERRORS: Record<string, string> = {
  "image-alt": "alt_missing",
  "input-image-alt": "alt_input_missing",
  "area-alt": "alt_area_missing",
  label: "label_missing",
  "select-name": "label_missing",
  "form-field-multiple-labels": "label_multiple",
  "document-title": "title_invalid",
  "html-has-lang": "language_missing",
  "html-lang-valid": "language_missing",
  "valid-lang": "language_missing",
  "meta-refresh": "meta_refresh",
  "empty-heading": "heading_empty",
  "button-name": "button_empty",
  "input-button-name": "button_empty",
  "link-name": "link_empty",
  "empty-table-header": "th_empty",
  marquee: "marquee",
  blink: "blink",
};

export interface ElementRow {
  key: string;
  category: ElementGroup;
  label: string;
  help: string;
  count: number;
  /** Which pages it appears on, with example elements found there. */
  pages: { url: string; count: number; nodes: IssueNode[] }[];
}

export interface ElementReport {
  totals: Record<ElementGroup, number>;
  rows: ElementRow[];
  /** False for scans made before the scanner counted elements. */
  hasFacts: boolean;
}

/** Builds the Element report for one page or for all pages together. */
export function buildElementReport(pages: PageResult[]): ElementReport {
  const rows = new Map<string, ElementRow>();
  const add = (key: string, url: string, count: number, nodes: IssueNode[]) => {
    const item = ELEMENT_ITEMS[key];
    if (!item || count <= 0) return;
    let row = rows.get(key);
    if (!row) rows.set(key, (row = { key, category: item.category, label: item.label, help: item.help, count: 0, pages: [] }));
    row.count += count;
    row.pages.push({ url, count, nodes });
  };

  for (const page of pages) {
    if (page.elementFacts) {
      for (const [key, fact] of Object.entries(page.elementFacts)) add(key, page.url, fact.count, fact.samples ?? []);
    } else {
      // Older scan: errors from the matching axe rules only.
      for (const i of page.issues) if (i.source === "automated" && LEGACY_ERRORS[i.ruleId]) add(LEGACY_ERRORS[i.ruleId], page.url, i.total ?? i.nodes.length, i.nodes);
    }
    // Contrast: confirmed failures only ("can't tell" results are left out, as they can't be counted reliably).
    for (const i of page.issues) {
      if (i.ruleId !== "color-contrast" || i.source === "needs-review") continue;
      const key = "contrast";
      let row = rows.get(key);
      if (!row) rows.set(key, (row = { key, category: "contrast", label: "Very low contrast", help: "Text is too faint against its background (below 4.5:1, or 3:1 for large text).", count: 0, pages: [] }));
      const n = i.total ?? i.nodes.length;
      row.count += n;
      row.pages.push({ url: page.url, count: n, nodes: i.nodes });
    }
  }

  const totals = { error: 0, contrast: 0, alert: 0, feature: 0, structure: 0, aria: 0 } as Record<ElementGroup, number>;
  for (const r of rows.values()) totals[r.category] += r.count;

  // Errors: most first. Everything else: list order (headings h1→h6 and so on).
  const order = Object.keys(ELEMENT_ITEMS);
  const sorted = [...rows.values()].sort((a, b) => {
    const c = ELEMENT_GROUPS.findIndex((x) => x.id === a.category) - ELEMENT_GROUPS.findIndex((x) => x.id === b.category);
    if (c) return c;
    if (a.category === "error") return b.count - a.count;
    return order.indexOf(a.key) - order.indexOf(b.key);
  });

  return { totals, rows: sorted, hasFacts: pages.some((p) => p.elementFacts) };
}
