// Saved views: create, update, reorder, navigate; the view chips.
import { buildSteps, clamp, freezeScene, ownedScene, presentedScene } from '../core.js';
import { $, dragReorder, newId } from './dom.js';
import { storeWrite } from './persist.js';
import { app, render, roundCam, setParams, setScene } from './state.js';

// ---------- views ----------
export function saveView() {
  const id = newId('v');
  storeWrite('save the view', () => app.store.createView({ id, name: `View ${app.views.length + 1}`, scene: freezeScene(app.scene, app.rt), camera: roundCam(app.cam) }));
  goToView(id);
}
export function updateView(patch) {
  if (!app.activeViewId) throw new Error('bug: no active view to update');
  storeWrite('update the view', () => app.store.updateView(app.activeViewId, patch));
}
function moveView(dir) {
  if (app.activeViewId) storeWrite('reorder', () => app.store.moveView(app.activeViewId, dir));
}
let deleteArmed = null;
function deleteView() {
  const v = app.views.find((x) => x.id === app.activeViewId);
  if (!v) return;
  if (deleteArmed !== v.id) {
    deleteArmed = v.id; $('vDel').textContent = 'Confirm delete';
    setTimeout(() => { deleteArmed = null; $('vDel').textContent = 'Delete'; }, 3000);
    return;
  }
  deleteArmed = null; $('vDel').textContent = 'Delete';
  storeWrite('delete the view', () => app.store.deleteView(v.id));
  setParams({ view: null });
}
export function goToView(id) {
  const v = app.views.find((x) => x.id === id);
  if (!v) throw new Error(`bug: unknown view ${id}`);
  app.build = null;
  app.activeViewId = id;
  app.selection = null;
  setScene(presentedScene(app.views, id), { history: app.mode === 'edit' });
  if (app.mode === 'present') { app.past = []; app.future = []; } // undo in present stays within the current slide
  app.cam = { ...v.camera };
  setParams({ view: id });
  render();
}
export function stepView(dir) {
  if (!app.views.length) return;
  const i = app.views.findIndex((x) => x.id === app.activeViewId);
  if (app.mode === 'present' && app.navMode === 'step') {
    const b = app.build;
    if (b) {
      const k = b.i + dir;
      if (k < 0) goToView(app.activeViewId); // back past the first step: the view we started from
      else if (k >= b.steps.length - 1) goToView(b.toId); // the last step is the next view itself
      else { b.i = k; showBuildStep(); }
      return;
    }
    const next = dir > 0 && i >= 0 ? app.views[i + 1] : null;
    let steps = [];
    try { if (next) steps = buildSteps(freezeScene(app.scene, app.rt), presentedScene(app.views, next.id)); } catch (err) { console.error(err); } // fall back to a jump
    if (steps.length > 1) {
      app.build = { toId: next.id, steps, i: 0 };
      app.cam = { ...next.camera };
      showBuildStep();
      return;
    }
  }
  const j = i < 0 ? 0 : clamp(i + dir, 0, app.views.length - 1);
  if (j !== i) goToView(app.views[j].id);
}
function showBuildStep() {
  app.selection = null;
  setScene(app.build.steps[app.build.i], { history: false });
  app.past = []; app.future = [];
  render();
}
export function toggleNavMode() {
  app.navMode = app.navMode === 'step' ? 'jump' : 'step';
  try { localStorage.setItem('celldeck.nav', app.navMode); } catch {}
  if (app.build) goToView(app.build.toId); // switching mid-build finishes it
  else render();
}
/** The footer's view chips and the active view's name box. */
export function renderViewChips() {
  const chips = $('chips');
  chips.replaceChildren();
  if (!app.views.length) {
    const p = document.createElement('span');
    p.className = 'empty';
    p.textContent = 'No views yet. Arrange the stage, then Save as new.';
    chips.append(p);
  }
  app.views.forEach((v, i) => {
    const b = viewChip(v, i);
    b.title = 'Click to show · drag to reorder';
    b.dataset.i = String(i);
    b.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0 || app.mode !== 'edit') return;
      dragReorder(ev, b, [...chips.querySelectorAll('.chip')], chips, 'x', (_, to) => storeWrite('reorder', () => app.store.moveViewTo(v.id, to)), 5);
    });
    b.addEventListener('click', (ev) => { if (b.dataset.dragged) { ev.preventDefault(); return; } goToView(v.id); });
    chips.append(b);
  });
  const active = app.views.find((v) => v.id === app.activeViewId);
  $('vedit').hidden = !active;
  if (active && document.activeElement !== $('vName')) $('vName').value = active.name;
}
/** A numbered chip button for view v at index i. */
function viewChip(v, i) {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'chip';
  b.setAttribute('aria-current', String(v.id === app.activeViewId));
  const n = document.createElement('span'); n.className = 'n'; n.textContent = String(i + 1);
  const t = document.createElement('span'); t.textContent = v.name;
  b.append(n, t);
  return b;
}
// Save button: "Save*" in primary style while the stage differs from the selected view. Runs every frame, so it
// only re-compares when the scene, the view or the camera actually changed.
// Orbiting bubbles' x/y are ignored: they sit on their ring, and freezing the scene on save rewrites them.
const sceneSig = (scene) => JSON.stringify({ ...scene, bubbles: scene.bubbles.map((b) => (b.orbit ? { ...b, x: 0, y: 0 } : b)) });
let saveMemo = [];
export function renderSaveState() {
  const active = app.mode === 'edit' ? app.views.find((v) => v.id === app.activeViewId) : null;
  const memo = [app.scene, active, app.cam.x, app.cam.y, app.cam.zoom];
  if (memo.every((v, i) => v === saveMemo[i])) return;
  saveMemo = memo;
  const cam = roundCam(app.cam), saved = active && roundCam(active.camera); // hand-written files may hold unrounded cameras
  const dirty = !!active && (cam.x !== saved.x || cam.y !== saved.y || cam.zoom !== saved.zoom || sceneSig(app.scene) !== sceneSig(presentedScene(app.views, active.id)));
  const b = $('vUpdate');
  b.textContent = dirty ? 'Save*' : 'Save';
  b.classList.toggle('primary', dirty);
  b.setAttribute('aria-label', dirty ? 'Save (unsaved changes)' : 'Save');
  $('vSave').classList.toggle('primary', !active); // one primary at a time: Save as new only leads when no view is selected
}
// ---------- presenter views strip ----------
export function renderPresentStrip() {
  const on = app.mode === 'present' && app.views.length > 0;
  $('pstrip').hidden = !on;
  if (!on) return;
  $('pstrip').replaceChildren(...app.views.map((v, i) => {
    const b = viewChip(v, i);
    b.addEventListener('click', () => goToView(v.id));
    return b;
  }));
  $('pstrip').querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
$('vSave').addEventListener('click', saveView);
$('vUpdate').addEventListener('click', () => updateView({ scene: ownedScene(app.views, app.activeViewId, freezeScene(app.scene, app.rt)), camera: roundCam(app.cam) }));
$('vLeft').addEventListener('click', () => moveView(-1));
$('vRight').addEventListener('click', () => moveView(1));
$('vDel').addEventListener('click', deleteView);
$('vName').addEventListener('change', (ev) => updateView({ name: ev.target.value.trim().slice(0, 60) || 'Untitled view' }));
