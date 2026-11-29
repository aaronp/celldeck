// Saved views: create, update, reorder, navigate; the view chips.
import { UserError, buildSteps, carryForward, clamp, findMessage, fitPresses, freezeScene, ownedScene, playPress, presentedScene } from '../core.js';
import { $, dragReorder, newId } from './dom.js';
import { storeWrite } from './persist.js';
import { app, render, roundCam, sceneSig, setParams, setScene, showError, showNote } from './state.js';

export function saveView() {
  const id = newId('v');
  storeWrite('save the view', () => app.store.createView({ id, name: `View ${app.views.length + 1}`, scene: freezeScene(app.scene, app.rt), camera: roundCam(app.cam) }));
  goToView(id);
}
export function updateView(patch) {
  if (!app.activeViewId) throw new Error('bug: no active view to update');
  const v = app.views.find((x) => x.id === app.activeViewId);
  // A new snapshot keeps only the recorded presses that still fit it; each one dropped gets a note.
  const fit = patch.scene && v?.presses?.length ? fitPresses(patch.scene, v.presses, v.scene) : null;
  // ...and they must still replay from it, or the slide can't present (the end of a recording is not its start).
  const stuck = fit && replayPresses(patch.scene, fit.kept).fail;
  if (stuck) { showError(new UserError(`Not saved: from this stage, ${stuck} Reselect the slide to get back to its start, or use New slide.`)); return; }
  const own = fit ? { ...patch, presses: fit.kept } : patch;
  const dropped = fit ? fit.dropped.map((d) => d.note) : [];
  if (app.carry && patch.scene && v) {
    // Carry forward: the settings changed here reach the same items on later slides, all in one write.
    const i = app.views.indexOf(v);
    const here = app.views.map((x, j) => (j === i ? { ...x, ...own, id: x.id } : x));
    const { views, changed } = carryForward(here, i, v.scene, patch.scene);
    const checked = views.map((x, j) => {
      if (j <= i || x === here[j] || !x.presses?.length) return x;
      const f = fitPresses(x.scene, x.presses, here[j].scene);
      dropped.push(...f.dropped.map((d) => d.note));
      return f.dropped.length ? { ...x, presses: f.kept } : x;
    });
    storeWrite('update the slides', () => app.store.replace({ ...app.store.get(), views: checked }));
    if (app.saveState === 'error') return; // nothing was saved: the write's own error stays on show
    const updated = changed ? `Updated ${changed} later slide${changed === 1 ? '' : 's'}.` : '';
    if (dropped.length) showError(new UserError([updated, ...dropped].filter(Boolean).join(' ')));
    else if (updated) showNote(updated.slice(0, -1));
    return;
  }
  storeWrite('update the view', () => app.store.updateView(app.activeViewId, own));
  if (app.saveState !== 'error' && dropped.length) showError(new UserError(dropped.join(' ')));
}
export function setCarry(on) {
  app.carry = on;
  try { localStorage.setItem('celldeck.carry', on ? 'on' : 'off'); } catch {}
  render();
}
/** Play presses one after another from scene: the end scene, or (fail) which press can't replay and why. */
export function replayPresses(scene, presses) {
  const seed = newId('r');
  let s = scene;
  for (const [k, p] of presses.entries()) {
    try { s = playPress(s, p, `${seed}-${k}-`); } catch (err) {
      if (!(err instanceof UserError)) throw err;
      return { scene: s, fail: `press ${k + 1} (“${findMessage(scene, p.at, p.messageId)?.msg.label ?? p.messageId}”) can't replay — ${err.message}` };
    }
  }
  return { scene: s, fail: '' };
}
/** Save the stage over the active view (button and ⌘S); refused while recording, which would save the end state as the start. */
export function saveOver() {
  if (app.recording) { showError(new UserError('Stop recording to save over this slide.')); return; }
  updateView({ scene: ownedScene(app.views, app.activeViewId, freezeScene(app.scene, app.rt)), camera: roundCam(app.cam) });
}
export function setRecording(on) {
  app.recording = on;
  app.recordFresh = on;
  render();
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
  app.pressAt = 0; app.caption = []; app.captionTrigger = null;
  app.packets = []; // a chain still travelling belongs to the stage being left
  if (app.recording) setRecording(false);
  app.activeViewId = id;
  app.selection = null;
  setScene(presentedScene(app.views, id), { history: app.mode === 'edit' });
  if (app.mode === 'present') { app.past = []; app.future = []; } // undo in present stays within the current slide
  app.cam = { ...v.camera };
  setParams({ view: id });
  render();
}
// messages.js registers playNextPress here (it imports this module, so this one can't import it back).
let playNextPress = () => false;
export const setPressPlayer = (fn) => { playNextPress = fn; };
export function stepView(dir) {
  if (!app.views.length) return;
  const i = app.views.findIndex((x) => x.id === app.activeViewId);
  if (app.mode === 'present' && !app.build) {
    if (dir > 0 && playNextPress()) return;
    if (dir < 0 && app.pressAt > 0) { goToView(app.activeViewId); return; } // restart the slide from its snapshot
  }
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
  app.caption = []; app.captionTrigger = null; // the caption belongs to the slide being left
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
    p.textContent = 'No views yet. Arrange the stage, then New slide.';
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
  if (!active) app.recording = false; // leaving the slide stops recording
  if (active && document.activeElement !== $('vName')) $('vName').value = active.name;
  const n = active?.presses?.length ?? 0;
  $('vCarry').setAttribute('aria-pressed', String(app.carry));
  $('vRec').setAttribute('aria-pressed', String(app.recording));
  $('vRec').textContent = app.recording ? '● Recording' : 'Record';
  $('vRecN').textContent = `${n} ${n === 1 ? 'press' : 'presses'}`;
  $('vRecN').hidden = !app.recording && !n;
  $('vClear').disabled = !n;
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
// Save slide button: "Save slide*" in primary style while the stage differs from the selected view. Runs every frame, so it
// only re-compares when the scene, the view or the camera actually changed.
// Orbiting bubbles' x/y are ignored (sceneSig).
let saveMemo = [];
export function renderSaveState() {
  const active = app.mode === 'edit' ? app.views.find((v) => v.id === app.activeViewId) : null;
  const memo = [app.scene, active, app.cam.x, app.cam.y, app.cam.zoom, app.recording];
  if (memo.every((v, i) => v === saveMemo[i])) return;
  saveMemo = memo;
  const cam = roundCam(app.cam), saved = active && roundCam(active.camera); // hand-written files may hold unrounded cameras
  const dirty = !!active && (cam.x !== saved.x || cam.y !== saved.y || cam.zoom !== saved.zoom || sceneSig(app.scene) !== sceneSig(presentedScene(app.views, active.id)));
  const b = $('vUpdate');
  b.disabled = app.recording;
  b.title = app.recording ? 'Stop recording to save over this slide' : 'Save the stage into this view (⌘S)';
  b.textContent = dirty ? 'Save slide*' : 'Save slide';
  b.classList.toggle('primary', dirty);
  b.setAttribute('aria-label', dirty ? 'Save slide (unsaved changes)' : 'Save slide');
  $('vSave').classList.toggle('primary', !active); // one primary at a time: New slide only leads when no view is selected
}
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
$('vUpdate').addEventListener('click', saveOver);
$('vRec').addEventListener('click', () => setRecording(!app.recording));
$('vCarry').addEventListener('click', () => setCarry(!app.carry));
$('vClear').addEventListener('click', () => { updateView({ presses: [] }); app.recordFresh = app.recording; }); // the next recorded press is press 1 again
$('vLeft').addEventListener('click', () => moveView(-1));
$('vRight').addEventListener('click', () => moveView(1));
$('vDel').addEventListener('click', deleteView);
$('vName').addEventListener('change', (ev) => updateView({ name: ev.target.value.trim().slice(0, 60) || 'Untitled view' }));
