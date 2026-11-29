// The Open dialog, file menu and share links.
import { EMPTY_DECK, LIMITS, UserError, encodeDeckLink, parseDeck } from '../core.js';
import { $ } from './dom.js';
import { JSON_TYPES, downloadDeck, fetchDeck, openDeck, saveDoc, saveDocAs, saveWorking, setFileHandle, setStatus } from './persist.js';
import { app } from './state.js';

function openError(msg) { $('openErr').textContent = msg; $('openErr').hidden = !msg; }
/** From file or link: an Untitled working copy (named after the file for Save as), after the discard prompt. */
async function openFrom(load, handle = null, name = null) {
  openError('');
  try { if (openDeck(await load(), { name })) { setFileHandle(handle); $('openDlg').close(); } }
  catch (err) { openError(err?.message ?? String(err)); }
}
const openFileDeck = (file, handle = null) => openFrom(async () => {
  if (!file) throw new UserError('Drop or choose a .json deck file.');
  let json;
  try { json = JSON.parse(await file.text()); } catch { throw new UserError(`"${file.name}" is not JSON.`); }
  return parseDeck(json, `"${file.name}"`);
}, handle, file?.name.replace(/\.json$/i, '') || null);
// Choose file… goes through the picker where it exists, so the deck can be saved back to the same file.
if ('showOpenFilePicker' in window) $('openFileLbl').addEventListener('click', async (ev) => {
  ev.preventDefault();
  let h;
  try { [h] = await showOpenFilePicker({ types: JSON_TYPES }); } catch (err) { if (err?.name !== 'AbortError') openError(err.message); return; }
  openFileDeck(await h.getFile(), h);
});
$('saveDocBtn').addEventListener('click', saveDoc);
$('saveDocAsBtn').addEventListener('click', () => saveDocAs());
$('downloadAsBtn').addEventListener('click', () => downloadDeck(true));
$('openFileBtn').addEventListener('click', () => { $('fileMenu').hidePopover(); openError(''); $('openDlg').showModal(); });
$('downloadBtn').addEventListener('click', () => downloadDeck());
$('newBtn').addEventListener('click', () => { if (openDeck({ ...EMPTY_DECK, scene: { ...EMPTY_DECK.scene, bubbles: [], elements: [], links: [] } })) { setFileHandle(null); app.downloadName = 'deck.json'; } });
// Popovers sit in the top layer, so place the menu under its button; any click inside closes it.
$('fileMenu').addEventListener('toggle', (ev) => {
  if (ev.newState !== 'open') return;
  const r = $('menuBtn').getBoundingClientRect();
  Object.assign($('fileMenu').style, { top: `${r.bottom + 6}px`, left: `${r.left}px` });
  prepareLink();
});
// Copy link: the whole deck in #deck=, so anyone can open it without a hosted deck.json. Built when the menu opens,
// so the click can write the clipboard straight away and the item can be disabled when the deck is too big.
let deckLink = null;
async function prepareLink() {
  deckLink = null; $('linkBtn').disabled = $('linkPresentBtn').disabled = true; $('linkTxt').textContent = 'Copy edit link';
  if (app.mode === 'edit') saveWorking();
  const hash = `#deck=${await encodeDeckLink(app.store.get())}`;
  const ok = location.origin.length + location.pathname.length + '?present'.length + hash.length <= LIMITS.link;
  deckLink = ok ? hash : null; $('linkBtn').disabled = $('linkPresentBtn').disabled = !ok;
  if (!ok) $('linkTxt').textContent = `Too big for a link (${Math.ceil(hash.length / 1000)}k) · Download instead`;
}
/** ?present opens the linked deck straight into present mode (boot handles it like any ?present link). */
async function copyDeckLink(present) {
  if (!deckLink) return;
  const url = `${location.origin}${location.pathname}${present ? '?present' : ''}${deckLink}`;
  try { await navigator.clipboard.writeText(url); } catch { prompt('Copy this link:', url); return; }
  $('status').textContent = present ? 'Present link copied' : 'Edit link copied';
  setTimeout(setStatus, 2000);
}
$('linkBtn').addEventListener('click', () => copyDeckLink(false));
$('linkPresentBtn').addEventListener('click', () => copyDeckLink(true));
$('fileMenu').addEventListener('click', (ev) => { const b = ev.target.closest('button'); if (b && b.id !== 'openBtn') $('fileMenu').hidePopover(); });
$('openClose').addEventListener('click', () => $('openDlg').close());
$('openFile').addEventListener('change', (ev) => { openFileDeck(ev.target.files[0]); ev.target.value = ''; });
$('openForm').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const u = $('openUrl').value.trim();
  if (!u) return;
  $('openGo').disabled = true;
  await openFrom(async () => (await fetchDeck(u)).deck);
  $('openGo').disabled = false;
});
const drop = $('openDrop');
drop.addEventListener('dragover', (ev) => { ev.preventDefault(); drop.classList.add('on'); });
drop.addEventListener('dragleave', () => drop.classList.remove('on'));
drop.addEventListener('drop', async (ev) => {
  ev.preventDefault(); drop.classList.remove('on');
  const file = ev.dataTransfer?.files[0];
  // The handle must be requested synchronously inside the drop event.
  const pending = ev.dataTransfer?.items[0]?.getAsFileSystemHandle?.();
  const h = await pending?.catch(() => null);
  openFileDeck(file, h?.kind === 'file' ? h : null);
});
