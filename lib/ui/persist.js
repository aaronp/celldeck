// Saving and loading: the working copy and its autosave, the saved decks (Save, Save as), files and URLs.
import { UserError, createRuntime, freezeScene, parseDeck } from '../core.js';
import { createLibrary } from '../library.js';
import { createDeckStore, memoryStorage } from '../store.js';
import { $ } from './dom.js';
import { app, onSceneChange, render, roundCam, sceneSig, setParams, showError } from './state.js';

// The working copy lives in a DeckStore (lib/store.js): localStorage normally, or memory when opened from ?src= or
// a #deck= link, so a shared deck never overwrites local work. Saved decks are named documents in app.library;
// celldeck:current names the one the working copy belongs to. Unsaved changes are computed, never stored.
const STORAGE_KEY = 'celldeck:deck:v1';
const CURRENT_KEY = 'celldeck:current';
app.library = (() => { try { return createLibrary(localStorage); } catch { return null; } })();
let saveTimer = null;

let listWarned = false;
/** The saved decks' index; a damaged one counts as empty (its error shown once), so the working copy still loads. */
export function docList() {
  try { const l = app.library?.list() ?? []; listWarned = false; return l; }
  catch (err) { if (!listWarned) { listWarned = true; showError(err); } return []; }
}
const docName = (id) => (id && docList().find((e) => e.id === id)?.name) || null;
/** The deck named by celldeck:current, if it is still saved; else null (Untitled). */
export function currentDocId() {
  let id = null;
  try { id = JSON.parse(localStorage.getItem(CURRENT_KEY) ?? 'null')?.docId ?? null; } catch {}
  return docName(id) ? id : null;
}
function setDocId(id) {
  app.docId = id;
  if (!app.persist) return; // memory mode never touches the browser's marker
  try { localStorage.setItem(CURRENT_KEY, JSON.stringify({ docId: id })); }
  catch (err) { showError(new UserError(`Could not remember the current deck (${err?.message ?? err}).`)); }
}
const deckSig = (d) => sceneSig(d.scene) + JSON.stringify(d.views);
let docMemo = { id: null, sig: null }; // the signature of a saved deck, so the status needn't reload it on every edit
function docSig(id) {
  if (docMemo.id !== id) {
    let sig = null;
    try { sig = deckSig(app.library.load(id)); } catch {} // a broken document counts as Untitled
    docMemo = { id, sig };
  }
  return docMemo.sig;
}
/** After a rename or delete in the Open submenu: forget the memo, drop a deleted current deck (now Untitled), redo the status. */
export function docsChanged(removedId = null) {
  docMemo = { id: null, sig: null };
  if (removedId && removedId === app.docId) setDocId(null);
  setStatus();
}
/** deck (or null when unreadable) differs from the saved deck docId; an Untitled deck is dirty unless empty. */
function dirtyAgainst(deck, docId) {
  if (!deck) return true;
  const sig = docName(docId) ? docSig(docId) : null;
  return sig === null ? !!(deck.scene?.bubbles?.length || deck.views?.length) : deckSig(deck) !== sig;
}
/** The browser's working copy and its document, read from storage (what memory mode would discard). */
function browserWorking() {
  let raw = null;
  try { raw = localStorage.getItem(STORAGE_KEY); } catch {}
  if (raw === null) return null;
  let deck = null;
  try { deck = JSON.parse(raw); } catch {}
  return { deck, docId: currentDocId() };
}
/** Unsaved changes in the browser's working copy: the live stage normally, or (example or link) what storage holds. */
export function isDirty() {
  const w = app.persist ? { deck: { scene: app.scene, views: app.views }, docId: app.docId } : browserWorking();
  return !!w && dirtyAgainst(w.deck, w.docId);
}
let memorySig = null; // an example or link's deck signature as it loaded (memory mode only)
/** An example or link changed since it loaded (camera and orbiting aside, as for isDirty). */
const memoryDirty = () => !app.persist && memorySig !== null && deckSig({ scene: app.scene, views: app.views }) !== memorySig;
/**
 * True when nothing unsaved would be lost, or the user agrees to lose it: the edited example or link and the browser's
 * working copy, named in one prompt. saving: Save as is keeping the example's changes, so only the browser copy counts.
 */
