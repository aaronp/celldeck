// Cell Deck page entry: composes the UI render, runs the frame loop and boots the deck.
import { createDeckStore, memoryStorage } from './store.js';
import { K, UserError, backdropLook, decodeDeckLink, filterMatch, hexRgb, indexOf, step } from './core.js';
import { renderCrumbs } from './ui/crumbs.js';
import { $ } from './ui/dom.js';
import { renderFilter } from './ui/filter.js';
import { renderBubbleInspector, renderElementInspector, renderLinkInspector, renderStageControls } from './ui/inspector.js';
import { buildFrame } from './ui/membrane.js';
import { deliverArrivedPackets, renderMessages } from './ui/messages.js';
import { drawOverlay } from './ui/overlay.js';
import { currentDocId, fetchDeck, localStore, putHandle, setFileHandle, setStatus, useStore } from './ui/persist.js';
import { enterPresent, paintPresentChrome, renderPresenterChrome } from './ui/present.js';
import { ctx, renderer, size } from './ui/stage.js';
import { app, params, redo, render, selIds, setRender, showError, undo } from './ui/state.js';
import { readTheme } from './ui/theme.js';
import { goToView, renderPresentStrip, renderSaveState, renderViewChips } from './ui/views.js';

import './ui/input.js'; // side effects only: wires its own controls
import './ui/openfile.js'; // side effects only: wires its own controls
import './ui/library.js'; // side effects only: wires the Open submenu

