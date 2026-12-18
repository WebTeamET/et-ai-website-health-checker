import type { Metadata } from "next";
import { Figtree, Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { EmbedResize } from "@/components/EmbedResize";

// Same fonts as encircle-ai.vercel.app: Inter for text, Figtree for buttons, JetBrains Mono for numbers.
const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const figtree = Figtree({ variable: "--font-figtree", subsets: ["latin"], weight: ["500", "600"] });
const mono = JetBrains_Mono({ variable: "--font-jbmono", subsets: ["latin"], weight: ["500", "600"] });

export const metadata: Metadata = {
  title: {
    default: "Free Website Health Check: accessibility, security & journey | Encircle Technologies",
    template: "%s | Website Health Check by Encircle",
  },
  description:
    "Scan your website for accessibility (WCAG 2.2 AA), security, critical errors and customer-journey friction. See launch blockers and what to fix first.",
};

// Content-only layout: the tool is placed inside encircletechnologies.com
// (iframe or sub-path), so the main site provides the header and footer.
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} ${figtree.variable} ${mono.variable}`}>
      <body>
        <a
          href="#main"
          className="no-print fixed top-3 left-3 z-50 -translate-y-[200%] rounded-[10px] bg-gold px-4 py-2.5 font-medium text-ink transition-transform focus:translate-y-0"
        >
          Skip to the tool
        </a>
        <main id="main">{children}</main>
        <EmbedResize />
      </body>
    </html>
  );
}
