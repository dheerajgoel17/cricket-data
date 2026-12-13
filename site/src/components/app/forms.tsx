import { useCallback, useEffect, useMemo, useRef, type FormEvent, type ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { cn } from "@/lib/utils";
import { MagnifyingGlassIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";

export type Q = Record<string, string>;

export function DirectorySearch({ label, value, onChange, className }: { label: string; value: string; onChange: (value: string) => void; className?: string }) {
  return (
    <InputGroup className={cn("h-control rounded-(--chip-radius) border-0 bg-muted", className)}>
      <InputGroupAddon><MagnifyingGlassIcon className="size-4" aria-hidden /></InputGroupAddon>
      <InputGroupInput type="search" placeholder={label} aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="text-body" />
      {value && <InputGroupAddon align="inline-end"><InputGroupButton size="icon-xs" aria-label={`Clear ${label.toLowerCase()}`} onClick={() => onChange("")}><XMarkIcon className="size-4" aria-hidden /></InputGroupButton></InputGroupAddon>}
    </InputGroup>
  );
}

/** The page's query string as an object, plus a setter that merges (empty values are dropped). */
export function useQ(): [Q, (patch: Record<string, unknown>, opts?: { replace?: boolean }) => void] {
  const [sp, setSp] = useSearchParams();
  const q = useMemo(() => Object.fromEntries(sp.entries()), [sp]);
  const set = useCallback((patch: Record<string, unknown>, opts: { replace?: boolean } = {}) => {
    const next = new URLSearchParams(sp);
    for (const [k, v] of Object.entries(patch)) { if (v == null || v === "") next.delete(k); else next.set(k, String(v)); }
    setSp(next, { replace: opts.replace ?? true });
  }, [sp, setSp]);
  return [q, set];
}

export const useGo = () => { const nav = useNavigate(); return (path: string, q: Record<string, unknown> = {}) => { const qs = new URLSearchParams(Object.entries(q).filter(([, v]) => v != null && v !== "").map(([k, v]) => [k, String(v)])).toString(); nav(`/${path}${qs ? `?${qs}` : ""}`); }; };

export const Field = ({ label, children, className }: { label: string; children: ReactNode; className?: string }) => (
  <label className={cn("grid gap-hair", className)}><span className="text-caption font-label text-muted-foreground">{label}</span>{children}</label>
);

/** Filters apply as you change them (no Update button): selects, checkboxes and dates on change, typed fields shortly after you stop. */
export function LiveForm({ onValues, children, className, delay = 350 }: { onValues: (v: Record<string, string>) => void; children: ReactNode; className?: string; delay?: number }) {
  const ref = useRef<HTMLFormElement>(null);
  const t = useRef<ReturnType<typeof setTimeout>>(undefined);
  const fire = useCallback(() => { if (ref.current) { const fd = new FormData(ref.current); onValues(Object.fromEntries([...fd.entries()].map(([k, v]) => [k, String(v)]))); } }, [onValues]);
  useEffect(() => () => clearTimeout(t.current), []);
  return (
    <form ref={ref} className={cn("grid grid-cols-2 items-end gap-snug sm:flex sm:flex-wrap sm:gap-stack [&_input]:w-full [&_select]:w-full sm:[&_input]:w-auto sm:[&_select]:w-auto", className)} onSubmit={(e: FormEvent) => { e.preventDefault(); fire(); }}
      onChange={(e) => { const el = e.target as HTMLElement; if (el.matches("select, input[type=checkbox], input[type=date]")) fire(); }}
      onInput={(e) => { const el = e.target as HTMLElement; if (el.matches("input[type=number], input[type=search], input[type=text]")) { clearTimeout(t.current); t.current = setTimeout(fire, delay); } }}>
      {children}
    </form>
  );
}

/** Native select styled like shadcn's Input (keeps FormData-based live forms trivial and accessible). */
export function NativeSelect({ name, options, defaultValue, className, ...rest }: { name: string; options: [string | number, string][]; defaultValue?: string | number; className?: string } & React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select name={name} defaultValue={rest.value === undefined ? String(defaultValue ?? "") : undefined} className={cn("h-control rounded-md border border-input bg-input px-snug text-callout text-foreground outline-none [color-scheme:dark] focus-visible:ring-2 focus-visible:ring-ring [&>option]:bg-popover [&>option]:text-popover-foreground", className)} {...rest}>
      {options.map(([v, l]) => <option key={String(v)} value={String(v)}>{l}</option>)}
    </select>
  );
}

export const HOME_AWAY: [string, string][] = [["", "any"], ["home", "home"], ["away", "away"], ["neutral", "neutral"]];