setRender(renderUI);
async function boot() {
  const src = params.get('src');
  const linked = location.hash.startsWith('#deck=') ? location.hash.slice(6) : null;
  if (linked) {
    // Like ?src: the linked deck lives in memory so it never overwrites the deck saved in this browser.
    try { useStore(createDeckStore(memoryStorage(), 'deck', await decodeDeckLink(linked)), false); }
    catch (err) { showError(err); useStore(createDeckStore(memoryStorage(), 'deck'), false); return; }
  } else if (src) {
    try {
      const { deck, writable } = await fetchDeck(src);
      useStore(createDeckStore(memoryStorage(), 'deck', deck), false);
      // Served by the `celldeck` CLI: Save writes back to the file on disk.
      if (writable) setFileHandle(putHandle(new URL(src, location.href)));
    }
    catch (err) { showError(err); useStore(createDeckStore(memoryStorage(), 'deck'), false); return; }
  } else {
    const store = localStore();
    useStore(store ?? createDeckStore(memoryStorage(), 'deck'), !!store, store ? currentDocId() : null);
  }
  const want = params.get('view');
  if (want !== null) {
    const v = app.store.findView(want);
    if (v) goToView(v.id); else showError(new UserError(`This deck has no view "${want}".`));
  }
  if (params.has('present')) enterPresent();
}
/** The whole UI from app state; every part re-renders, cheaply, on each change. */
function renderUI() {
  const ix = indexOf(app.scene);
  const sel = app.selection;
  const selB = sel?.kind === 'bubble' ? ix.bubbles.get(sel.id) : null;
  const selE = sel?.kind === 'element' ? ix.elements.get(sel.id) : null;
  const selL = sel?.kind === 'link' ? ix.links.get(sel.id) : null;
  $('inspNone').hidden = !!(selB || selE || selL);
  renderLinkInspector(selL);
  renderBubbleInspector(selB);
  renderElementInspector(selE, ix);
  renderCrumbs(selB, selE);
  renderFilter();
  renderStageControls();
  renderPresentStrip();
  renderMessages();
  renderToolbar();
  renderViewChips();
  renderPresenterChrome(ix);
}
/** Undo/redo, the connect toggle and the pick-mode hint bar. */
function renderToolbar() {
  $('connect').setAttribute('aria-pressed', String(app.pick === 'connect'));
  $('undo').disabled = !app.past.length;
  $('redo').disabled = !app.future.length;
  $('pickbar').hidden = !app.pick;
  if (app.pick) {
    const txt = { orbit: 'Click the bubble to orbit around · Esc to cancel', connect: 'Drag from one element to another to connect them · Esc when done' }[app.pick];
    if (!txt) throw new Error(`bug: unknown pick mode ${app.pick}`);
    $('pickbar').textContent = txt;
  }
}
$('undo').addEventListener('click', undo);
$('redo').addEventListener('click', redo);
// ---------- theme tracking ----------
const refreshTheme = () => { app.theme = readTheme(); };
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', refreshTheme);
new MutationObserver(refreshTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
// ---------- loop ----------
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
let last = performance.now();
let acc = 0;
let loopFailed = false;
function frame(now) {
  if (loopFailed) return;
  try {
    acc = Math.min(acc + (now - last) / 1000, 0.1);
    last = now;
    const input = {
      drag: !app.drag || !app.drag.moved ? null
        : app.drag.kind === 'element' || app.drag.kind === 'bubble' ? { kind: app.drag.kind, id: app.drag.id, x: app.drag.x, y: app.drag.y, tether: !!app.drag.tether, offsets: app.drag.offsets }
        : app.drag.kind === 'rope' ? { kind: 'rope', id: app.drag.id, x: app.drag.x, y: app.drag.y, rest: app.drag.rest }
        : null,
      cameraTarget: app.cam,
      match: filterMatch(app.scene, app.filter),
    };
    while (acc >= K.DT) {
      app.rt = step(app.rt, app.scene, input, K.DT);
      if (reduced) app.rt = { ...app.rt, bubbles: Object.fromEntries(Object.entries(app.rt.bubbles).map(([k, b]) => [k, { ...b, w2: b.w2 * 0.3, w3: b.w3 * 0.3 }])) };
      acc -= K.DT;
    }
    deliverArrivedPackets();
    if (app.pulses.length) app.pulses = app.pulses.filter((p) => app.rt.t - p.start < 0.6);
    const st = app.rt.stage;
    const { bg, dark: darkBg, ink, cells, gridA } = backdropLook(app.theme.bg, st);
    // Named hues follow the backdrop; custom #rrggbb membranes (including fading ones) are used as is.
    const cellInk = { ...cells, ...Object.fromEntries(Object.values(app.rt.bubbles).filter((b) => b.hue.startsWith('#')).map((b) => [b.hue, b.hue])) };
    const backdrop = { ...app.theme, bg, grid: hexRgb(ink.fg), gridA, dark: darkBg ? 1 : 0 };
    paintPresentChrome(app.mode === 'present' && st.a > 0.001 ? { bg, ink } : null);
    renderSaveState();
    if (renderer) renderer.draw(buildFrame(app.rt, app.scene, { ...size, theme: { ...app.theme, cells: Object.fromEntries(Object.entries(cellInk).map(([h, v]) => [h, hexRgb(v)])) }, dragBubbleId: input.drag?.kind === 'bubble' ? input.drag.id : null }), backdrop);
    drawOverlay(ctx, app.rt, app.scene, { ...size, theme: { ...app.theme, css: { ...app.theme.css, ...ink, cells: cellInk } }, mode: app.mode, selection: app.selection, selectedIds: selIds(), marquee: app.drag?.kind === 'marquee' && app.drag.moved ? app.drag : null, dropTargetId: app.dropTargetId, dropCell: app.dropCell, pickMode: app.pick === 'orbit', packets: app.packets, pulses: app.pulses, pendingLink: app.drag?.kind === 'link' && app.drag.moved ? { fromId: app.drag.fromId, x: app.drag.x, y: app.drag.y, targetId: app.drag.targetId } : null });
  } catch (err) {
    loopFailed = true;
    showError(err);
    return;
  }
  requestAnimationFrame(frame);
}
render();
setStatus();
requestAnimationFrame(frame);
boot().catch(showError);

window.__cellDeckBooted = true;
