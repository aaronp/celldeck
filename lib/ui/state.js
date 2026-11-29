// The only mutable app state, the scene-change and render hooks, dispatch and undo.
import { EMPTY_DECK, EMPTY_FILTER, applyCommand, createRuntime, freezeScene, indexOf, syncRuntime } from '../core.js';
import { $ } from './dom.js';
import { readTheme } from './theme.js';

export const app = {
  scene: EMPTY_DECK.scene,
  downloadName: 'deck.json', // file name for plain downloads; Save as changes it where there is no file picker
  build: null, // present mode, step navigation: { toId, steps: [scene], i } while building toward the next view
  navMode: (() => { try { return localStorage.getItem('celldeck.nav') === 'jump' ? 'jump' : 'step'; } catch { return 'step'; } })(),
  fileHandle: null, // FileSystemFileHandle the deck was opened from or saved as; Download writes back to it
  rt: createRuntime(EMPTY_DECK.scene, EMPTY_DECK.camera),
  cam: { ...EMPTY_DECK.camera },
  past: [], future: [],
  selection: null,
  multi: [], // shift-clicked element ids; counts only while it includes the selected element
  mode: 'edit',
  pick: null,
  drag: null,
  dropTargetId: null,
  dropCell: null, // with dropTargetId: the inner cell number the drop lands in, or 'new' (⌘/Ctrl held) for a new cell
  views: [],
  activeViewId: null,
  carry: (() => { try { return localStorage.getItem('celldeck.carry') === 'on'; } catch { return false; } })(), // Save slide also carries changed settings to later slides
  recording: false, // edit mode: button presses are appended to the active view's presses
  recordFresh: false, // Record just went on: the first press reloads the slide's snapshot if the stage differs
  filter: EMPTY_FILTER,
  packets: [],
  pressAt: 0, // present mode: how many of the active slide's presses have played
  caption: [], // present mode: { label, steps } for each message the playing press has run, oldest first
  captionTrigger: null, // the trigger of the playing press; deliveries under it are captioned
  pulses: [], // { id, start }: an element that just fired one of its own actions
  msgDraft: null, // { at: { kind: 'link' | 'element', id }, messageId | null, actions } while the message editor is open
  filterOpen: false,
  presentStash: null,
  store: null, persist: false, unsaved: false, unsub: null,
  library: null, // the saved decks in this browser (lib/library.js), or null when storage is unavailable
  docId: null, // the saved deck the working copy was opened from or last saved to; null is Untitled
  openedName: null, // the file name (without .json) an Untitled deck was opened from, for Save as
  saveState: 'saved',
  cleanViews: '[]', // JSON of the views as last opened or downloaded, for the unsaved-changes check
  newLook: null, // { label, icon } new bubbles start with (set from the Add bubble menu)
  lastIcon: null, // icon last picked in the element panel; Add element starts with it
  theme: readTheme(),
};
// Hooks that let other parts react to scene changes and re-render without importing each other.
const sceneListeners = [];
/** Call fn(next, prev) after every scene change. */
export const onSceneChange = (fn) => { sceneListeners.push(fn); };
let renderFn = () => {};
/** Register the whole-UI render; render() runs it (synchronously, so callers can focus what it shows). */
export const setRender = (fn) => { renderFn = fn; };
export const render = () => renderFn();
export function showError(err) {
  const msg = err instanceof Error ? err.message : String(err);
  console.error(err);
  // The banner sits behind an open modal, so the step dialog shows its own problems.
  if ($('stepDlg').open) { $('stepErr').textContent = msg; $('stepErr').hidden = false; return; }
  $('bannerKind').textContent = 'Problem: ';
  $('banner').classList.remove('note');
  $('bannerText').textContent = msg;
  $('banner').hidden = false;
}
/** A neutral note in the banner (not a problem): it clears itself after a few seconds unless replaced. */
let noteTimer = null;
export function showNote(msg) {
  $('bannerKind').textContent = 'Note: ';
  $('banner').classList.add('note');
  $('bannerText').textContent = msg;
  $('banner').hidden = false;
  clearTimeout(noteTimer);
  noteTimer = setTimeout(() => { if ($('banner').classList.contains('note')) $('banner').hidden = true; }, 4000);
}
$('bannerClose').addEventListener('click', () => { $('banner').hidden = true; });
export function setScene(next, { history, hints = {} }) {
  if (next === app.scene) return;
  const prev = app.scene;
  app.rt = syncRuntime(app.rt, app.scene, next, hints);
  if (history) {
    app.past = [...app.past.slice(-99), app.scene];
    app.future = [];
  }
  app.scene = next;
  const ix = indexOf(next);
  if (app.selection && !({ bubble: ix.bubbles, element: ix.elements, link: ix.links }[app.selection.kind]).has(app.selection.id)) app.selection = null;
  app.multi = app.multi.filter((id) => ix.elements.has(id));
  for (const fn of sceneListeners) fn(next, prev);
  render();
}
export function dispatch(cmd, hints = {}) {
  try {
    const frozen = freezeScene(app.scene, app.rt);
    setScene(applyCommand(frozen, cmd), { history: true, hints }); // present mode has its own short-lived history
    return true;
  } catch (err) {
    showError(err);
    return false;
  }
}
/** Every selected element: the shift-click group, or just the selected element. */
export const selIds = () => app.selection?.kind !== 'element' ? [] : app.multi.includes(app.selection.id) ? app.multi : [app.selection.id];
export function undo() {
  if (!app.past.length) return;
  const prev = app.past[app.past.length - 1];
  app.past = app.past.slice(0, -1);
  app.future = [app.scene, ...app.future];
  setScene(prev, { history: false });
}
export function redo() {
  if (!app.future.length) return;
  const [nxt, ...rest] = app.future;
  app.future = rest;
  app.past = [...app.past, app.scene];
  setScene(nxt, { history: false });
}
// Orbiting bubbles' x/y are ignored: they sit on their ring, and freezing the scene on save rewrites them.
export const sceneSig = (scene) => JSON.stringify({ ...scene, bubbles: scene.bubbles.map((b) => (b.orbit ? { ...b, x: 0, y: 0 } : b)) });
export const params = new URLSearchParams(location.search);
export const roundCam = (c) => ({ x: Math.round(c.x), y: Math.round(c.y), zoom: Math.round(c.zoom * 1000) / 1000 });
/** ?src=<deck.json url>  ?view=<view id or name>  ?present — shareable links into a deck. */
export function setParams(kv) {
  const q = new URLSearchParams(location.search);
  for (const [k, v] of Object.entries(kv)) v === null ? q.delete(k) : q.set(k, v);
  const s = q.toString().replace(/%2F/gi, '/').replace(/%3A/gi, ':').replace(/=(&|$)/g, '$1');
  history.replaceState(null, '', location.pathname + (s ? `?${s}` : '') + location.hash);
}
export const selectedLinkId = () => {
  if (app.selection?.kind !== 'link') throw new Error('bug: connection control used without a selected connection');
  return app.selection.id;
};
