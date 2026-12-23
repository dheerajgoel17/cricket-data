import { useEffect, useState } from "react";
import { useReducedMotion } from "motion/react";

const POINTS = 32, TICK_MS = 700, TICKS = 40; // 28 s of movement, then it rests, like the ad's other animations

/** A made-up Yes price in cents at step `i`: smooth, bounded, the same for everyone. Never a real market's. */
export const examplePrice = (i: number) => Math.round(54 + 13 * Math.sin(i / 5) + 6 * Math.sin(i / 1.7) + 3 * Math.sin(i * 2.3));
const size = (i: number) => 100 + Math.round(Math.abs(Math.sin(i * 1.31)) * 88) * 10;

/**
 * A small trading screen inside the side column's ad: a price line, the Yes and No prices it gives (they always add up to $1) and an order book.
 * Example figures, and it says so on its face: hidden from screen readers, never a real price.
 */
export function SponsorMarket() {
  const still = useReducedMotion();
  const [t, setT] = useState(0);
  useEffect(() => {
    if (still) return;
    const id = setInterval(() => setT((n) => { if (n + 1 >= TICKS) clearInterval(id); return n + 1; }), TICK_MS);
    return () => clearInterval(id);
  }, [still]);
  const run = Array.from({ length: POINTS }, (_, i) => examplePrice(t + i));
  const yes = run[POINTS - 1]!, move = yes - run[0]!;
  const y = (p: number) => 100 - ((p - 25) / 60) * 100; // the wave stays inside 25¢ to 85¢
  const line = run.map((p, i) => `${(i / (POINTS - 1)) * 200},${y(p).toFixed(1)}`).join(" ");
  const book = [2, 1, -1, -2].map((d) => ({ d, price: yes + d, n: size(t + d * 7) }));
  return (
    <div aria-hidden className="sp-market flex min-h-0 flex-1 flex-col gap-snug p-snug">
      <div className="flex items-start justify-between gap-snug">
        <p className="text-footnote leading-snug">Opener to<br />reach 50?</p>
        <p className="sp-display text-right text-title leading-none tabular-nums">{yes}¢<span className="sp-muted mt-tight block text-caption">{move >= 0 ? "▲" : "▼"} {Math.abs(move)}¢</span></p>
      </div>
      <div className="relative min-h-16 flex-1">
        <svg viewBox="0 0 200 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
          {[25, 50, 75].map((g) => <path key={g} d={`M0 ${g}H200`} className="sp-grid" vectorEffect="non-scaling-stroke" />)}
          <polygon points={`0,100 ${line} 200,100`} className="sp-area" />
          <polyline points={line} className="sp-line" vectorEffect="non-scaling-stroke" />
        </svg>
        <span className="sp-dot" style={{ top: `${y(yes)}%` }} />
      </div>
      <div className="grid grid-cols-2 gap-tight text-footnote tabular-nums">
        <span className="sp-yes flex justify-between px-snug py-tight"><span>Yes</span><b>{yes}¢</b></span>
        <span className="sp-no flex justify-between px-snug py-tight"><span>No</span><b>{100 - yes}¢</b></span>
      </div>
      <ul className="sp-book grid gap-hair text-caption tabular-nums">
        {book.map((r) => (
          <li key={r.d} className="relative flex justify-between px-tight py-hair">
            <span className={r.d > 0 ? "sp-ask" : "sp-bid"} style={{ width: `${r.n / 10}%` }} />
            <span className="relative">{r.price}¢</span><span className="sp-muted relative">{r.n}</span>
          </li>
        ))}
      </ul>
      <p className="sp-muted text-caption">Example, not live prices</p>
    </div>
  );
}
