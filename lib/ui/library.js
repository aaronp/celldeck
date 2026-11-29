// File ▸ Open: the saved decks, with a filter, Rename and Delete; "From file or link…" is wired in openfile.js.
import { $ } from './dom.js';
import { docList, docsChanged, openDeck } from './persist.js';
import { app } from './state.js';

const menu = $('openMenu');
let renaming = null; // { id, error } while a row shows its rename box
let armed = null; // the deck whose Delete reads "Confirm"
let armTimer = null;

function ago(iso) {
  const min = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (!(min >= 1)) return 'just now';
  if (min < 60) return `${min} min ago`;
  if (min < 24 * 60) return `${Math.round(min / 60)} h ago`;
  return new Date(iso).toLocaleDateString();
}
const docError = (msg) => { $('docErr').textContent = msg; $('docErr').hidden = !msg; };
const button = (cls, text, onClick) => {
  const b = Object.assign(document.createElement('button'), { type: 'button', className: cls, textContent: text });
  b.addEventListener('click', onClick);
  return b;
};

/** Choosing a deck: load it first, so a broken one shows its error and changes nothing. */
function choose(id) {
  let deck;
  try { deck = app.library.load(id); } catch (err) { docError(err?.message ?? String(err)); return; }
  if (openDeck(deck, { docId: id })) $('fileMenu').hidePopover();
}
function rename(id, name) {
  try { app.library.rename(id, name); renaming = null; docsChanged(); }
  catch (err) { renaming = { id, error: err?.message ?? String(err) }; }
  renderDocList();
}
function remove(id) {
  clearTimeout(armTimer);
  if (armed !== id) {
    armed = id;
    armTimer = setTimeout(() => { armed = null; renderDocList(); }, 3000);
  } else {
    armed = null;
    try { app.library.remove(id); docsChanged(id); } catch (err) { docError(err?.message ?? String(err)); }
  }
  renderDocList();
}

/** Rebuilds the rows, keeping keyboard focus on the same control (Rename ↔ its name box; a deleted row → the filter). */
export function renderDocList() {
  const q = $('docFilter').value.trim().toLowerCase();
  const list = $('docList');
  const had = list.contains(document.activeElement) ? document.activeElement : null;
  const hadId = had?.closest('li')?.dataset.id, hadCls = had?.className;
  list.replaceChildren(...docList().filter((e) => e.name.toLowerCase().includes(q)).map((e) => {
    const li = document.createElement('li');
    li.dataset.id = e.id;
    if (renaming?.id === e.id) {
      const input = Object.assign(document.createElement('input'), { type: 'text', className: 'docinput', value: e.name, maxLength: 60 });
      input.setAttribute('aria-label', `Rename “${e.name}”`);
      input.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') { ev.preventDefault(); rename(e.id, input.value); }
        if (ev.key === 'Escape') { ev.preventDefault(); renaming = null; renderDocList(); } // preventDefault keeps the submenu open
      });
      li.append(input);
      if (renaming.error) li.append(Object.assign(document.createElement('span'), { className: 'docerr', textContent: renaming.error }));
    } else {
      const open = button('docopen', '', () => choose(e.id));
      open.append(Object.assign(document.createElement('span'), { className: 'docname', textContent: e.name }),
        Object.assign(document.createElement('span'), { className: 'doctime', textContent: ago(e.savedAt) }));
      if (e.id === app.docId) open.setAttribute('aria-current', 'true');
      const ren = button('docrename', 'Rename', () => { renaming = { id: e.id, error: null }; renderDocList(); list.querySelector('input')?.select(); });
      const del = button('docdel', armed === e.id ? 'Confirm' : 'Delete', () => remove(e.id));
      ren.setAttribute('aria-label', `Rename “${e.name}”`);
      del.setAttribute('aria-label', armed === e.id ? `Confirm deleting “${e.name}”` : `Delete “${e.name}”`);
      li.append(open, ren, del);
    }
    return li;
  }));
  if (!list.children.length) list.append(Object.assign(document.createElement('li'), { className: 'docnone', textContent: q ? 'No saved decks match.' : 'No saved decks yet. Save as… keeps this one.' }));
  if (!had) return;
  const r = [...list.children].find((li) => li instanceof HTMLElement && li.dataset.id === hadId);
  (r?.querySelector(`.${hadCls}`) ?? r?.querySelector('.docinput, .docrename') ?? $('docFilter')).focus();
}

$('docFilter').addEventListener('input', renderDocList);
// Beside the File menu, kept on screen; the filter takes focus.
menu.addEventListener('toggle', (ev) => {
  if (ev.newState !== 'open') { renaming = null; armed = null; clearTimeout(armTimer); return; }
  docError(''); $('docFilter').value = ''; renderDocList();
  const r = $('openBtn').getBoundingClientRect(), m = $('fileMenu').getBoundingClientRect();
  const left = Math.max(16, Math.min(m.right + 4, innerWidth - menu.offsetWidth - 16));
  const top = Math.max(16, Math.min(r.top - 6, innerHeight - menu.offsetHeight - 16));
  Object.assign(menu.style, { left: `${left}px`, top: `${top}px` });
  $('docFilter').focus();
});
// Keyboard: ArrowRight on Open opens the submenu (Tab also reaches it); Escape closes it (native popover).
$('openBtn').addEventListener('keydown', (ev) => { if (ev.key === 'ArrowRight' && !menu.matches(':popover-open')) { ev.preventDefault(); $('openBtn').click(); } });
