"use client";

/** One-click answers: choosing one goes straight to the next question. */
export function Choices({ labelledBy, options, value, onPick }: { labelledBy: string; options: [id: string, label: string][]; value?: string; onPick: (id: string) => void }) {
  return (
    <div role="group" aria-labelledby={labelledBy} className="mt-4 grid gap-2 @md:grid-cols-2">
      {options.map(([id, label]) => (
        <button
          key={id}
          type="button"
          aria-pressed={value === id}
          onClick={() => onPick(id)}
          className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-[#b8bec8] bg-white px-4 py-2.5 text-left font-medium transition-colors hover:border-ink hover:bg-gold-wash aria-pressed:border-ink aria-pressed:bg-gold-wash"
        >
          {label} <span aria-hidden="true">→</span>
        </button>
      ))}
    </div>
  );
}
