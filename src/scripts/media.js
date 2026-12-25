// The media queries shared by the page's scripts, written once. They must match the stylesheet, which cannot read them:
// CSS has no variables in media queries. The breakpoints used there are STAGE below (screens.css, Job.css,
// Spotlight.css, Facts.css: a window with a mouse from 1000 x 540, any other screen from 1100 x 680),
// 861/860 px (Hero.css, smooth scrolling), 700 x 620 px (phone.css: the full-screen views), 640 px and 560 px (phones).
// Only constants and pure functions here: BaseHead.astro imports STAGE at build time to write it into the boot script,
// which runs before the first paint and cannot import anything.

/** Computer with a mouse and a window large enough: stage mode (one screen at a time). 540 px of height: a 1366 x 768
 *  laptop, or a 1920 x 1080 one at 150 % (1280 x 585 left by the browser), get it too. */
export const STAGE = '(min-width: 1000px) and (min-height: 540px) and (hover: hover) and (pointer: fine)';
/** The large-screen layout (one screen per panel), with or without a mouse. */
export const PANELS = `(min-width: 1100px) and (min-height: 680px), ${STAGE}`;
/** Large enough with a mouse: the 3D starts without waiting for a gesture, and the scrolling is smoothed. */
export const DESKTOP = '(min-width: 861px) and (hover: hover) and (pointer: fine)';
export const MOUSE = '(hover: hover) and (pointer: fine)';
export const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';
export const DARK = '(prefers-color-scheme: dark)';

export const matches = (q) => window.matchMedia(q).matches;
