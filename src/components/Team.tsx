"use client";

// How to fix each problem, for signed-in Encircle staff only. Visitors' scans arrive
// without `fixes`, so there is nothing to show (or find) in their browser.
import { createContext, useContext } from "react";
import type { Fix } from "@/lib/types";

const Fixes = createContext<Record<string, Fix> | undefined>(undefined);
export const FixesProvider = Fixes.Provider;
export const useFix = (ruleId: string) => useContext(Fixes)?.[ruleId];

export function TeamNote() {
  return (
    <p className="mx-auto w-full max-w-[1280px] rounded-xl border border-[#d9d2f5] bg-[#f7f5ff] px-4 py-3 text-sm text-[#4b3aa8]">
      <strong className="font-medium">Team view.</strong> Only you can see how to fix each problem. Visitors see the problem only.{" "}
      <a href="/leads" className="font-medium underline underline-offset-2">
        Leads
      </a>
    </p>
  );
}
