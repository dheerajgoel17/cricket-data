import { StarIcon as StarOutline } from "@heroicons/react/24/outline";
import { StarIcon as StarSolid } from "@heroicons/react/24/solid";
import { toast } from "sonner";
import { motion } from "motion/react";
import { playerKey, propKey, useSaved } from "@/lib/saved";
import { useData } from "@/lib/data";
import { useAuth } from "@/lib/auth";
import { tap } from "@/lib/haptics";
import { cn } from "@/lib/utils";

function StarMark({ on, className }: { on: boolean; className?: string }) {
  const Icon = on ? StarSolid : StarOutline;
  return <Icon className={cn(className, on && "text-amber")} aria-hidden />;
}

/** Round save button for a player or team (account watchlist). Logged out: opens sign-in. */
export function StarButton({ kind, idx, className }: { kind: "player" | "team"; idx: number; className?: string }) {
  const { has, toggle } = useSaved();
  const { user, openSignIn } = useAuth();
  const { store } = useData();
  const key = kind === "player" ? playerKey(store.P.id[idx]) : `team:${idx}`;
  const on = has(key);
  return (
    <motion.button type="button" aria-label={on ? "Remove from watchlist" : "Save"} aria-pressed={on} whileTap={{ scale: 0.88 }} whileHover={{ scale: 1.06 }}
      onClick={() => {
        tap();
        if (!user) { openSignIn(); return; }
        toast(toggle(key) ? "Added to your watchlist" : "Removed from watchlist");
      }}
      className={cn("grid size-control shrink-0 cursor-pointer place-items-center rounded-full border-0 bg-secondary text-foreground", className)}>
      <StarMark on={on} className="size-5" />
    </motion.button>
  );
}

/** Watchlist star for one priced line. Logged out: opens sign-in; never navigates. */
export function PropStar({ pid, stat, line, fmt, className }: { pid: string; stat: string; line: number; fmt: number; className?: string }) {
  const { has, toggle } = useSaved();
  const { user, openSignIn } = useAuth();
  const key = propKey(pid, stat, line, fmt);
  const on = has(key);
  return (
    <button type="button" aria-label={on ? "Remove from watchlist" : "Add to watchlist"} aria-pressed={on}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        tap();
        if (!user) { openSignIn(); return; }
        toast(toggle(key) ? "Added to your watchlist" : "Removed from watchlist");
      }}
      className={cn("grid size-control shrink-0 cursor-pointer place-items-center rounded-full text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring active:scale-90", className)}>
      <StarMark on={on} className="size-4" />
    </button>
  );
}
