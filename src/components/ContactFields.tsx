"use client";

// First name, email and company website: the same fields in the scan popup and the guided version.
import type { ContactDetails } from "@/lib/types";

export const EMPTY_CONTACT: ContactDetails = { name: "", email: "", company: "", contactOk: false };

export function ContactFields({ value, onChange }: { value: ContactDetails; onChange: (c: ContactDetails) => void }) {
  return (
    <div className="@container space-y-3">
      <div className="grid gap-3 @sm:grid-cols-2">
        <label className="block">
          <span className="text-sm font-semibold">First name</span>
          <input type="text" required maxLength={40} autoComplete="given-name" placeholder="First name" value={value.name} onChange={(e) => onChange({ ...value, name: e.target.value })} className="field mt-1 h-12 w-full !rounded-[14px] bg-white" />
        </label>
        <label className="block">
          <span className="text-sm font-semibold">Email</span>
          <input type="email" required maxLength={200} autoComplete="email" placeholder="work@company.com" value={value.email} onChange={(e) => onChange({ ...value, email: e.target.value })} className="field mt-1 h-12 w-full !rounded-[14px] bg-white" />
        </label>
      </div>
      <label className="block">
        <span className="text-sm font-semibold">
          Company website <span className="font-normal text-muted">(optional)</span>
        </span>
        <input type="text" inputMode="url" spellCheck={false} maxLength={200} autoComplete="url" placeholder="company.com" value={value.company} onChange={(e) => onChange({ ...value, company: e.target.value })} className="field mt-1 h-12 w-full !rounded-[14px] bg-white" />
      </label>
      <label className="flex items-start gap-2.5 text-[15px]">
        <input type="checkbox" checked={value.contactOk} onChange={(e) => onChange({ ...value, contactOk: e.target.checked })} className="mt-1 size-4 flex-none accent-gold" />
        <span>Encircle may contact me about improving my website</span>
      </label>
    </div>
  );
}
