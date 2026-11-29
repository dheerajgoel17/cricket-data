import { useRef, type ReactNode } from "react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";

export function FilterSheet({ open, onOpenChange, description, canClear, onClear, onApply, children }: {
  open: boolean; onOpenChange: (open: boolean) => void; description: string;
  canClear: boolean; onClear: () => void; onApply: () => void; children: ReactNode;
}) {
  const mobile = useIsMobile();
  const trigger = useRef<HTMLElement | null>(null);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side={mobile ? "bottom" : "right"} showCloseButton={false}
        onOpenAutoFocus={() => { trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null; }}
        onCloseAutoFocus={(event) => { event.preventDefault(); trigger.current?.focus(); }}
        className={mobile ? "h-auto max-h-[85dvh] gap-0 rounded-t-[1.25rem] border-0" : "w-[26rem] max-w-full gap-0 border-l border-hairline sm:max-w-[26rem]"}>
        <header className="flex h-header shrink-0 items-center justify-between gap-snug border-b border-hairline px-gutter">
          <SheetTitle className="text-title font-emphasis tracking-tight">Filters</SheetTitle>
          <SheetDescription className="sr-only">{description}</SheetDescription>
          <button type="button" aria-label="Close filters" onClick={() => onOpenChange(false)} className="grid size-control place-items-center rounded-full bg-secondary outline-none focus-visible:ring-2 focus-visible:ring-ring"><XMarkIcon className="size-5" /></button>
        </header>
        <div className="flex min-h-0 flex-col gap-stack overflow-y-auto overscroll-contain px-gutter py-stack lg:flex-1">
          {children}
        </div>
        <footer className="flex shrink-0 items-center gap-snug border-t border-hairline bg-background px-gutter pt-snug pb-[max(var(--space-snug),env(safe-area-inset-bottom))]">
          <Button type="button" variant="secondary" className="h-(--touch) flex-1 rounded-full text-body" disabled={!canClear} onClick={onClear}>Clear all</Button>
          <Button type="button" className="h-(--touch) flex-[2] rounded-full text-body" onClick={() => { onApply(); onOpenChange(false); }}>Apply</Button>
        </footer>
      </SheetContent>
    </Sheet>
  );
}
