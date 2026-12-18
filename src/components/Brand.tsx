import Image from "next/image";

/** Tool logo: Encircle-style gold ring mark + "Access Check" wordmark. */
export function BrandLockup() {
  return (
    <span className="flex items-center gap-2.5">
      <Image src="/brand/access-mark.svg" alt="" width={40} height={40} priority className="size-8 sm:size-10" />
      <span className="flex flex-col leading-none">
        <span className="text-base font-semibold whitespace-nowrap sm:text-[19px] tracking-[-0.02em] text-ink">Access Check</span>
        <span className="mt-1 font-mono text-xs tracking-[0.14em] text-muted uppercase">by Encircle</span>
      </span>
    </span>
  );
}
