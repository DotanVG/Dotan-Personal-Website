import type { ReactNode, Ref } from "react";
import Link from "next/link";
import { cn } from "@/lib/cn";
import { ModeToggle } from "./ModeToggle";

export function SiteHeaderRow({ explore = false, modeRef, links, utility, action }: {
  explore?: boolean;
  modeRef?: Ref<HTMLDivElement>;
  links?: ReactNode;
  utility: ReactNode;
  action: ReactNode;
}) {
  const nameClass = "group relative min-w-0 truncate font-display text-sm font-semibold tracking-tight sm:text-base";
  return (
    <nav aria-label="Site navigation" data-site-header className="mx-auto flex h-16 max-w-page items-center justify-between gap-1 pl-[max(var(--header-gutter),env(safe-area-inset-left))] pr-[max(var(--header-gutter),env(safe-area-inset-right))] [--header-gutter:8px] min-[360px]:gap-1.5 min-[360px]:[--header-gutter:12px] sm:[--header-gutter:16px] md:[--header-gutter:32px]">
      {explore ? <span data-header-brand className={cn(nameClass, "text-white")}>Dotan Veretzky</span> :
        <Link href="#top" data-header-brand className={nameClass}>
          <span className="relative z-10">Dotan Veretzky</span>
          <span aria-hidden className="absolute inset-x-0 -bottom-0.5 h-px origin-left scale-x-0 bg-ink transition-transform duration-500 group-hover:scale-x-100" />
        </Link>}
      {links}
      <div className="flex shrink-0 items-center gap-1 min-[360px]:gap-1.5 sm:gap-2">
        <div ref={modeRef} data-header-mode className="pointer-events-auto"><ModeToggle /></div>
        <div data-header-utility className="relative grid h-11 w-[88px] shrink-0 place-items-center">{utility}</div>
        <div data-header-action className="grid size-11 shrink-0 place-items-center">{action}</div>
      </div>
    </nav>
  );
}
