// DOM helpers and small form widgets shared by the panels.
import { HUES, ICONS, ICON_KEYS } from '../core.js';

export const $ = (id) => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`bug: missing #${id}`);
  return el;
};
export const newId = (prefix) => `${prefix}-${[...crypto.getRandomValues(new Uint8Array(6))].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
// ---------- UI binding ----------
export const iconSvg = (key) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICONS[key][1]}"/></svg>`;
/** A button showing icon k (null: "None"), tagged data-icon for the panel's pressed-state sync. */
export function iconButton(k, onClick) {
  const b = document.createElement('button');
  const name = k ? ICONS[k][0] : 'No icon';
  b.type = 'button'; b.dataset.icon = k ?? ''; b.setAttribute('aria-label', name); b.title = name;
  b.innerHTML = k ? iconSvg(k) : '<span class="none">None</span>';
  b.addEventListener('click', onClick);
  return b;
}
/** A colour swatch for hue h (null: the "auto" swatch), tagged data-hue for the pressed-state sync. */
export function swatchButton(h, label, onClick) {
  const b = document.createElement('button');
  b.type = 'button'; b.className = h ? 'swatch' : 'swatch auto'; b.dataset.hue = h ?? '';
  if (h) b.style.setProperty('--c', `var(--cell-${h})`);
  b.setAttribute('aria-label', label); b.title = label;
  b.addEventListener('click', onClick);
  return b;
}
/**
 * Drag item to a new place among rows (inside list) along axis 'x' or 'y'; calls onDrop(from, to) when it moved.
 * With a threshold the drag starts only after the pointer travels that far (so a plain click still clicks), and
 * item.dataset.dragged is set until the click that ends the drag has been swallowed.
 */
export function dragReorder(ev, item, rows, list, axis, onDrop, threshold = 0) {
  const pos = (e) => (axis === 'x' ? e.clientX : e.clientY);
  const from = rows.indexOf(item);
  const mids = rows.map((r) => { const b = r.getBoundingClientRect(); return axis === 'x' ? b.left + b.width / 2 : b.top + b.height / 2; });
  const p0 = pos(ev);
  let to = from, dragging = false;
  const start = (e) => { dragging = true; item.dataset.dragged = '1'; item.classList.add('dragging'); item.setPointerCapture(e.pointerId); };
  const move = (e) => {
    if (!dragging) { if (Math.abs(pos(e) - p0) < threshold) return; start(e); }
    item.style.transform = `translate${axis.toUpperCase()}(${pos(e) - p0}px)`;
    to = mids.filter((m, k) => k !== from && pos(e) > m).length;
    rows.forEach((r, k) => r.classList.toggle('drop-before', to !== from && k !== from && k === (to >= from ? to + 1 : to)));
    list.classList.toggle('drop-end', to === rows.length - 1 && to !== from);
  };
  const up = () => {
    item.removeEventListener('pointermove', move);
    item.removeEventListener('pointerup', up);
    item.removeEventListener('pointercancel', up);
    if (!dragging) return;
    item.classList.remove('dragging'); item.style.transform = '';
    rows.forEach((r) => r.classList.remove('drop-before'));
    list.classList.remove('drop-end');
    setTimeout(() => delete item.dataset.dragged, 0); // swallow the click that ends the drag
    if (to !== from) onDrop(from, to);
  };
  if (!threshold) start(ev);
  item.addEventListener('pointermove', move);
  item.addEventListener('pointerup', up);
  item.addEventListener('pointercancel', up);
}
export function renderTagChips(box, tags, onRemove, locked = new Set()) {
  box.replaceChildren(...tags.map((t) => {
    const chip = document.createElement('span');
    chip.className = 'tag';
    const name = document.createElement('span');
    name.textContent = t;
    if (locked.has(t)) { chip.classList.add('locked'); chip.title = 'Used in a step'; chip.append(name); return chip; }
    const x = document.createElement('button');
    x.type = 'button'; x.textContent = '×'; x.setAttribute('aria-label', `Remove tag ${t}`);
    x.addEventListener('click', () => onRemove(t));
    chip.append(name, x);
    return chip;
  }));
}
let uidN = 0;
export const uid = (p) => `${p}${++uidN}`;
export const field = (labelText, control, hint) => {
  const f = document.createElement('div');
  f.className = 'field';
  const lab = document.createElement('label');
  lab.htmlFor = control.id;
  lab.append(labelText);
  if (hint) lab.append(' ', Object.assign(document.createElement('span'), { className: 'hint2', textContent: hint }));
  f.append(lab, control);
  return f;
};
const select = (options, value) => {
  const el = document.createElement('select');
  el.id = uid('s');
  el.append(...options.map(([v, t]) => new Option(t, v)));
  el.value = value;
  return el;
};
export const textInput = (value, placeholder, maxLength, list) => {
  const el = Object.assign(document.createElement('input'), { type: 'text', id: uid('t'), value, placeholder, maxLength, autocomplete: 'off' });
  if (list) el.setAttribute('list', list);
  return el;
};
/**
 * Horizontal stepper: numbered headers (title + live summary) above one visible panel, with Back / Next.
 * Headers are clickable, so steps can be visited in any order; hidden panels keep their state.
 */
