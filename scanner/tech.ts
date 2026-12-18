// What a site is built with: platform, framework, libraries, server and hosting,
// with the version when the site itself reveals it. Versions are then compared with
// the public release lists at endoflife.date. Only product names are sent there.
import type { Page } from "playwright";
import type { TechInfo } from "../src/lib/types";

type Found = Pick<TechInfo, "name" | "version" | "managed">;

/** Website platform, framework and hosting, from public HTML markers and response headers. */
export async function detectTech(page: Page, headers: Record<string, string>): Promise<Found[]> {
  const fromPage = await page.evaluate(() => {
    const html = document.documentElement.outerHTML.slice(0, 400_000);
    const gens = Array.from(document.querySelectorAll('meta[name="generator"]')).map((m) => m.getAttribute("content") ?? "");
    const gen = gens.join(" | ");
    // Files the page really loads. Links and text don't count: an agency's menu can
    // mention Squarespace or Wix without the site being built with them.
    const files = Array.from(document.querySelectorAll("script[src], link[href], img[src]"))
      .map((e) => e.getAttribute("src") ?? (e.tagName === "LINK" ? e.getAttribute("href") : "") ?? "")
      .join("\n");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const w = window as any;
    const str = (v: unknown) => (typeof v === "string" && /^\d+(\.\d+)*/.test(v) ? v.match(/^\d+(\.\d+)*/)![0] : undefined);
    const genVersion = (re: RegExp) => str(gen.match(re)?.[1]);
    const found: { name: string; version?: string; managed?: boolean }[] = [];
    const add = (name: string, hit: boolean, version?: string, managed?: boolean) => {
      if (hit) found.push({ name, version, managed });
    };
    // WordPress adds its own version to its core files unless the site hides it.
    const wpCore = files.match(/wp-includes\/(?:js\/wp-emoji-release|css\/dist\/block-library\/style)[^\s]*[?&]ver=(\d+\.\d+(?:\.\d+)?)/)?.[1];
    add("WordPress", /wp-content|wp-includes/.test(html) || /wordpress/i.test(gen), genVersion(/WordPress (\d[\d.]*)/i) ?? wpCore);
    add("WooCommerce", /plugins\/woocommerce/i.test(files) || /woocommerce/i.test(gen), genVersion(/WooCommerce (\d[\d.]*)/i));
    add("Elementor", /plugins\/elementor/i.test(files) || /elementor/i.test(gen), genVersion(/Elementor (\d[\d.]*)/i));
    add("Shopify", !!w.Shopify || /cdn\.shopify\.com/.test(files), undefined, true);
    add("Wix", /static\.(?:wixstatic|parastorage)\.com/i.test(files) || /wix\.com/i.test(gen), undefined, true);
    add("Squarespace", /static1?\.squarespace\.com|squarespace-cdn\.com/i.test(files) || !!w.Static?.SQUARESPACE_CONTEXT, undefined, true);
    add("Webflow", /webflow/i.test(gen) || /data-wf-site/.test(html), undefined, true);
    // Magento-specific markers only ("mage/" alone also matches "image/").
    add("Magento", /Magento_|\/static\/version\d+\/|mage\/cookies/.test(files));
    add("Drupal", /drupal/i.test(gen) || /sites\/default\/files/.test(files), genVersion(/Drupal (\d[\d.]*)/i));
    add("Joomla", /joomla/i.test(gen), genVersion(/Joomla!? (\d[\d.]*)/i));
    add("HubSpot CMS", /hubspot/i.test(gen), undefined, true);
    add("Next.js", !!document.getElementById("__next") || /\/_next\/static\//.test(html), str(w.next?.version));
    add("Nuxt", !!w.__NUXT__ || /\/_nuxt\//.test(files));
    add("Gatsby", !!document.getElementById("___gatsby"), genVersion(/Gatsby (\d[\d.]*)/i));
    add("React", !!document.querySelector("[data-reactroot]") || !!w.React, str(w.React?.version));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const vueApp = (document.querySelector("[data-v-app]") as any)?.__vue_app__;
    add("Vue", !!w.Vue || !!document.querySelector("[data-v-app]"), str(w.Vue?.version ?? vueApp?.version));
    const ng = document.querySelector("[ng-version]")?.getAttribute("ng-version");
    add("Angular", !!ng, str(ng));
    add("jQuery", !!w.jQuery?.fn?.jquery, str(w.jQuery?.fn?.jquery));
    const bs = str(w.bootstrap?.Tooltip?.VERSION ?? w.jQuery?.fn?.tooltip?.Constructor?.VERSION);
    add("Bootstrap", !!bs || /bootstrap(\.min)?\.(css|js)/i.test(files), bs);
    add("Tailwind CSS", /class="[^"]*\b(?:flex|grid) [^"]*\b(?:px|py|mt|mb)-\d/.test(html) && /tailwind/i.test(html));
    return found;
  });

  const h = (k: string) => headers[k] ?? "";
  const server = h("server");
  const powered = h("x-powered-by");
  const version = (text: string, re: RegExp) => text.match(re)?.[1];
  const out: Found[] = [...fromPage];
  const php = version(powered, /PHP\/(\d[\d.]*)/i);
  if (/PHP/i.test(powered)) out.push({ name: "PHP", version: php });
  if (/Laravel/i.test(powered)) out.push({ name: "Laravel", version: version(powered, /Laravel (\d[\d.]*)/i) });
  if (/nginx/i.test(server)) out.push({ name: "nginx", version: version(server, /nginx\/(\d[\d.]*)/i) });
  if (/apache/i.test(server)) out.push({ name: "Apache", version: version(server, /Apache\/(\d[\d.]*)/i) });
  if (/litespeed/i.test(server)) out.push({ name: "LiteSpeed" });
  const host = (name: string, hit: boolean) => {
    if (hit) out.push({ name, managed: true });
  };
  host("Cloudflare", /cloudflare/i.test(server) || !!h("cf-ray"));
  host("Vercel", !!h("x-vercel-id") || /vercel/i.test(server));
  host("Netlify", /netlify/i.test(server) || !!h("x-nf-request-id"));
  host("WP Engine", /wp engine/i.test(powered));
  host("Amazon CloudFront", !!h("x-amz-cf-id"));
  host("Akamai", /akamai/i.test(server));
  host("Fastly", !!h("x-fastly-request-id") || /fastly/i.test(h("via")));
  return out;
}

// ------------------------------------------------------------ is there a better version?
const PRODUCT: Record<string, string> = {
  WordPress: "wordpress", Drupal: "drupal", Joomla: "joomla", Magento: "magento", "Next.js": "nextjs", Nuxt: "nuxt",
  React: "react", Vue: "vue", Angular: "angular", jQuery: "jquery", Bootstrap: "bootstrap", "Tailwind CSS": "tailwind-css",
  PHP: "php", Laravel: "laravel", nginx: "nginx", Apache: "apache-http-server",
};
interface Cycle { cycle: string; latest: string; eol: boolean | string; releaseDate: string }

// The worker runs for a long time: remember each list for 12 hours.
const lists = new Map<string, { at: number; cycles: Cycle[] }>();
async function cyclesFor(product: string): Promise<Cycle[]> {
  const hit = lists.get(product);
  if (hit && Date.now() - hit.at < 12 * 3600_000) return hit.cycles;
  const res = await fetch(`https://endoflife.date/api/${product}.json`, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`endoflife.date ${res.status}`);
  const cycles = ((await res.json()) as (Omit<Cycle, "cycle"> & { cycle: string | number })[]).map((c) => ({ ...c, cycle: String(c.cycle) }));
  lists.set(product, { at: Date.now(), cycles });
  return cycles;
}

export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  return 0;
}

export function judge(found: Found, cycles: Cycle[], now = Date.now()): TechInfo {
  const released = cycles.filter((c) => c.latest && Date.parse(c.releaseDate) <= now);
  const newest = released.reduce<string | undefined>((best, c) => (!best || compareVersions(c.latest, best) > 0 ? c.latest : best), undefined);
  if (!found.version) return { ...found, newest, status: "hidden" };
  const own = released
    .filter((c) => found.version === c.cycle || found.version!.startsWith(`${c.cycle}.`))
    .sort((a, b) => b.cycle.length - a.cycle.length)[0];
  // Newer than the list knows, or an unknown branch: don't guess.
  if (!own) return { ...found, newest, status: newest && compareVersions(found.version, newest) >= 0 ? "current" : "unknown" };
  const ended = own.eol === true || (typeof own.eol === "string" && Date.parse(own.eol) < now);
  if (ended) return { ...found, newest, better: newest, status: "unsupported" };
  // "3.7" may really be 3.7.x, so only compare the parts we were given.
  const parts = found.version.split(".").length;
  const behind = compareVersions(found.version, own.latest.split(".").slice(0, Math.max(parts, 2)).join(".")) < 0;
  // Staying on the same branch is the safest update; a newer main version is shown as "newest".
  return behind ? { ...found, newest, better: own.latest, status: "update" } : { ...found, newest, status: "current" };
}

/** Adds the version verdicts. A lookup that fails just leaves that row without one. */
export async function checkVersions(found: Found[]): Promise<TechInfo[]> {
  return Promise.all(
    found.map(async (f): Promise<TechInfo> => {
      if (f.managed) return { ...f, status: "managed" };
      const none: TechInfo = { ...f, status: f.version ? "unknown" : "hidden" };
      if (!PRODUCT[f.name]) return none;
      return cyclesFor(PRODUCT[f.name]).then((c) => judge(f, c)).catch(() => none);
    }),
  );
}
