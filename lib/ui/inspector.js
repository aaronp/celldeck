// The inspector: bubble, element and connection panels, add/duplicate/delete, stage controls.
import { HUES, ICONS, ICON_KEYS, K, LIMITS, UserError, bubbleLayout, bubbleRadius, gapAngle, indexOf, newElement, nextHue, normalizeTag, opacityOf, pinchOf, ringRadius, slotLayout, spaceOf, tagsInScene } from '../core.js';
import { $, iconButton, newId, renderTagChips, swatchButton } from './dom.js';
import { syncRich, wireRich } from './richtext.js';
import { app, dispatch, render, selIds, selectedLinkId, showError } from './state.js';
import { themeBg } from './theme.js';

(function buildPickers() {
  const hues = $('bHues');
  hues.append(...HUES.map((h) => swatchButton(h, h, () => app.selection && dispatch({ type: 'updateBubble', id: app.selection.id, patch: { hue: h } }))));
  $('bColor').addEventListener('input', (ev) => app.selection && dispatch({ type: 'updateBubble', id: app.selection.id, patch: { hue: ev.target.value.toLowerCase() } }));
  $('bPinch').addEventListener('input', (ev) => app.selection && dispatch({ type: 'updateBubble', id: app.selection.id, patch: { pinch: Number(ev.target.value) } }));
  $('bSpace').addEventListener('input', (ev) => app.selection && dispatch({ type: 'updateBubble', id: app.selection.id, patch: { space: Number(ev.target.value) } }));
  const icons = $('eIcons');
  icons.append(iconButton(null, () => { app.lastIcon = null; app.selection && dispatch({ type: 'updateElement', id: app.selection.id, patch: { icon: null } }); }));
  for (const k of ICON_KEYS) {
    const b = iconButton(k, () => {
      app.lastIcon = k;
      if (!app.selection) return;
      const e = indexOf(app.scene).elements.get(app.selection.id);
      const input = $('eLabel');
      // A fully selected label (e.g. "New" on a fresh element) is a placeholder: the icon's name replaces it.
      const allSelected = document.activeElement === input && input.value !== '' && input.selectionStart === 0 && input.selectionEnd === input.value.length;
      const patch = { icon: k };
      if (allSelected || !e.label || Object.values(ICONS).some(([n]) => n === e.label)) patch.label = ICONS[k][0];
      dispatch({ type: 'updateElement', id: app.selection.id, patch });
      if (allSelected) { input.value = patch.label; input.select(); }
    });
    // Keep focus (and the selection) in the label while the label is being edited, so clicking icons can retitle it.
    b.addEventListener('mousedown', (ev) => { if (document.activeElement === $('eLabel')) ev.preventDefault(); });
    icons.append(b);
  }
})();
export function renderLinkInspector(selL) {
  $('inspLink').hidden = !selL;
  if (!selL) return;
  if (document.activeElement !== $('lLabel')) $('lLabel').value = selL.label;
  for (const b of $('lHead').children) b.setAttribute('aria-pressed', String(b.dataset.v === selL.head));
  for (const b of $('lDash').children) b.setAttribute('aria-pressed', String(b.dataset.v === selL.dash));
  $('lElastic').checked = selL.elasticity > 0;
  $('lElasticity').disabled = selL.elasticity <= 0;
  if (selL.elasticity > 0) $('lElasticity').value = String(selL.elasticity);
  $('lElasticOut').textContent = selL.elasticity > 0 ? selL.elasticity.toFixed(2) : 'off';
  const op = Math.round(opacityOf(selL) * 100);
  if (document.activeElement !== $('lOpacity')) $('lOpacity').value = String(op);
  $('lOpacityOut').textContent = `${op}%`;
  renderTagChips($('lTags'), selL.tags, (t) => dispatch({ type: 'updateLink', id: selL.id, patch: { tags: selL.tags.filter((x) => x !== t) } }));
}
export function renderBubbleInspector(selB) {
  $('inspBubble').hidden = !selB;
  if (!selB) return;
  renderTagChips($('bTags'), selB.tags, (t) => dispatch({ type: 'updateBubble', id: selB.id, patch: { tags: selB.tags.filter((x) => x !== t) } }));
  if (document.activeElement !== $('bTitle')) $('bTitle').value = selB.title;
  for (const b of $('bHues').children) b.setAttribute('aria-pressed', String(b.dataset.hue === selB.hue));
  if (document.activeElement !== $('bColor')) $('bColor').value = selB.hue.startsWith('#') ? selB.hue : (app.theme.css.cells[selB.hue] ?? '#000000').toLowerCase();
  const sp = spaceOf(selB);
  if (document.activeElement !== $('bSpace')) $('bSpace').value = String(sp);
  $('bSpaceOut').value = `${Math.round(sp * 100)}%`;
  const pinch = pinchOf(selB);
  $('bPinchField').hidden = !bubbleLayout(app.scene, selB.id).cells.length; // only cells pinch
  if (document.activeElement !== $('bPinch')) $('bPinch').value = String(pinch);
  $('bPinchOut').value = `${Math.round(pinch * 100)}%`;
  $('bOrbit').hidden = !!selB.orbit;
  $('bUnorbit').hidden = !selB.orbit;
}
export function renderElementInspector(selE, ix) {
  $('inspElement').hidden = !selE;
  if (!selE) return;
  const n = selIds().length;
  $('eHead').textContent = n > 1 ? `${n} elements` : 'Element';
  $('eDel').title = n > 1 ? `Delete ${n} elements (⌫)` : 'Delete element (⌫)';
  renderTagChips($('eTags'), selE.tags, (t) => dispatch({ type: 'updateElement', id: selE.id, patch: { tags: selE.tags.filter((x) => x !== t) } }));
  if (document.activeElement !== $('eLabel')) $('eLabel').value = selE.label;
  syncRich('eDesc', selE.id, selE);
  for (const b of $('eIcons').children) b.setAttribute('aria-pressed', String((b.dataset.icon || null) === selE.icon));
  for (const b of $('eHues').children) b.setAttribute('aria-pressed', String(b.id === 'eFill' ? !!selE.fill : b.id === 'eGhost' ? !!selE.ghost : (b.dataset.hue || null) === selE.hue));
  for (const b of $('eText').children) b.setAttribute('aria-pressed', String(b.id === 'eStrike' ? !!selE.strike : (b.dataset.hue || null) === (selE.textHue ?? null)));
  $('eImgField').hidden = !selE.imageId;
  $('ePull').disabled = ix.members.get(selE.bubbleId).length < 2 && !ix.bubbles.get(selE.bubbleId).title;
}
function addTag(input, kind) {
  if (app.selection?.kind !== kind) throw new Error(`bug: tag input for ${kind} without that selection`);
  const raw = input.value;
  if (!raw.trim()) return;
  let tag;
  try { tag = normalizeTag(raw); } catch (err) { showError(err); return; }
  const ix = indexOf(app.scene);
  const map = { bubble: [ix.bubbles, 'updateBubble'], element: [ix.elements, 'updateElement'], link: [ix.links, 'updateLink'] }[kind];
  if (!map) throw new Error(`bug: tags on unknown kind ${kind}`);
  const cur = map[0].get(app.selection.id);
  input.value = '';
  if (cur.tags.includes(tag)) return;
  if (cur.tags.length >= LIMITS.tags) { showError(new UserError(`Each bubble, element or connection can have up to ${LIMITS.tags} tags.`)); return; }
  dispatch({ type: map[1], id: cur.id, patch: { tags: [...cur.tags, tag] } });
}
for (const [id, kind] of [['bTagIn', 'bubble'], ['eTagIn', 'element'], ['lTagIn', 'link']]) {
  $(id).addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' || ev.key === ',') { ev.preventDefault(); addTag(ev.target, kind); }
  });
  $(id).addEventListener('change', (ev) => { if (tagsInScene(app.scene).includes(ev.target.value.trim().toLowerCase())) addTag(ev.target, kind); });
}
(function buildElementHues() {
  const box = $('eHues');
  const fill = document.createElement('button');
  fill.type = 'button'; fill.className = 'btn'; fill.id = 'eFill'; fill.textContent = 'Fill'; fill.title = 'Fill the chip with its colour';
  fill.addEventListener('click', () => app.selection && dispatch({ type: 'updateElement', id: app.selection.id, patch: { fill: !indexOf(app.scene).elements.get(app.selection.id)?.fill } }));
  const ghost = document.createElement('button');
  ghost.type = 'button'; ghost.className = 'btn'; ghost.id = 'eGhost'; ghost.textContent = 'Ghost'; ghost.title = 'Ghost (wireframe): draw it faint, as something that was here or lives elsewhere';
  ghost.addEventListener('click', () => app.selection && dispatch({ type: 'updateElement', id: app.selection.id, patch: { ghost: !indexOf(app.scene).elements.get(app.selection.id)?.ghost } }));
  box.append(fill, ghost, ...[null, ...HUES].map((h) => swatchButton(h, h ?? 'Same as the bubble', () => app.selection && dispatch({ type: 'updateElement', id: app.selection.id, patch: { hue: h } }))));
})();
(function buildLabelStyle() {
  const box = $('eText');
  const set = (patch) => app.selection && dispatch({ type: 'updateElement', id: app.selection.id, patch });
  const strike = document.createElement('button');
  strike.type = 'button'; strike.className = 'btn icon'; strike.id = 'eStrike'; strike.title = 'Strikethrough'; strike.setAttribute('aria-label', 'Strikethrough');
  strike.innerHTML = '<s aria-hidden="true">S</s>';
  strike.addEventListener('click', () => set({ strike: !indexOf(app.scene).elements.get(app.selection.id)?.strike }));
  box.append(strike, ...[null, ...HUES].map((h) => swatchButton(h, h ? `${h} text` : 'Default text colour', () => set({ textHue: h }))));
})();
export function renderStageControls() {
  const st = app.scene.stage;
  syncRich('stDesc', `stage:${app.activeViewId}`, st);
  $('stGrid').checked = st.grid;
  $('stOpacity').disabled = st.color === null;
  if (document.activeElement !== $('stColor')) $('stColor').value = st.color ?? themeBg();
  if (document.activeElement !== $('stOpacity')) $('stOpacity').value = String(Math.round(st.opacity * 100));
  $('stOpacityOut').textContent = st.color === null ? 'theme' : `${Math.round(st.opacity * 100)}%`;
}
$('stGrid').addEventListener('change', (ev) => dispatch({ type: 'setStage', patch: { grid: ev.target.checked } }));
$('stColor').addEventListener('input', (ev) => { const c = ev.target.value.toLowerCase(); dispatch({ type: 'setStage', patch: { color: c === themeBg() ? null : c } }); });
$('stOpacity').addEventListener('input', (ev) => dispatch({ type: 'setStage', patch: { opacity: Number(ev.target.value) / 100 } }));
// Label and icon that new bubbles start with; set from the Add bubble drop-down. Only the icon is remembered in this browser.
app.newLook = (() => { try { const v = JSON.parse(localStorage.getItem('celldeck.newLook')); if (v && (v.icon === null || ICON_KEYS.includes(v.icon))) return { label: '', icon: v.icon }; } catch {} return { label: '', icon: null }; })();
const iconLabel = (icon) => icon ? ICONS[icon][0] : 'New';
const newElementLook = () => ({ label: app.newLook.label.trim() || iconLabel(app.newLook.icon), icon: app.newLook.icon });
function setNewLook(patch) {
  app.newLook = { ...app.newLook, ...patch };
  try { localStorage.setItem('celldeck.newLook', JSON.stringify({ icon: app.newLook.icon })); } catch {}
  for (const b of $('nbIcons').children) b.setAttribute('aria-pressed', String((b.dataset.icon || null) === app.newLook.icon));
}
(function buildAddMenu() {
  const grid = $('nbIcons');
  grid.append(...[null, ...ICON_KEYS].map((k) => iconButton(k, () => setNewLook({ icon: k }))));
  $('nbLabel').value = app.newLook.label;
  $('nbLabel').addEventListener('input', (ev) => setNewLook({ label: ev.target.value }));
  $('nbLabel').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') $('nbAdd').click(); });
  setNewLook({});
  $('addMenu').addEventListener('toggle', (ev) => {
    if (ev.newState !== 'open') return;
    const r = $('addBubble').getBoundingClientRect();
    Object.assign($('addMenu').style, { top: `${r.bottom + 6}px`, left: `${Math.max(16, Math.min(r.left, innerWidth - $('addMenu').offsetWidth - 16))}px` });
    $('nbLabel').focus(); $('nbLabel').select();
  });
  $('nbAdd').addEventListener('click', () => { $('addMenu').hidePopover(); $('addBubble').click(); });
})();
function centreWorld() { return { x: app.cam.x, y: app.cam.y }; }
/** Select a just-added element and put the cursor in its label, ready to retype. */
function focusNewElement(eid) {
  app.selection = { kind: 'element', id: eid };
  render();
  $('eLabel').focus(); $('eLabel').select();
}
/** A new one-element bubble at (x, y), free or orbiting hubId; its element is selected for naming. */
export function addBubble(x, y, hubId = null) {
  const bid = newId('bb'), eid = newId('el');
  const bubble = { id: bid, title: '', hue: nextHue(app.scene), x: Math.round(x), y: Math.round(y), orbit: hubId ? { hubId } : null, tags: [] };
  if (dispatch({ type: 'addBubble', bubble, elements: [newElement({ id: eid, ...newElementLook() })] })) focusNewElement(eid);
}
/** A new bubble on hubId's ring, in the widest gap. */
export function addAround(hubId) {
  const th = gapAngle(app.scene, app.rt, hubId);
  const hub = app.rt.bubbles[hubId];
  const ring = ringRadius(app.scene, hubId);
  addBubble(hub.x + ring * Math.cos(th), hub.y + ring * Math.sin(th), hubId);
}
/** Nearest spot to (x, y), spiralling out, where a one-element bubble clears every bubble on the stage. */
function freeSpot(x, y) {
  const r = slotLayout(1).R, live = Object.values(app.rt.bubbles).filter((b) => !b.dying);
  // ponytail: O(tries × bubbles) spiral scan; fine for the bubble limit.
  for (let i = 0; i < 2000; i++) {
    const d = 12 * Math.sqrt(i), th = i * 2.39996; // golden-angle spiral
    const p = { x: x + d * Math.cos(th), y: y + d * Math.sin(th) };
    if (live.every((b) => Math.hypot(p.x - b.x, p.y - b.y) >= bubbleRadius(app.scene, b.id) + r + 24)) return p; // target radius: b.r may still be growing
  }
  return { x, y };
}
$('addBubble').addEventListener('click', () => { const c = centreWorld(), p = freeSpot(c.x, c.y); addBubble(p.x, p.y); });
// Inspector drawer: hide it to give the stage the room (remembered per browser). The stage canvas follows via its ResizeObserver.
export function setInspector(on) {
  $('app').classList.toggle('insp-off', !on);
  $('inspToggle').setAttribute('aria-pressed', String(on));
  $('inspToggle').ariaLabel = $('inspToggle').title = $('inspHide').ariaLabel = $('inspHide').title = on ? 'Hide inspector (⌘.)' : 'Show inspector (⌘.)';
  $('inspHide').setAttribute('aria-expanded', String(on));
  try { localStorage.setItem('celldeck.insp', on ? 'on' : 'off'); } catch {}
}
setInspector((() => { try { return localStorage.getItem('celldeck.insp') !== 'off'; } catch { return true; } })());
$('inspHide').addEventListener('click', () => setInspector($('app').classList.contains('insp-off')));
$('inspToggle').addEventListener('click', () => setInspector($('app').classList.contains('insp-off')));
$('bTitle').addEventListener('input', (ev) => app.selection && dispatch({ type: 'updateBubble', id: app.selection.id, patch: { title: ev.target.value.slice(0, 40) } }));
$('bAddEl').addEventListener('click', () => {
  const eid = newId('el');
  if (dispatch({ type: 'addElement', bubbleId: app.selection.id, element: newElement({ id: eid, label: iconLabel(app.lastIcon), icon: app.lastIcon }) })) focusNewElement(eid);
});
$('bAround').addEventListener('click', () => addAround(app.selection.id));
$('bOrbit').addEventListener('click', () => { app.pick = 'orbit'; render(); });
$('bUnorbit').addEventListener('click', () => dispatch({ type: 'setOrbit', id: app.selection.id, hubId: null }));
$('bDel').addEventListener('click', () => dispatch({ type: 'deleteBubble', id: app.selection.id }));
wireRich('eDesc', (patch) => app.selection?.kind === 'element' && dispatch({ type: 'updateElement', id: app.selection.id, patch }));
wireRich('stDesc', (patch) => dispatch({ type: 'setStage', patch }));
$('eLabel').addEventListener('input', (ev) => app.selection && dispatch({ type: 'updateElement', id: app.selection.id, patch: { label: ev.target.value.slice(0, 60) } }));
// Enter on an element's label hands selection back to its bubble, ready for ⌘L to add the next one.
// Icon filter: the magnifier opens a search box that hides icons whose name doesn't match.
function filterIcons(q) {
  q = q.trim().toLowerCase();
  for (const b of $('eIcons').children) b.hidden = !!q && !(b.dataset.icon && (ICONS[b.dataset.icon][0].toLowerCase().includes(q) || b.dataset.icon.includes(q)));
}
function openIconFilter(open) {
  $('eIconQ').hidden = !open; $('eIconFind').setAttribute('aria-expanded', String(open));
  if (open) $('eIconQ').focus(); else { $('eIconQ').value = ''; filterIcons(''); }
}
$('eIconFind').addEventListener('click', () => openIconFilter($('eIconQ').hidden));
$('eIconQ').addEventListener('input', (ev) => filterIcons(ev.target.value));
$('eIconQ').addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape') { ev.stopPropagation(); openIconFilter(false); $('eIconFind').focus(); }
  else if (ev.key === 'Enter') { ev.preventDefault(); [...$('eIcons').children].find((b) => !b.hidden && b.dataset.icon)?.click(); }
});
$('eLabel').addEventListener('keydown', (ev) => {
  if (ev.key !== 'Enter' || ev.isComposing || app.selection?.kind !== 'element') return;
  ev.preventDefault(); ev.target.blur();
  app.selection = { kind: 'bubble', id: app.rt.elements[app.selection.id].bubbleId }; render();
});
$('eDel').addEventListener('click', deleteSelectedElements);
export function deleteSelectedElements() { dispatch({ type: 'batch', cmds: selIds().map((id) => ({ type: 'deleteElement', id })) }); app.multi = []; }
export function duplicateSelected() {
  if (app.selection?.kind !== 'element') throw new Error('bug: duplicate without a selected element');
  const src = app.selection.id;
  const id = newId('el');
  if (dispatch({ type: 'duplicateElement', id: src, newId: id }, { spawnFrom: { [id]: src } })) {
    app.selection = { kind: 'element', id };
    render();
  }
}
$('eDup').addEventListener('click', duplicateSelected);
/** Copy the selected bubble and its elements (not their connections) beside it; an orbiting bubble joins the same ring. */
export function duplicateBubble() {
  const ix = indexOf(app.scene);
  const b = ix.bubbles.get(app.selection.id);
  const bid = newId('bb');
  const els = ix.members.get(b.id).map((eid) => [newId('el'), ix.elements.get(eid)]);
  const dx = bubbleRadius(app.scene, b.id) * 2 + 40;
  const cmd = { type: 'addBubble', bubble: { ...b, id: bid, x: Math.round(b.x + dx), y: b.y }, elements: els.map(([id, e]) => ({ ...e, id })) };
  if (dispatch(cmd, { spawnFrom: Object.fromEntries(els.map(([id, e]) => [id, e.id])) })) {
    app.selection = { kind: 'bubble', id: bid };
    render();
  }
}
$('bDup').addEventListener('click', duplicateBubble);
export const toggleConnect = () => { app.pick = app.pick === 'connect' ? null : 'connect'; render(); };
$('connect').addEventListener('click', toggleConnect);
$('lLabel').addEventListener('input', (ev) => dispatch({ type: 'updateLink', id: selectedLinkId(), patch: { label: ev.target.value.slice(0, 60) } }));
for (const b of $('lHead').children) b.addEventListener('click', () => dispatch({ type: 'updateLink', id: selectedLinkId(), patch: { head: b.dataset.v } }));
for (const b of $('lDash').children) b.addEventListener('click', () => dispatch({ type: 'updateLink', id: selectedLinkId(), patch: { dash: b.dataset.v } }));
$('lElastic').addEventListener('change', (ev) => dispatch({ type: 'updateLink', id: selectedLinkId(), patch: { elasticity: ev.target.checked ? Number($('lElasticity').value) : 0 } }));
$('lOpacity').addEventListener('input', (ev) => dispatch({ type: 'updateLink', id: selectedLinkId(), patch: { opacity: Number(ev.target.value) / 100 } }));
$('lElasticity').addEventListener('input', (ev) => dispatch({ type: 'updateLink', id: selectedLinkId(), patch: { elasticity: Number(ev.target.value) } }));
$('lReverse').addEventListener('click', () => {
  const l = indexOf(app.scene).links.get(selectedLinkId());
  dispatch({ type: 'updateLink', id: l.id, patch: { from: l.to, to: l.from } });
});
$('lDel').addEventListener('click', () => dispatch({ type: 'deleteLink', id: selectedLinkId() }));
$('eNoImg').addEventListener('click', () => dispatch({ type: 'updateElement', id: app.selection.id, patch: { imageId: null } }));
$('ePull').addEventListener('click', () => {
  const id = app.selection.id;
  const e = app.rt.elements[id];
  const b = app.rt.bubbles[e.bubbleId];
  const dx = e.x - b.x, dy = e.y - b.y, d = Math.hypot(dx, dy) || 1;
  const u = d < 1 ? { x: 1, y: 0 } : { x: dx / d, y: dy / d };
  const dist = bubbleRadius(app.scene, e.bubbleId) + K.SINGLE_R + 90;
  dispatch({ type: 'detachElement', id, newBubbleId: newId('bb'), x: Math.round(b.x + u.x * dist), y: Math.round(b.y + u.y * dist), hue: nextHue(app.scene) });
});
