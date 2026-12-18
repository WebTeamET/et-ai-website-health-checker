// Turns a stored problem element (its HTML or a scanner note) into plain words a
// client understands, e.g. `Link · "Read More"` or `Form field · "Email"`.
// No code is shown. Works on stored text only (no DOM), so it runs anywhere.

export interface PlainNode {
  /** What it is: "Link", "Button", "Image"… null when the scanner note is already plain text. */
  kind: string | null;
  /** What it says or shows, shortened. */
  text: string;
}

const KIND: Record<string, string> = {
  a: "Link",
  button: "Button",
  img: "Image",
  svg: "Icon",
  select: "Dropdown",
  textarea: "Text box",
  label: "Form label",
  iframe: "Embedded frame",
  video: "Video",
  audio: "Audio",
  ul: "List",
  ol: "List",
  li: "List item",
  table: "Table",
  th: "Table heading",
  td: "Table cell",
  nav: "Menu",
  form: "Form",
  p: "Text",
  span: "Text",
  html: "Whole page",
  body: "Whole page",
  title: "Page title",
  meta: "Page setting",
};

const ROLE: Record<string, string> = { button: "Button", link: "Link", tab: "Tab", img: "Image", menuitem: "Menu item", checkbox: "Checkbox", dialog: "Pop-up" };

const MAX = 70;
const short = (s: string) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > MAX ? `${t.slice(0, MAX - 1)}…` : t;
};
const decode = (s: string) =>
  s.replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");

export function describeNode(node: { html?: string; target?: string }): PlainNode {
  const html = (node.html ?? "").trim();
  const target = (node.target ?? "").trim();

  // Scanner notes (cookies, headers, console messages, timings): already plain text.
  if (!html.startsWith("<")) {
    if (target === "<title>") return { kind: "Page title", text: short(html) };
    if (/^<meta/i.test(target)) return { kind: "Page description", text: short(html) };
    // Cookie note from the security check: "NAME: Secure=NO, HttpOnly=yes, SameSite=Lax".
    const cookie = html.match(/^([^:\s]+):\s*Secure=(\w+),\s*HttpOnly=(\w+)(?:,\s*SameSite=(\w+))?/i);
    if (cookie) {
      const missing = [/^no$/i.test(cookie[2]) && "Secure", /^no$/i.test(cookie[3]) && "HttpOnly", (!cookie[4] || /^none$/i.test(cookie[4])) && "SameSite"].filter(Boolean);
      return { kind: "Cookie", text: `${cookie[1]}${missing.length ? ` · missing: ${missing.join(", ")}` : ""}` };
    }
    // Response header note: "x-powered-by: Next.js".
    const header = html.match(/^([a-z][a-z0-9-]*):\s*(.+)$/i);
    if (header && header[1].toLowerCase() === target.toLowerCase()) return { kind: "Server header", text: short(`${header[1]} shows ${header[2]}`) };
    return { kind: null, text: short(html || target) };
  }

  const open = html.match(/^<([a-z][a-z0-9-]*)([^>]*)>?/i);
  const tag = (open?.[1] ?? "").toLowerCase();
  const attrs = open?.[2] ?? "";
  const attr = (name: string) => {
    const m = attrs.match(new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i"));
    return m ? decode(m[2] ?? m[3] ?? "").trim() : "";
  };

  // What kind of thing it is.
  const role = attr("role").toLowerCase();
  let kind = ROLE[role] ?? KIND[tag] ?? (/^h[1-6]$/.test(tag) ? `Heading ${tag[1]}` : "Page element");
  if (tag === "input") {
    const type = (attr("type") || "text").toLowerCase();
    kind = /^(submit|button|reset|image)$/.test(type) ? "Button" : type === "checkbox" ? "Checkbox" : type === "radio" ? "Option" : "Form field";
  }

  // What it says, else a hint (file name, where the link goes).
  // Block tags become a space; inline tags (span, b…) join, so "<span>W</span><span>E</span>" reads "WE".
  const visible = decode(html.replace(/<\/?(?:div|p|li|br|h[1-6]|section|td|th|tr)\b[^>]*>?/gi, " ").replace(/<[^>]*>?/g, ""));
  const file = (attr("src").split(/[?#]/)[0].split("/").pop() ?? "").trim();
  const href = attr("href");
  // Visible words first: that's what the client sees on screen ("Read More"), then the hidden name.
  const text =
    visible.replace(/\s+/g, " ").trim() ||
    attr("aria-label") ||
    attr("alt") ||
    attr("placeholder") ||
    attr("title") ||
    attr("value") ||
    attr("name") ||
    (file && `file ${file}`) ||
    (href && `goes to ${href}`) ||
    "";

  if (tag === "html" || tag === "body") return { kind: "Whole page", text: "" };
  return { kind, text: text ? short(text) : "" };
}