export function stepper(steps) {
  const el = document.createElement('div');
  el.className = 'steppanel';
  const head = document.createElement('ol');
  head.className = 'stepper';
  const panels = steps.map((st) => { const p = document.createElement('div'); p.className = 'steppanel'; p.append(st.el); return p; });
  const back = Object.assign(document.createElement('button'), { type: 'button', className: 'btn', textContent: 'Back' });
  const next = Object.assign(document.createElement('button'), { type: 'button', className: 'btn', textContent: 'Next' });
  const nav = Object.assign(document.createElement('div'), { className: 'stepnav' });
  nav.append(back, next);
  let cur = 0;
  const heads = steps.map((st, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    const t = document.createElement('span'); t.className = 't';
    t.append(Object.assign(document.createElement('b'), { textContent: st.title }), document.createElement('small'));
    b.append(Object.assign(document.createElement('span'), { className: 'n', textContent: String(i + 1) }), t);
    b.addEventListener('click', () => go(i));
    const li = document.createElement('li'); li.append(b); head.append(li);
    return b;
  });
  const refresh = () => heads.forEach((b, i) => { b.querySelector('small').textContent = steps[i].summary(); });
  const go = (i) => {
    cur = i;
    panels.forEach((p, k) => { p.hidden = k !== i; });
    heads.forEach((b, k) => (k === i ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current')));
    back.disabled = i === 0;
    next.hidden = i === steps.length - 1;
    refresh();
  };
  back.addEventListener('click', () => go(cur - 1));
  next.addEventListener('click', () => go(cur + 1));
  el.append(head, ...panels, nav);
  go(0);
  return { el, refresh };
}
/** Single-choice button group. options: [[value, label, svgHtml?]]. */
export function segmented(options, value, labelText) {
  const el = document.createElement('div');
  el.className = 'seg';
  el.setAttribute('role', 'group');
  el.style.gridTemplateColumns = `repeat(${options.length}, minmax(0, 1fr))`;
  if (labelText) el.setAttribute('aria-label', labelText);
  const listeners = [];
  let cur = value;
  const btns = options.map(([v, label, svg]) => {
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.v = v;
    if (svg) b.insertAdjacentHTML('beforeend', svg);
    b.append(label);
    b.addEventListener('click', () => { cur = v; sync(); listeners.forEach((f) => f(v)); });
    return b;
  });
  const sync = () => btns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === cur)));
  sync();
  el.append(...btns);
  return { el, get value() { return cur; }, onChange: (f) => listeners.push(f) };
}
/** The element panel's icon grid, single choice, with a None option. */
export function iconPicker(value, labelId) {
  const el = document.createElement('div');
  el.className = 'icons';
  el.setAttribute('role', 'group');
  el.setAttribute('aria-labelledby', labelId);
  let cur = value;
  const btns = [null, ...ICON_KEYS].map((k) => iconButton(k, () => { cur = k; sync(); }));
  const sync = () => btns.forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.icon || null) === cur)));
  sync();
  el.append(...btns);
  return { el, get value() { return cur; } };
}
/** The membrane swatches, with "same as the bubble" first. */
export function huePicker(value, labelId) {
  const el = document.createElement('div');
  el.className = 'swatches';
  el.setAttribute('role', 'group');
  el.setAttribute('aria-labelledby', labelId);
  let cur = value;
  const btns = [null, ...HUES].map((h) => swatchButton(h, h ?? 'Same as the bubble', () => { cur = h; sync(); }));
  const sync = () => btns.forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.hue || null) === cur)));
  sync();
  el.append(...btns);
  return { el, get value() { return cur; } };
}
export const labelled = (text, control) => {
  const f = document.createElement('div');
  f.className = 'field';
  const id = uid('lbl');
  f.append(Object.assign(document.createElement('span'), { className: 'lbl', id, textContent: text }));
  control.el.setAttribute('aria-labelledby', id);
  f.append(control.el);
  return f;
};
