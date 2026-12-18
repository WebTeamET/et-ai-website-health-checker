// Small pictures of problem elements, so a client sees exactly where a problem is
// without reading code. Each element gets a red outline, the area around it is
// photographed, and the outline is removed again. Pictures are stored apart from
// the scan (table scan_shots), keyed by `node.shot`, and loaded only when opened.
import type { Page } from "playwright";
import { createHash } from "node:crypto";

/** Most pictures taken for one page (each one is ~10–40 KB). */
const MAX_PER_PAGE = 30;
/** Most pictures for one problem on one page. */
const MAX_PER_ISSUE = 3;
const PAD = 40;
const MIN_W = 480;
const MIN_H = 200;
const MAX_W = 760;
const MAX_H = 420;

export interface ShotNode {
  target: string;
  html: string;
  shot?: string;
}

/**
 * Photographs up to MAX_PER_ISSUE elements of each list, MAX_PER_PAGE in all.
 * Sets `shot` on each photographed node and returns key → base64 JPEG.
 * Never throws: a picture that fails is simply left out.
 */
export async function captureShots(page: Page, pageUrl: string, lists: ShotNode[][]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const done = new Map<string, string>(); // target → key, so the same element is taken once
  let taken = 0;
  const viewport = page.viewportSize() ?? { width: 1280, height: 800 };

  for (const nodes of lists) {
    let forIssue = 0;
    for (const node of nodes) {
      if (taken >= MAX_PER_PAGE) return out;
      if (forIssue >= MAX_PER_ISSUE) break;
      // Only real page elements: not cookies, headers, console messages, whole-page or framed content.
      if (!node.html?.startsWith("<") || /^<(html|body|head|title|meta)\b/i.test(node.html)) continue;
      if (!node.target || node.target.includes(">>>") || node.target.startsWith("<")) continue;

      const known = done.get(node.target);
      if (known) {
        node.shot = known;
        forIssue++;
        continue;
      }
      try {
        const el = page.locator(node.target).first();
        await el.scrollIntoViewIfNeeded({ timeout: 1500 });
        const box = await el.boundingBox({ timeout: 1000 });
        // Skip invisible, tiny-to-nothing, or section-sized elements (a picture of half the page doesn't help).
        if (!box || box.width < 2 || box.height < 2 || box.height > MAX_H * 2) continue;

        // Red outline for the photo only; the old inline outline is put back right after.
        const before = await el.evaluate((e: Element) => {
          const s = (e as HTMLElement).style;
          const prev = [s.outline, s.outlineOffset];
          s.outline = "3px solid #e11d48";
          s.outlineOffset = "2px";
          return prev;
        });
        // At least MIN_W × MIN_H, centred on the element, so the picture shows what's around it.
        const width = Math.min(Math.max(box.width + PAD * 2, MIN_W), MAX_W, viewport.width);
        const height = Math.min(Math.max(box.height + PAD * 2, MIN_H), MAX_H, viewport.height);
        const x = Math.min(Math.max(0, box.x + box.width / 2 - width / 2), viewport.width - width);
        const y = Math.min(Math.max(0, box.y + box.height / 2 - height / 2), viewport.height - height);
        const clip = { x, y, width, height };
        const buf = await page.screenshot({ clip, type: "jpeg", quality: 62, animations: "disabled", timeout: 3000 });
        await el.evaluate((e: Element, prev: string[]) => {
          const s = (e as HTMLElement).style;
          s.outline = prev[0];
          s.outlineOffset = prev[1];
        }, before);

        const key = createHash("sha1").update(`${pageUrl}|${node.target}`).digest("hex").slice(0, 16);
        out[key] = buf.toString("base64");
        node.shot = key;
        done.set(node.target, key);
        taken++;
        forIssue++;
      } catch {
        // Element gone, hidden or slow: no picture for this one.
      }
    }
  }
  return out;
}
