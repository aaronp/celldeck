// Document library: named decks kept under `celldeck:doc:<id>`, listed by an index at `celldeck:docs`.
// Pure over a Storage-shaped object, like store.js. Every stored deck is validated with parseDeck.
// Writes go document first, then index; if the index write fails, the document write is undone.
import { UserError, parseDeck } from './core.js';

/** @typedef {{ id: string, name: string, savedAt: string }} DocEntry */

const INDEX = 'celldeck:docs';
const docKey = (id) => `celldeck:doc:${id}`;
const FULL = "This browser's storage is full (about 5 MB for all decks). Delete some saved decks, or Download this one.";

const newId = () => 'doc-' + Array.from({ length: 10 }, () => Math.floor(Math.random() * 36).toString(36)).join('');

/**
 * @param storage  getItem/setItem/removeItem, e.g. localStorage
 * @param opts     now: clock for savedAt (tests)
 */
export function createLibrary(storage, { now = () => new Date() } = {}) {
  /** @returns {DocEntry[]} */
  const readIndex = () => {
    const raw = storage.getItem(INDEX);
    if (raw === null) return [];
    try {
      const v = JSON.parse(raw);
      if (Array.isArray(v)) return v;
    } catch {}
    throw new UserError('The list of saved decks in this browser is damaged.');
  };
  const put = (key, value) => {
    try { storage.setItem(key, value); } catch { throw new UserError(FULL); }
  };
  const cleanName = (name) => {
    const n = String(name).trim();
    if (n.length < 1 || n.length > 60) throw new UserError('A deck name must be 1 to 60 characters.');
    return n;
  };
  const same = (a, b) => a.toLowerCase() === b.toLowerCase();
  const checkFree = (index, name, id) => {
    if (index.some((e) => e.id !== id && same(e.name, name))) throw new UserError(`A deck named “${name}” already exists.`);
  };
  const entryOf = (index, id) => {
    const e = index.find((x) => x.id === id);
    if (!e) throw new UserError('That deck is no longer saved in this browser.');
    return e;
  };

  return {
    /** Saved decks, newest first. */
    list: () => readIndex().sort((a, b) => (a.savedAt < b.savedAt ? 1 : a.savedAt > b.savedAt ? -1 : 0)),
    /** By name, ignoring case and surrounding space; null if none. */
    find: (name) => readIndex().find((e) => same(e.name, String(name).trim())) ?? null,
    /**
     * With `id`, overwrite (and maybe rename) that document; without, create one.
     * Throws if the name is bad or belongs to a different document; the caller confirms Replace, then passes its id.
     */
    save(deck, { name, id }) {
      const n = cleanName(name);
      const ok = parseDeck(deck);
      const index = readIndex();
      checkFree(index, n, id);
      if (id !== undefined) entryOf(index, id);
      const docId = id ?? newId();
      const entry = { id: docId, name: n, savedAt: now().toISOString() };
      const prev = storage.getItem(docKey(docId));
      put(docKey(docId), JSON.stringify(ok));
      try {
        put(INDEX, JSON.stringify([...index.filter((e) => e.id !== docId), entry]));
      } catch (err) {
        if (prev === null) storage.removeItem(docKey(docId)); else storage.setItem(docKey(docId), prev);
        throw err;
      }
      return entry;
    },
    /** The stored deck; throws a UserError naming the document if it is missing or malformed. */
    load(id) {
      const { name } = entryOf(readIndex(), id);
      const raw = storage.getItem(docKey(id));
      const label = `The deck “${name}”`;
      if (raw === null) throw new UserError(`${label} is missing from this browser's storage.`);
      let json;
      try { json = JSON.parse(raw); } catch { throw new UserError(`${label} is damaged and can't be opened.`); }
      return parseDeck(json, label);
    },
    rename(id, name) {
      const n = cleanName(name);
      const index = readIndex();
      entryOf(index, id);
      checkFree(index, n, id);
      put(INDEX, JSON.stringify(index.map((e) => (e.id === id ? { ...e, name: n } : e))));
    },
    /** Index first, so a failure leaves at worst an unlisted document, never a listed hole. */
    remove(id) {
      const index = readIndex();
      entryOf(index, id);
      put(INDEX, JSON.stringify(index.filter((e) => e.id !== id)));
      storage.removeItem(docKey(id));
    },
  };
}
