import { WEB_MAX_WIDTH } from "@/ui/tokens";

/** The narrowest width type keeps its full size at (360 dp, the common Android phone; shrinking it there made text small and uneven), and how far it may shrink below that. */
export const DESIGN_WIDTH = 360, MIN_FIT = 0.85;

/** The factor sizes are scaled by on a screen `width` wide: 1 at that width or wider, in proportion below it, never under `MIN_FIT`. */
export const fit = (width: number) => Math.min(1, Math.max(MIN_FIT, width / DESIGN_WIDTH));

/** The width the layout really has: the window, and in a browser no more than the app's column (`WEB_MAX_WIDTH`). */
export const layoutWidth = (window: number, platform: string) => (platform === "web" ? Math.min(window, WEB_MAX_WIDTH) : window);
