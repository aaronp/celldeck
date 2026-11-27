// Theme tokens read from the page CSS.
import { HUES, hexRgb } from '../core.js';

// ---------- theme ----------
export function readTheme() {
  const cs = getComputedStyle(document.documentElement);
  const tok = (n) => cs.getPropertyValue(n).trim();
  // Only what the frame loop does not recompute from the backdrop: the theme background and the inspector's swatch colours.
  return { bg: hexRgb(tok('--bg')), css: { cells: Object.fromEntries(HUES.map((h) => [h, tok(`--cell-${h}`)])) } };
}
// The picker shows the theme background when the stage has no colour; picking that colour back means none again.
export const themeBg = () => getComputedStyle(document.documentElement).getPropertyValue('--bg').trim().toLowerCase();
