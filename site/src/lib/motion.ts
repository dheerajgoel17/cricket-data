/** The two durations and the one ease of the site's motion (seconds): feedback is fast, entering and layout changes a touch slower. Always gated on reduced motion by the caller. */
export const T_FAST = 0.15;
export const T_ENTER = 0.25;
export const EASE = [0.22, 1, 0.36, 1] as const;
