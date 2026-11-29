// Pointer and keyboard input on the stage.
import { K, bubbleAt, bubbleLayout, cellAt, cellOf, clamp, detachGap, elementAt, hitTest, indexOf, newLink, nextCell, nextHue, ringRadius } from '../core.js';
import { $, newId } from './dom.js';
import { renderFilter } from './filter.js';
import { addAround, addBubble, deleteSelectedElements, duplicateBubble, duplicateSelected, setInspector, toggleConnect } from './inspector.js';
import { availableMessages, requestSend } from './messages.js';
import { saveDocAs, scheduleSave } from './persist.js';
import { exitPresent } from './present.js';
import { ov, size, toWorld } from './stage.js';
import { app, dispatch, redo, render, selIds, undo } from './state.js';
import { goToView, saveOver, saveView, stepView } from './views.js';

ov.addEventListener('pointerdown', (ev) => {
  if (ev.button !== 0) return;
  ov.setPointerCapture(ev.pointerId);
  const w = toWorld(ev);
  const hit = hitTest(app.rt, app.scene, w.x, w.y);
  const ix = indexOf(app.scene);
  if (app.pick === 'orbit') {
    const target = hit?.kind === 'element' ? { kind: 'bubble', id: ix.elements.get(hit.id).bubbleId } : hit;
    app.pick = null;
    if (target && app.selection?.kind === 'bubble' && target.id !== app.selection.id) dispatch({ type: 'setOrbit', id: app.selection.id, hubId: target.id });
    render();
    return;
  }
  const base = { startX: ev.clientX, startY: ev.clientY, moved: false, hit };
  if (app.pick === 'connect' && hit?.kind === 'element') {
    app.drag = { ...base, kind: 'link', fromId: hit.id, x: w.x, y: w.y, targetId: null };
    return;
  }
  if (ev.shiftKey && app.mode === 'edit' && hit?.kind === 'element') {
    const ids = selIds();
    app.multi = ids.includes(hit.id) ? ids.filter((id) => id !== hit.id) : [...ids, hit.id];
    app.selection = app.multi.length ? { kind: 'element', id: app.multi.includes(hit.id) ? hit.id : app.multi.at(-1) } : null;
    render();
    return;
  }
  if (ev.shiftKey && app.mode === 'edit' && !app.pick) {
    app.drag = { ...base, kind: 'marquee', x0: w.x, y0: w.y, x: w.x, y: w.y };
    return;
  }
  const group = hit?.kind === 'element' && selIds().length > 1 && selIds().includes(hit.id);
  if (!hit) {
    app.drag = { ...base, kind: 'pan', cam0: { ...app.cam } };
  } else if (group) {
    const body = app.rt.elements[hit.id];
    app.drag = { ...base, kind: 'element', id: hit.id, offX: body.x - w.x, offY: body.y - w.y, x: body.x, y: body.y, tether: false, group: selIds(), offsets: Object.fromEntries(selIds().filter((id) => id !== hit.id).map((id) => [id, { x: app.rt.elements[id].x - body.x, y: app.rt.elements[id].y - body.y }])) };
  } else if (hit.kind === 'element') {
    const e = ix.elements.get(hit.id);
    const b = ix.bubbles.get(e.bubbleId);
    if (ix.members.get(b.id).length === 1 && !b.title) {
      const body = app.rt.bubbles[b.id];
      app.drag = { ...base, kind: 'bubble', id: b.id, offX: body.x - w.x, offY: body.y - w.y, x: body.x, y: body.y };
    } else {
      const body = app.rt.elements[hit.id];
      app.drag = { ...base, kind: 'element', id: hit.id, offX: body.x - w.x, offY: body.y - w.y, x: body.x, y: body.y, tether: true };
    }
  } else if (hit.kind === 'link') {
    const l = ix.links.get(hit.id);
    const rest = {};
    for (const eid of [l.from, l.to]) {
      const b = app.rt.bubbles[ix.elements.get(eid).bubbleId];
      rest[eid] = Math.hypot(w.x - b.x, w.y - b.y);
    }
    app.drag = { ...base, kind: 'rope', id: hit.id, x: w.x, y: w.y, rest };
  } else if (hit.kind === 'bubble') {
    const body = app.rt.bubbles[hit.id];
    app.drag = { ...base, kind: 'bubble', id: hit.id, offX: body.x - w.x, offY: body.y - w.y, x: body.x, y: body.y };
  } else {
    throw new Error(`bug: unhandled hit kind ${hit.kind}`);
  }
});
ov.addEventListener('pointermove', (ev) => {
  const d = app.drag;
  const w = toWorld(ev);
  if (!d) {
    const hit = hitTest(app.rt, app.scene, w.x, w.y);
    ov.style.cursor = app.pick ? 'crosshair' : hit ? 'grab' : 'default';
    return;
  }
  if (!d.moved && Math.hypot(ev.clientX - d.startX, ev.clientY - d.startY) > 4) d.moved = true;
  if (!d.moved) return;
  ov.style.cursor = d.kind === 'marquee' ? 'crosshair' : 'grabbing';
  if (d.kind === 'pan') {
    const z = app.cam.zoom;
    app.cam = { ...d.cam0, x: d.cam0.x - (ev.clientX - d.startX) / z, y: d.cam0.y - (ev.clientY - d.startY) / z };
    app.rt = { ...app.rt, camera: { ...app.cam } };
    return;
  }
  if (d.kind === 'link') {
    d.x = w.x; d.y = w.y;
    d.targetId = elementAt(app.rt, app.scene, w.x, w.y, d.fromId);
    return;
  }
  if (d.kind === 'rope' || d.kind === 'marquee') { d.x = w.x; d.y = w.y; return; }
  d.x = w.x + d.offX; d.y = w.y + d.offY;
  const mod = ev.metaKey || ev.ctrlKey;
  if (d.kind === 'element' && d.tether) {
    if (detachGap(app.scene, app.rt, d.id, d.x, d.y) > K.DETACH_GAP) {
      const nb = newId('bb');
      if (dispatch({ type: 'detachElement', id: d.id, newBubbleId: nb, x: Math.round(d.x), y: Math.round(d.y), hue: nextHue(app.scene) })) {
        app.drag = { ...d, kind: 'bubble', id: nb, tether: false, detachedFrom: d.id };
        return;
      }
      d.tether = false;
    }
    const e = indexOf(app.scene).elements.get(d.id);
    const own = app.rt.bubbles[e.bubbleId];
    // Within its own bubble an element can only change cell: into another cell, or (⌘/Ctrl) a new one.
    const inOwn = (mod || bubbleLayout(app.scene, e.bubbleId).cells.length > 0) && Math.hypot(w.x - own.x, w.y - own.y) < own.r;
    setDrop(bubbleAt(app.rt, app.scene, w.x, w.y, e.bubbleId)?.id ?? (inOwn ? e.bubbleId : null), w, mod);
  } else if (d.kind === 'element' && d.group) {
    setDrop(bubbleAt(app.rt, app.scene, w.x, w.y)?.id ?? null, w, mod);
  } else if (d.kind === 'bubble') {
    setDrop(bubbleAt(app.rt, app.scene, w.x, w.y, d.id)?.id ?? null, w, mod);
  }
});
function setDrop(id, w, mod) {
  app.dropTargetId = id;
  app.dropCell = id === null ? null : mod ? 'new' : cellAt(app.rt, app.scene, id, w.x, w.y);
}
function endDrag(ev) {
  const d = app.drag;
  if (!d) return;
  app.drag = null;
  const target = app.dropTargetId;
  const cell = target && (app.dropCell === 'new' ? nextCell(app.scene, target) : app.dropCell);
  app.dropTargetId = null; app.dropCell = null;
  ov.style.cursor = 'default';
  if (d.kind === 'marquee') {
    // Shift-drag box: adds every element inside it to the selection.
    const [x0, x1] = [d.x0, d.x].sort((a, b) => a - b), [y0, y1] = [d.y0, d.y].sort((a, b) => a - b);
    const inside = Object.values(app.rt.elements).filter((e) => !e.dying && e.x >= x0 && e.x <= x1 && e.y >= y0 && e.y <= y1).map((e) => e.id);
    const ids = [...new Set([...selIds(), ...inside])];
    if (ids.length) { app.multi = ids; app.selection = { kind: 'element', id: app.selection?.kind === 'element' && ids.includes(app.selection.id) ? app.selection.id : ids.at(-1) }; }
    render();
    return;
  }
  if (!d.moved) {
    app.multi = [];
    if (d.kind === 'pan') app.selection = null;
    else app.selection = app.mode === 'edit' ? d.hit : d.hit?.kind === 'element' ? d.hit : null;
    render();
    return;
  }
  if (d.kind === 'pan') { scheduleSave(); return; }
  if (d.kind === 'rope') {
    // Keep the connected bubbles where the pull left them (bubbles in a ring return to it).
    const ix = indexOf(app.scene);
    const l = ix.links.get(d.id);
    if (!l) return;
    const ids = [...new Set([l.from, l.to].map((eid) => ix.elements.get(eid).bubbleId))];
    const cmds = ids.filter((bid) => !ix.bubbles.get(bid).orbit).map((bid) => ({ type: 'setHome', id: bid, x: Math.round(app.rt.bubbles[bid].x), y: Math.round(app.rt.bubbles[bid].y) }));
    if (app.mode === 'edit') app.selection = { kind: 'link', id: d.id };
    if (cmds.length) dispatch({ type: 'batch', cmds });
    render();
    return;
  }
  if (d.kind === 'link') {
    if (!d.targetId) return;
    const id = newId('ln');
    if (dispatch({ type: 'addLink', link: newLink({ id, from: d.fromId, to: d.targetId }) })) {
      app.selection = { kind: 'link', id };
      render();
    }
    return;
  }
  if (d.kind === 'element' && d.group) {
    const ix = indexOf(app.scene);
    const ids = d.group.filter((id) => ix.elements.has(id));
    if (target) {
      dispatch({ type: 'batch', cmds: ids.map((id) => ({ type: 'moveElement', id, toBubbleId: target, cell })) });
    } else {
      // Dropped on empty canvas: the group becomes a new bubble there.
      const nb = newId('bb');
      dispatch({ type: 'batch', cmds: [
        { type: 'detachElement', id: d.id, newBubbleId: nb, x: Math.round(d.x), y: Math.round(d.y), hue: nextHue(app.scene) },
        ...ids.filter((id) => id !== d.id).map((id) => ({ type: 'moveElement', id, toBubbleId: nb, cell: 0 })),
      ] });
    }
    return;
  }
  if (d.kind === 'element') {
    const e = indexOf(app.scene).elements.get(d.id);
    if (target && !(target === e.bubbleId && cellOf(e) === cell)) dispatch({ type: 'moveElement', id: d.id, toBubbleId: target, cell });
    return;
  }
  if (d.kind === 'bubble') {
    if (target) {
      dispatch({ type: 'mergeBubble', fromId: d.id, intoId: target, titleElementId: newId('el'), cell });
      return;
    }
    const sb = indexOf(app.scene).bubbles.get(d.id);
    const cmds = [{ type: 'setHome', id: d.id, x: Math.round(d.x), y: Math.round(d.y) }];
    if (sb.orbit) {
      const hub = app.rt.bubbles[sb.orbit.hubId];
      if (Math.hypot(d.x - hub.x, d.y - hub.y) > ringRadius(app.scene, sb.orbit.hubId) * 1.6) cmds.push({ type: 'setOrbit', id: d.id, hubId: null });
    }
    dispatch({ type: 'batch', cmds });
  }
}
ov.addEventListener('pointerup', endDrag);
ov.addEventListener('pointercancel', endDrag);
ov.addEventListener('dblclick', (ev) => {
  if (app.mode !== 'edit') return;
  const w = toWorld(ev);
  const hit = hitTest(app.rt, app.scene, w.x, w.y);
  if (!hit) addBubble(w.x, w.y);
  else if (hit.kind === 'element') { app.selection = hit; render(); $('eLabel').focus(); $('eLabel').select(); }
  else if (hit.kind === 'link') { app.selection = hit; render(); $('lLabel').focus(); }
  else { app.selection = hit; render(); $('bTitle').focus(); }
});
ov.addEventListener('wheel', (ev) => {
  ev.preventDefault();
  const r = ov.getBoundingClientRect();
  const before = toWorld(ev);
  const zoom = clamp(app.cam.zoom * Math.exp(-ev.deltaY * 0.0015), 0.3, 2.5);
  const mx = ev.clientX - r.left - size.W / 2, my = ev.clientY - r.top - size.H / 2;
  app.cam = { x: before.x - mx / zoom, y: before.y - my / zoom, zoom };
  app.rt = { ...app.rt, camera: { ...app.cam } };
  scheduleSave();
}, { passive: false });
document.addEventListener('keydown', (ev) => {
  if ($('stepDlg').open || $('openDlg').open || $('nameDlg').open) return; // the dialog handles its own keys (Esc closes it)
  if (ev.target instanceof Element && ev.target.closest('#fileMenu, #openMenu')) return; // so do the menus' buttons and boxes
  const typing = ev.target instanceof HTMLInputElement || ev.target instanceof HTMLTextAreaElement;
  if (app.mode === 'present') {
    if (/^[1-9]$/.test(ev.key) && availableMessages()[Number(ev.key) - 1]) { ev.preventDefault(); const m = availableMessages()[Number(ev.key) - 1]; requestSend(m.at, m.msg.id); }
    // ponytail: single digit only, so views 10+ are reached by arrows or the strip; add a typed-number buffer if decks grow that long.
    else if (/^[1-9]$/.test(ev.key) && app.views[Number(ev.key) - 1]) { ev.preventDefault(); goToView(app.views[Number(ev.key) - 1].id); }
    else if (['ArrowRight', 'PageDown', ' ', 'Enter'].includes(ev.key)) { ev.preventDefault(); stepView(1); }
    else if (['ArrowLeft', 'PageUp'].includes(ev.key)) { ev.preventDefault(); stepView(-1); }
    else if (ev.key === 'Escape') exitPresent();
    else if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'z') { ev.preventDefault(); ev.shiftKey ? redo() : undo(); }
    else if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'y') { ev.preventDefault(); redo(); }
    else if ((ev.key === 'Delete' || ev.key === 'Backspace') && app.selection?.kind === 'element') {
      ev.preventDefault();
      deleteSelectedElements(); // the whole shift-click group, as in edit mode
    }
    return;
  }
  if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 's') {
    ev.preventDefault();
    if (app.mode === 'edit' && ev.shiftKey) saveDocAs(); // ⌘⇧S: Save as… (⌘S stays "save this slide")
    else if (app.mode === 'edit') {
      if (app.views.some((v) => v.id === app.activeViewId)) saveOver();
      else saveView();
    }
    return;
  }
  // ⌘B / ⌘E work from text fields too (the rich-text editor keeps its own ⌘B for bold: it stops propagation).
  if (app.mode === 'edit' && (ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'b') { ev.preventDefault(); $('addBubble').click(); return; }
  if (app.mode === 'edit' && (ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'e') { ev.preventDefault(); toggleConnect(); return; }
  if (app.mode === 'edit' && (ev.metaKey || ev.ctrlKey) && ev.key === '.') { ev.preventDefault(); setInspector($('app').classList.contains('insp-off')); return; }
  if (typing) {
    if (ev.key === 'Escape') { ev.target.blur(); if (app.filterOpen) { app.filterOpen = false; renderFilter(); } }
    return;
  }
  if (ev.key === '/') { ev.preventDefault(); $('fQuery').focus(); return; }
  if (ev.key === 'Escape' && app.filterOpen) { app.filterOpen = false; renderFilter(); return; }
  const mod = ev.metaKey || ev.ctrlKey;
  if (mod && ev.key.toLowerCase() === 'z') { ev.preventDefault(); ev.shiftKey ? redo() : undo(); }
  else if (mod && ev.key.toLowerCase() === 'y') { ev.preventDefault(); redo(); }
  else if (mod && ev.key.toLowerCase() === 'd' && app.selection?.kind === 'element') { ev.preventDefault(); duplicateSelected(); }
  else if (mod && ev.key.toLowerCase() === 'd' && app.selection?.kind === 'bubble') { ev.preventDefault(); duplicateBubble(); }
  else if (mod && ev.key.toLowerCase() === 'p' && app.selection?.kind === 'element') { ev.preventDefault(); if (!$('ePull').disabled) $('ePull').click(); }
  else if (mod && ev.key.toLowerCase() === 'l' && app.selection?.kind === 'bubble') { ev.preventDefault(); $('bAddEl').click(); }
  else if (mod && ev.key.toLowerCase() === 'u' && app.selection?.kind === 'bubble') { ev.preventDefault(); addAround(app.selection.id); }
  else if (ev.key === 'Escape') { app.pick = null; app.selection = null; app.multi = []; render(); }
  else if ((ev.key === 'Delete' || ev.key === 'Backspace') && app.selection) {
    ev.preventDefault();
    if (app.selection.kind === 'element') { deleteSelectedElements(); return; }
    const type = { bubble: 'deleteBubble', link: 'deleteLink' }[app.selection.kind];
    if (!type) throw new Error(`bug: cannot delete selection kind ${app.selection.kind}`);
    dispatch({ type, id: app.selection.id });
  }
  else if (!mod && ev.key.toLowerCase() === 'c') toggleConnect();
});
// Holding ⌘/Ctrl alone (not mid-drag, where it means "new cell") underlines the ⌘B / ⌘E / ⌘L / ⌘U / ⌘D letters.
const cmdHint = (on) => document.body.classList.toggle('cmd-held', on);
document.addEventListener('keydown', (ev) => cmdHint((ev.key === 'Meta' || ev.key === 'Control') && !app.drag && app.mode === 'edit'));
document.addEventListener('keyup', (ev) => { if (ev.key === 'Meta' || ev.key === 'Control') cmdHint(false); });
document.addEventListener('pointerdown', () => cmdHint(false));
window.addEventListener('blur', () => cmdHint(false));
