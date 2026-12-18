import Link from "next/link";
import { OrbitButton } from "./ResultLook";

// Small in-tool navigation. The host site supplies the real header, so this only
// links between the tool's own views.
// Tab menu (New scan / My scans / How it works) is hidden for now, as a draft.
// Set to true to show it again; the pages themselves still work by their URLs.
const SHOW_TABS = false;

export function ToolNav({ current }: { current?: "scan" | "scans" | "how" }) {
  const items = [
    { id: "scan", href: "/", label: "New scan" },
    { id: "scans", href: "/dashboard", label: "My scans" },
    { id: "how", href: "/how-it-works", label: "How it works" },
  ] as const;
  const contact = process.env.NEXT_PUBLIC_REPAIR_URL || process.env.NEXT_PUBLIC_SITE_URL || "https://www.encircletechnologies.com";
  return (
    // White pill bar with a soft shadow and the orbit button, like the reference site's header.
    <nav aria-label="Health check" className="no-print relative z-10 mx-auto flex max-w-[1152px] flex-wrap items-center justify-between gap-3 rounded-[32px] bg-white py-3 pr-3 pl-5 shadow-[0_10px_40px_-12px_rgb(15_15_16/0.18)] sm:rounded-full sm:pl-6">
      <Link href="/" className="flex items-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/logo-dark.svg" alt="Encircle Technologies: Website Health Check" width={104} height={50} className="h-11 w-auto" />
      </Link>
      {SHOW_TABS && (
      <ul className="flex gap-1 rounded-full border border-[#e4e6ea] bg-white p-1 text-[15px] sm:p-1.5 sm:text-[17px]">
        {items.map((i) => (
          <li key={i.id}>
            <Link
              href={i.href}
              aria-current={current === i.id ? "page" : undefined}
              className={`block rounded-full px-3 py-2 font-medium sm:px-5 sm:py-2.5 ${current === i.id ? "bg-ink text-white" : "text-muted hover:text-ink"}`}
            >
              {i.label}
            </Link>
          </li>
        ))}
      </ul>
      )}
      <OrbitButton href={contact} target="_top" className="max-sm:min-h-11 max-sm:px-5 max-sm:text-[15px]">
        Start a Project
      </OrbitButton>
    </nav>
  );
}
