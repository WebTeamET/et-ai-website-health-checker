// Counts page elements for the Element report: errors, good practices, page
// structure and ARIA, plus warnings (kept for later; not shown now).
// Each rule follows the published definition of the matching industry-standard
// check, so totals line up with what accessibility tools report for the same page.
// Read-only: nothing on the page changes.
// Keys must match ELEMENT_ITEMS in src/lib/element-report.ts.
import type { Page } from "playwright";
import type { ElementFacts } from "../src/lib/element-report";

const SAMPLES = 10;

export async function collectElementFacts(page: Page): Promise<ElementFacts> {
  return page.evaluate((max) => {
    const out: Record<string, { count: number; samples: { target: string; html: string }[] }> = {};

    // Short, readable selector: #id or up to 4 levels of tag:nth-of-type.
    const sel = (el: Element): string => {
      if (el.id) return `#${CSS.escape(el.id)}`;
      const parts: string[] = [];
      let n: Element | null = el;
      while (n && n !== document.body && n !== document.documentElement && parts.length < 4) {
        const p: Element | null = n.parentElement;
        const same = p ? Array.from(p.children).filter((c) => c.tagName === n!.tagName) : [];
        parts.unshift(n.tagName.toLowerCase() + (same.length > 1 ? `:nth-of-type(${same.indexOf(n) + 1})` : ""));
        n = p;
      }
      return parts.join(" > ") || el.tagName.toLowerCase();
    };
    // Opening tag only, so samples stay small.
    const tag = (el: Element) => {
      const h = el.outerHTML.replace(/\s+/g, " ");
      const open = h.slice(0, h.indexOf(">") + 1);
      return open.length > 200 ? `${open.slice(0, 200)}…` : open;
    };
    const add = (key: string, els: Element[]) => {
      if (!els.length) return;
      out[key] = { count: els.length, samples: els.slice(0, max).map((el) => ({ target: sel(el), html: tag(el) })) };
    };
    const all = (q: string) => Array.from(document.querySelectorAll(q));
    const text = (el: Element) => (el.textContent ?? "").replace(/\s+/g, " ").trim();
    const altOf = (el: Element) => (el.getAttribute("alt") ?? "").trim();
    /** Text, an image with alt text, or an ARIA/title name: anything a screen reader can announce. */
    const hasName = (el: Element) =>
      !!text(el) ||
      Array.from(el.querySelectorAll("img[alt], input[type=image][alt]")).some((i) => altOf(i)) ||
      !!(el.getAttribute("aria-label") ?? "").trim() ||
      !!(el.getAttribute("aria-labelledby") ?? "").trim() ||
      !!(el.getAttribute("title") ?? "").trim();
    const hidden = (el: Element) => {
      const s = getComputedStyle(el);
      return s.display === "none" || s.visibility === "hidden";
    };
    const exists = (id: string) => !!id && (!!document.getElementById(id) || !!document.querySelector(`a[name="${CSS.escape(id)}"]`));
    const LANG = /^[a-z]{2,3}(-[a-z0-9]{1,8})*$/i;
    const SPACER = /spacer|space\.|blank\./i;

    const imgs = all("img") as HTMLImageElement[];
    const noAlt = imgs.filter((i) => !i.hasAttribute("alt") && !i.getAttribute("aria-label") && !i.getAttribute("aria-labelledby"));
    // Spacer = tiny by its width/height attributes, its real (loaded) size, or its file name.
    // Not by rendered size: lazy images that haven't loaded yet are 0 px wide.
    const tiny = (v: string | null) => v !== null && v.trim() !== "" && parseFloat(v) <= 3;
    const isSpacer = (i: HTMLImageElement) =>
      tiny(i.getAttribute("width")) ||
      tiny(i.getAttribute("height")) ||
      (i.complete && i.naturalWidth > 0 && (i.naturalWidth <= 3 || i.naturalHeight <= 3)) ||
      SPACER.test(i.getAttribute("src") ?? "");
    // The image is the link's only content.
    const onlyInLink = (i: Element) => {
      const a = i.closest("a[href]");
      return !!a && !text(a) && !a.getAttribute("aria-label");
    };

    // ---------------- Errors ----------------
    add("alt_missing", noAlt.filter((i) => !onlyInLink(i) && !isSpacer(i) && !i.hasAttribute("usemap")));
    add("alt_link_missing", noAlt.filter((i) => onlyInLink(i)));
    add("alt_spacer_missing", noAlt.filter((i) => !onlyInLink(i) && isSpacer(i)));
    add("alt_input_missing", all("input[type=image]").filter((i) => !altOf(i)));
    add("alt_area_missing", all("area").filter((a) => !altOf(a)));
    add("alt_map_missing", noAlt.filter((i) => i.hasAttribute("usemap")));
    add(
      "longdesc_invalid",
      all("[longdesc]").filter((el) => {
        const v = (el.getAttribute("longdesc") ?? "").trim();
        return !v || /\s/.test(v) || /\.(jpe?g|gif|png)$/i.test(v);
      }),
    );
    const controls = (all("input, select, textarea") as HTMLInputElement[]).filter((c) => !/^(image|submit|reset|button|hidden)$/i.test(c.type));
    add(
      "label_missing",
      controls.filter((c) => !c.labels?.length && !c.getAttribute("title") && !c.getAttribute("aria-labelledby") && !c.getAttribute("aria-label")),
    );
    add("label_empty", controls.filter((c) => (c.labels?.length ?? 0) > 0 && Array.from(c.labels!).every((l) => !hasName(l))));
    add("label_multiple", controls.filter((c) => (c.labels?.length ?? 0) >= 2));
    add(
      "aria_reference_broken",
      all("[aria-labelledby], [aria-describedby]").filter((el) =>
        `${el.getAttribute("aria-labelledby") ?? ""} ${el.getAttribute("aria-describedby") ?? ""}`
          .split(/\s+/)
          .filter(Boolean)
          .some((id) => !document.getElementById(id)),
      ),
    );
    add("aria_menu_broken", all("[role=menu]").filter((m) => !m.querySelector("[role=menuitem], [role=menuitemcheckbox], [role=menuitemradio]")));
    const title = document.title.trim();
    if (!title || /^untitled/i.test(title)) add("title_invalid", [document.querySelector("title") ?? document.documentElement]);
    const htmlLang = (document.documentElement.getAttribute("lang") ?? "").trim();
    add("language_missing", [
      ...(!htmlLang || !LANG.test(htmlLang) ? [document.documentElement] : []),
      ...all("body [lang]").filter((el) => !LANG.test((el.getAttribute("lang") ?? "").trim())),
    ]);
    add("meta_refresh", all("meta[http-equiv]").filter((m) => /^refresh$/i.test(m.getAttribute("http-equiv") ?? "")));
    add("heading_empty", all("h1, h2, h3, h4, h5, h6").filter((h) => !hasName(h)));
    add("button_empty", [
      ...all("button").filter((b) => !hasName(b)),
      ...all("input[type=submit], input[type=button], input[type=reset]").filter((i) => !(i.getAttribute("value") ?? "").trim() && !i.getAttribute("aria-label")),
    ]);
    add("link_empty", all("a[href]").filter((a) => !hasName(a)));
    const skipLinks = all("a[href^='#']").filter((a) => /^(skip|jump)/i.test(text(a)));
    add("link_skip_broken", skipLinks.filter((a) => hidden(a) || !exists((a.getAttribute("href") ?? "").slice(1))));
    add("th_empty", all("th").filter((th) => !hasName(th)));
    add("blink", [...all("blink").filter((b) => text(b)), ...all("body *").filter((el) => getComputedStyle(el).textDecorationLine.includes("blink"))]);
    add("marquee", all("marquee"));

    // ---------------- Warnings (collected, not shown) ----------------
    const links = all("a[href]") as HTMLAnchorElement[];
    add("redundant_link", links.filter((a, i) => i > 0 && a.href === links[i - 1].href && !(a.getAttribute("href") ?? "").startsWith("#")));
    add("alt_long", imgs.filter((i) => altOf(i).length > 100));
    add("label_orphaned", (all("label") as HTMLLabelElement[]).filter((l) => !l.control));
    add("noscript", all("body noscript"));
    if (!all("h1, h2, h3, h4, h5, h6, [role=heading]").length) add("heading_missing", [document.body]);
    if (!document.querySelector("main, header, nav, footer, aside, [role=main], [role=banner], [role=navigation], [role=contentinfo]")) add("region_missing", [document.body]);

    // ---------------- Good practice ----------------
    add("alt", imgs.filter((i) => altOf(i) && !onlyInLink(i) && !i.hasAttribute("usemap")));
    add("alt_null", imgs.filter((i) => i.hasAttribute("alt") && !altOf(i) && !isSpacer(i)));
    add("alt_spacer", imgs.filter((i) => i.hasAttribute("alt") && !altOf(i) && isSpacer(i)));
    add("alt_link", imgs.filter((i) => altOf(i) && onlyInLink(i)));
    add("alt_input", all("input[type=image]").filter((i) => altOf(i)));
    add("alt_map", imgs.filter((i) => i.hasAttribute("usemap") && i.hasAttribute("alt")));
    add("alt_area", all("area").filter((a) => altOf(a)));
    add("figure", all("figure"));
    add("label", controls.filter((c) => (c.labels?.length ?? 0) > 0 && Array.from(c.labels!).some((l) => hasName(l))));
    add("fieldset", all("fieldset"));
    const goodSkips = skipLinks.filter((a) => !hidden(a) && exists((a.getAttribute("href") ?? "").slice(1)));
    add("link_skip", goodSkips);
    add(
      "link_skip_target",
      goodSkips.map((a) => {
        const id = (a.getAttribute("href") ?? "").slice(1);
        return (document.getElementById(id) ?? document.querySelector(`a[name="${CSS.escape(id)}"]`))!;
      }),
    );
    add("lang", [...(htmlLang && LANG.test(htmlLang) ? [document.documentElement] : []), ...all("body [lang]").filter((el) => LANG.test((el.getAttribute("lang") ?? "").trim()))]);

    // ---------------- Structure ----------------
    for (const h of ["h1", "h2", "h3", "h4", "h5", "h6"]) add(h, all(h));
    add("ol", all("ol"));
    add("ul", all("ul"));
    add("dl", all("dl"));
    add("header", all("header, [role=banner]"));
    add("nav", all("nav, [role=navigation]"));
    add("search", all("[role=search]"));
    add("main", all("main, [role=main]"));
    add("aside", all("aside, [role=complementary]"));
    add("footer", all("footer, [role=contentinfo]"));
    add("region", all("[role=region]").filter((r) => r.getAttribute("aria-label") || r.getAttribute("aria-labelledby")));
    add("table_data", all("table").filter((t) => t.querySelector("th")));
    add("table_caption", all("caption"));
    add("th", all("th").filter((th) => !/^(row|col)$/i.test(th.getAttribute("scope") ?? "")));
    add("th_col", all("th[scope]").filter((th) => /^col$/i.test(th.getAttribute("scope")!)));
    add("th_row", all("th[scope]").filter((th) => /^row$/i.test(th.getAttribute("scope")!)));
    add("iframe", all("iframe"));

    // ---------------- ARIA ----------------
    const LANDMARK = /^(banner|navigation|main|complementary|contentinfo|search|region|form)$/i;
    add(
      "aria",
      all("*").filter((el) => {
        const role = el.getAttribute("role");
        if (role && !LANDMARK.test(role)) return true;
        return Array.from(el.attributes).some((a) => a.name.startsWith("aria-") && a.name !== "aria-labelledby" && a.name !== "aria-describedby");
      }),
    );
    add("aria_label", all("[aria-label], [aria-labelledby]"));
    add("aria_describedby", all("[aria-describedby]"));
    add("aria_live_region", all("[role=alert], [role=alertdialog], [aria-live]"));
    add("aria_menu", all("[role=menu], [role=menubar]"));
    add("aria_button", all("[role=button]").filter((el) => el.tagName !== "BUTTON"));
    add("aria_expanded", all("[aria-expanded]"));
    add("aria_haspopup", all("[aria-haspopup]"));
    add("aria_tabindex", all("[tabindex]").filter((el) => parseInt(el.getAttribute("tabindex") ?? "", 10) <= 0));
    add("aria_hidden", all("[aria-hidden=true]"));

    return out;
  }, SAMPLES);
}