export function confirmDiscard({ saving = false } = {}) {
  const lost = [];
  if (!saving && memoryDirty()) lost.push(untitledName('this link'));
  if (isDirty()) lost.push(docName(app.persist ? app.docId : currentDocId()) ?? 'Untitled');
  return !lost.length || confirm(`Discard unsaved changes to “${lost.join('” and “')}”?`);
}
/** An Untitled deck's suggested name: the example's menu title, else the opened file's name, else fallback. */
function untitledName(fallback = 'Untitled') {
  const src = new URLSearchParams(location.search).get('src');
  const a = src && [...document.querySelectorAll('#fileMenu a')].find((x) => new URL(x.href).searchParams.get('src') === src);
  return a?.textContent.trim() || app.openedName || fallback;
}
export function setStatus() {
  if (!app.store) return; // still booting
  const name = docName(app.docId);
  $('status').textContent =
    app.saveState === 'error' ? 'Save failed'
    : !app.persist ? `${untitledName()} · Example — Save as to keep`
    : isDirty() ? `${name ?? 'Untitled'} · Unsaved changes`
    : name ? `${name} · Saved` : 'Untitled';
}
/** The deck as it stands now, stage included. */
const currentDeck = () => ({ ...app.store.get(), scene: freezeScene(app.scene, app.rt), camera: roundCam(app.cam) });
/** Write deck to the library (a new document without id); failures show the reason and "Save failed". */
function writeDoc(deck, name, id) {
  try {
    if (!app.library) throw new UserError("This browser can't save decks (storage is unavailable). Download this one to keep it.");
    const e = app.library.save(deck, { name, id });
    docMemo = { id: e.id, sig: deckSig(app.library.load(e.id)) };
    app.saveState = 'saved';
    return e;
  } catch (err) {
    app.saveState = 'error'; setStatus();
    showError(err instanceof UserError ? err : new UserError(`Could not save: ${err?.message ?? err}`));
    return null;
  }
}
/** Save: write the working copy over its document; an Untitled deck (or an example) goes through Save as. */
export function saveDoc() {
  if (app.mode !== 'edit' || !app.store) return;
  const name = app.persist ? docName(app.docId) : null;
  if (!name) { saveDocAs(); return; }
  saveWorking();
  if (writeDoc(currentDeck(), name, app.docId)) setStatus();
}
/** Save as: ask for a name, confirm Replace (and, from an example, discarding the browser's work), then write it. */
export async function saveDocAs() {
  try { return await saveAs(); } catch (err) { showError(err); return false; } // called from clicks and keys: never reject
}
async function saveAs() {
  if (app.mode !== 'edit' || !app.store) return false;
  const cur = app.persist ? docName(app.docId) : null;
  const name = await askName(cur ? `${cur} copy` : untitledName());
  if (name === null) return false;
  const existing = app.library?.find(name);
  if (existing && !confirm(`Replace “${existing.name}”?`)) return false;
  if (!app.persist && !confirmDiscard({ saving: true })) return false;
  if (app.persist) saveWorking();
  const deck = currentDeck();
  const e = writeDoc(deck, name, existing?.id);
  if (!e) return false;
  if (app.persist) { setDocId(e.id); setStatus(); }
  else replaceWorking(deck, { docId: e.id }); // the example becomes this document in the browser's working copy
  return true;
}
/** The name dialog: resolves to the trimmed name, or null when cancelled. */
function askName(value) {
  const dlg = $('nameDlg');
  if (dlg.open) return Promise.resolve(null);
  $('nameIn').value = value;
  dlg.returnValue = '';
  dlg.showModal(); $('nameIn').select();
  // A blank name never reaches the Replace or discard prompts (the input's pattern keeps the dialog open on one).
  const ok = () => { const n = $('nameIn').value.trim(); return dlg.returnValue === 'ok' && n.length >= 1 && n.length <= 60 ? n : null; };
  return new Promise((res) => dlg.addEventListener('close', () => res(ok()), { once: true }));
}
$('nameCancel').addEventListener('click', () => $('nameDlg').close());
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
/** Edit store; persist says it is the browser's working copy (its saved deck is docId), else an example or link in memory. */
export function useStore(store, persist, docId = null) {
  app.unsub?.();
  app.store = store; app.persist = persist; app.unsaved = false;
  setDocId(persist ? docId : null);
  app.cleanViews = JSON.stringify(store.get().views);
  const deck = store.get();
  memorySig = persist ? null : deckSig(deck);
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
/**
 * Replace the browser's working copy with deck, after the discard prompt; docId is the saved deck it now belongs to
 * (null: Untitled, named name for Save as). ?src= and #deck= are dropped. Every replacement of the working copy goes here.
 */
export function openDeck(deck, { docId = null, name = null } = {}) {
  if (!confirmDiscard()) return false;
  replaceWorking(deck, { docId, name });
  return true;
}
function replaceWorking(deck, { docId = null, name = null } = {}) {
  let store = null;
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(deck)); store = localStore(); } catch (err) { showError(new UserError(`Could not save to this browser (${err.message}). Working in memory only.`)); }
  app.openedName = name;
  setFileHandle(null); app.downloadName = 'deck.json'; // openFrom sets its own handle afterwards
  useStore(store ?? createDeckStore(memoryStorage(), 'deck', deck), !!store, docId);
  setParams({ src: null, view: null, present: null });
  if (location.hash.startsWith('#deck=')) history.replaceState(null, '', location.pathname + location.search);
  setStatus(); // the URL (and so the example title) changed after useStore's status
}
// File System Access API (Chromium): opening a file through it keeps a handle, so Download writes back to that file.
// Elsewhere Download is a normal browser download, and Download as asks for the file name first.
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
      const name = prompt('Download as', app.downloadName)?.trim();
      if (!name) return;
      app.downloadName = /\.json$/i.test(name) ? name : `${name}.json`;
    }
    if (app.fileHandle) {
      if ((await app.fileHandle.requestPermission?.({ mode: 'readwrite' })) === 'denied') throw new UserError(`No permission to write ${app.fileHandle.name}. Use Download as.`);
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
