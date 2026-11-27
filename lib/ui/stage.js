// The stage canvases, their size and screen ↔ world conversion.
import { $ } from './dom.js';
import { createMembraneRenderer } from './membrane.js';
import { app, showError } from './state.js';

// ---------- pointer input ----------
export const ov = $('ov');
const glc = $('gl');
export const ctx = ov.getContext('2d');
export const renderer = (() => { try { return createMembraneRenderer(glc); } catch (err) { showError(err); return null; } })();
/** Stage size in CSS px and the device pixel ratio; mutated in place by resize(). */
export const size = { W: 1, H: 1, dpr: 1 };
export function resize() {
  const r = $('stage').getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  Object.assign(size, { W: Math.max(1, r.width), H: Math.max(1, r.height), dpr });
  for (const c of [ov, glc]) { c.width = Math.round(size.W * dpr); c.height = Math.round(size.H * dpr); }
}
new ResizeObserver(resize).observe($('stage'));
resize();
export const toWorld = (ev) => {
  const r = ov.getBoundingClientRect();
  const c = app.rt.camera;
  return { x: (ev.clientX - r.left - size.W / 2) / c.zoom + c.x, y: (ev.clientY - r.top - size.H / 2) / c.zoom + c.y };
};
