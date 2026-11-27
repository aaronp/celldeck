// Saving and loading: the deck store, autosave, files and URLs.
import { UserError, createRuntime, freezeScene, parseDeck } from '../core.js';
import { createDeckStore, memoryStorage } from '../store.js';
import { $ } from './dom.js';
import { app, onSceneChange, render, roundCam, setParams, showError } from './state.js';

// ---------- persistence ----------
// The deck lives in a DeckStore (lib/store.js): localStorage normally, or memory when opened from ?src=
// so a shared deck never overwrites local work. Download writes deck.json; Open replaces the local deck.
const STORAGE_KEY = 'celldeck:deck:v1';
let saveTimer = null;
export function setStatus() {
  $('status').textContent =
    app.saveState === 'error' ? 'Save failed'
    : app.persist ? (app.saveState === 'dirty' ? 'Unsaved changes' : 'Saved in this browser')
    : app.unsaved ? 'Changed · Download to keep' : 'Not saved in this browser';
}
onSceneChange(() => scheduleSave());
export function scheduleSave() {
  if (!app.store || app.mode !== 'edit') return;
  app.saveState = 'dirty'; setStatus();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveWorking, 700);
}
export function saveWorking() {
  clearTimeout(saveTimer);
  if (!app.store || app.mode !== 'edit') return;
  storeWrite('save the stage', () => app.store.saveStage({ scene: freezeScene(app.scene, app.rt), camera: roundCam(app.cam) }));
}
/** Run one store write; failures (quota, invalid data) are shown, never swallowed. */
export function storeWrite(what, f) {
  try { f(); app.saveState = 'saved'; }
  catch (err) { app.saveState = 'error'; showError(new UserError(`Could not ${what}: ${err?.message ?? err}`)); }
  setStatus();
}
/** The browser's deck store, or null (with the reason shown) when storage is unavailable or holds a broken deck. */
export function localStore() {
  try { return createDeckStore(localStorage, STORAGE_KEY); }
  catch (err) { showError(new UserError(`${err?.message ?? err} Working in memory only; Download to keep changes.`)); return null; }
}
export function useStore(store, persist) {
  app.unsub?.();
  app.store = store; app.persist = persist; app.unsaved = false;
  app.cleanViews = JSON.stringify(store.get().views);
  const deck = store.get();
  app.scene = deck.scene;
  app.rt = createRuntime(deck.scene, deck.camera);
  app.cam = { ...deck.camera };
  app.past = []; app.future = [];
  app.selection = null; app.activeViewId = null;
  app.views = deck.views;
  app.saveState = 'saved';
  app.unsub = store.subscribe((d) => {
    app.views = d.views;
    // ponytail: only view edits count as unsaved; clicking through views also moves the stage, and that shouldn't nag on leave.
    app.unsaved = !app.persist && JSON.stringify(d.views) !== app.cleanViews;
    if (app.activeViewId && !d.views.some((v) => v.id === app.activeViewId)) app.activeViewId = null;
    render();
  });
  render(); setStatus();
}
/** Fetches and parses a deck; `writable` when the server (the `celldeck` CLI) accepts a PUT back to the same URL. */
export async function fetchDeck(raw) {
  const url = new URL(raw, location.href);
  let res;
  try { res = await fetch(url); } catch (err) { throw new UserError(`Could not fetch ${url.href} (${err.message}). A deck on another site must allow CORS.`); }
  if (!res.ok) throw new UserError(`Could not fetch ${url.href}: HTTP ${res.status}`);
  let json;
  try { json = await res.json(); } catch { throw new UserError(`${url.href} is not JSON.`); }
  return { deck: parseDeck(json, url.pathname.split('/').pop() || url.href), writable: res.headers.get('x-celldeck-writable') === '1' };
}
/**
 * A file handle (the shape downloadDeck uses) that PUTs the deck back to the URL it came from.
 * Only the `celldeck` CLI server offers one: it marks the deck it serves with x-celldeck-writable.
 */
export function putHandle(url) {
  return {
    name: decodeURIComponent(url.pathname.split('/').pop() || url.href),
    createWritable: async () => {
      let body = '';
      return {
        write: async (t) => { body += t; },
        close: async () => {
          const res = await fetch(url, { method: 'PUT', body, headers: { 'content-type': 'application/json' } });
          if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`.trim());
        },
      };
    },
  };
}
/** Open a deck from a file or URL: it replaces the deck saved in this browser, and ?src= is dropped. */
export function openDeck(deck) {
  if (app.persist && !confirm('Replace the deck saved in this browser? Download it first to keep a copy.')) return false;
  let store = null;
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(deck)); store = localStore(); } catch (err) { showError(new UserError(`Could not save to this browser (${err.message}). Working in memory only.`)); }
  useStore(store ?? createDeckStore(memoryStorage(), 'deck', deck), !!store);
  setParams({ src: null, view: null, present: null });
  if (location.hash.startsWith('#deck=')) history.replaceState(null, '', location.pathname + location.search);
  return true;
}
// File System Access API (Chromium): opening a file through it keeps a handle, so Download writes back to that file.
// Elsewhere Download is a normal browser download, and Save as asks for the file name first.
const canSaveAs = 'showSaveFilePicker' in window;
export const JSON_TYPES = [{ description: 'Cell Deck', accept: { 'application/json': ['.json'] } }];
export function setFileHandle(h) {
  app.fileHandle = h ?? null;
  $('downloadTxt').textContent = app.fileHandle ? `Save to ${app.fileHandle.name}` : 'Download deck.json';
}
export async function downloadDeck(saveAs = false) {
  if (app.mode === 'edit') saveWorking();
  const text = JSON.stringify(app.store.get(), null, 2) + '\n';
  try {
    if (saveAs && canSaveAs) setFileHandle(await showSaveFilePicker({ suggestedName: app.fileHandle?.name ?? app.downloadName, types: JSON_TYPES }));
    else if (saveAs) {
      // No file picker here (Safari, Firefox, insecure origin, iframe): ask for a name and download under it.
      const name = prompt('Save as', app.downloadName)?.trim();
      if (!name) return;
      app.downloadName = /\.json$/i.test(name) ? name : `${name}.json`;
    }
    if (app.fileHandle) {
      if ((await app.fileHandle.requestPermission?.({ mode: 'readwrite' })) === 'denied') throw new UserError(`No permission to write ${app.fileHandle.name}. Use Save as.`);
      const w = await app.fileHandle.createWritable();
      await w.write(text); await w.close();
    } else {
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      const a = Object.assign(document.createElement('a'), { href: url, download: app.downloadName });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 0);
    }
  } catch (err) {
    if (err?.name !== 'AbortError') showError(new UserError(`Could not save: ${err?.message ?? err}`));
    return;
  }
  app.cleanViews = JSON.stringify(app.store.get().views); app.unsaved = false; setStatus();
}
window.addEventListener('beforeunload', (ev) => { if (!app.persist && app.unsaved) ev.preventDefault(); });
