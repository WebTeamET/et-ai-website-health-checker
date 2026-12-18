"use client";

// When the tool runs inside an <iframe> on encircletechnologies.com, tell the
// parent page our content height so the iframe grows with it (no inner scrollbar).
// Parent snippet: see README "Embed on the Encircle website".
import { useEffect } from "react";

export function EmbedResize() {
  useEffect(() => {
    if (window.parent === window) return;
    document.documentElement.classList.add("embedded");
    let last = 0;
    const send = () => {
      const height = Math.ceil(document.documentElement.scrollHeight);
      if (height === last) return;
      last = height;
      // Height only, no user data, so any parent origin may read it.
      window.parent.postMessage({ type: "encircle-health-check:height", height }, "*");
    };
    const ro = new ResizeObserver(send);
    ro.observe(document.body);
    send();
    return () => ro.disconnect();
  }, []);
  return null;
}
