import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import { EASE } from "@/lib/motion";
import { cn } from "@/lib/utils";

/** True once the element has come on screen (at once where the browser cannot tell). Charts draw themselves from this, one time. */
export function useSeen<T extends Element>() {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(typeof IntersectionObserver === "undefined");
  useEffect(() => {
    const el = ref.current;
    if (seen || !el) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) setSeen(true); }, { rootMargin: "0px 0px -8% 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [seen]);
  return [ref, seen] as const;
}

const SPRING = { duration: 0.6, ease: EASE };

/** A fill that grows from nothing to `to` per cent along its axis when it comes on screen; `order` staggers neighbours. */
export function Grow({ to, axis = "width", order = 0, className, style, title, children }: {
  to: number; axis?: "width" | "height"; order?: number; className?: string; style?: CSSProperties; title?: string; children?: ReactNode;
}) {
  const [ref, seen] = useSeen<HTMLSpanElement>();
  const calm = useReducedMotion();
  const size = `${Math.max(0, Math.min(100, to))}%`;
  return (
    <motion.span ref={ref} title={title} aria-hidden={children == null ? true : undefined} className={cn("block", className)} style={style}
      initial={calm ? false : { [axis]: "0%" }} animate={{ [axis]: seen || calm ? size : "0%" }} transition={{ ...SPRING, delay: Math.min(order, 12) * 0.035 }}>
      {children}
    </motion.span>
  );
}

/** A ring that sweeps round to `share` (0 to 1), with its figure in the middle. */
export function Ring({ share, tone = "var(--foreground)", children, className }: { share: number; tone?: string; children?: ReactNode; className?: string }) {
  const [ref, seen] = useSeen<HTMLSpanElement>();
  const calm = useReducedMotion();
  const arc = Math.max(0, Math.min(1, share));
  return (
    <span ref={ref} className={cn("relative grid size-20 place-items-center", className)}>
      <svg viewBox="0 0 48 48" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="24" cy="24" r="20" fill="none" stroke="var(--border)" strokeWidth="4" />
        <motion.circle cx="24" cy="24" r="20" fill="none" stroke={tone} strokeWidth="4" strokeLinecap="round"
          initial={calm ? false : { pathLength: 0 }} animate={{ pathLength: seen || calm ? arc : 0 }} transition={{ duration: 0.8, ease: EASE }} />
      </svg>
      <span className="num-cond relative text-body font-emphasis">{children}</span>
    </span>
  );
}

/** A chart card of the page: rises into place as it comes on screen, and takes no room when its chart has nothing to show. */
export function Panel({ children, id, className }: { children: ReactNode; id?: string; className?: string }) {
  const [ref, seen] = useSeen<HTMLDivElement>();
  const calm = useReducedMotion();
  return (
    <motion.div ref={ref} id={id} initial={calm ? false : { opacity: 0, y: 16 }} animate={seen || calm ? { opacity: 1, y: 0 } : { opacity: 0, y: 16 }} transition={{ duration: 0.4, ease: EASE }}
      className={cn("min-w-0 scroll-mt-40 overflow-hidden rounded-2xl border border-hairline bg-card px-gutter py-stack empty:hidden", className)}>
      {children}
    </motion.div>
  );
}
