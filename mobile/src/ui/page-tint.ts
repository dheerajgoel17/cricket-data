/**
 * The whole page in the side's colour on player and team pages, as the site does (`site/src/lib/page-tint.ts`, imported, not copied): one deep tone for the canvas and
 * the same hue a step lighter for cards. No gradient on top.
 */
import { createContext, useContext } from "react";
import { fromHsl, parseHex, tintOf } from "@site/lib/page-tint";

export type PageTint = { canvas: string; card: string };

export function pageTint(accent?: string | null): PageTint | null {
  const rgb = accent ? parseHex(accent) : null;
  if (!rgb) return null;
  const { h, s, l } = tintOf(rgb);
  const css = (d: number, k: number) => `#${fromHsl(h, s * k, l + d).map((v) => v.toString(16).padStart(2, "0")).join("")}`;
  return { canvas: css(0, 1), card: css(0.04, 0.9) };
}

export const PageTintContext = createContext<PageTint | null>(null);
export const usePageTint = () => useContext(PageTintContext);
