// The filter bar.
import { EMPTY_FILTER, ICONS, ICON_KEYS, filterActive, filterMatch, iconsInScene, tagsInScene } from '../core.js';
import { $, iconSvg } from './dom.js';
import { app } from './state.js';

export function renderFilter() {
  const f = app.filter;
  const tags = tagsInScene(app.scene);
  const icons = iconsInScene(app.scene);
  $('tagList').replaceChildren(...tags.map((t) => Object.assign(document.createElement('option'), { value: t })));
  const n = f.tags.length + f.icons.length;
  $('fBadge').hidden = n === 0;
  $('fBadge').textContent = String(n);
  $('fToggle').classList.toggle('on', n > 0);
  $('fToggle').setAttribute('aria-expanded', String(app.filterOpen));
  $('fPanel').hidden = !app.filterOpen;
  if (document.activeElement !== $('fQuery')) $('fQuery').value = f.q;
  const m = filterMatch(app.scene, f);
  $('fCount').textContent = m ? `${m.elements.size} of ${app.scene.elements.length} elements match` : `${app.scene.elements.length} elements · nothing filtered`;
  $('fClear').hidden = !filterActive(f);
  const chip = (label, pressed, onClick, svg) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'fchip';
    b.setAttribute('aria-pressed', String(pressed));
    if (svg) b.innerHTML = svg;
    b.append(document.createTextNode(label));
    b.addEventListener('click', onClick);
    return b;
  };
  const toggle = (list, v) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const empty = (text) => Object.assign(document.createElement('span'), { className: 'fempty', textContent: text });
  // Selected tags stay listed even if nothing uses them any more, so they can be turned off.
  const tagOpts = [...new Set([...tags, ...f.tags])].sort();
  $('fTags').replaceChildren(...(tagOpts.length ? tagOpts.map((t) => chip(t, f.tags.includes(t), () => setFilter({ ...f, tags: toggle(f.tags, t) }))) : [empty('No tags yet. Add them in the inspector.')]));
  const iconOpts = ICON_KEYS.filter((k) => icons.includes(k) || f.icons.includes(k));
  $('fIcons').replaceChildren(...(iconOpts.length ? iconOpts.map((k) => chip(ICONS[k][0], f.icons.includes(k), () => setFilter({ ...f, icons: toggle(f.icons, k) }), iconSvg(k))) : [empty('No icons on the stage.')]));
}
function setFilter(f) { app.filter = f; renderFilter(); }
$('fQuery').addEventListener('input', (ev) => setFilter({ ...app.filter, q: ev.target.value }));
$('fToggle').addEventListener('click', () => { app.filterOpen = !app.filterOpen; renderFilter(); });
$('fClear').addEventListener('click', () => { setFilter(EMPTY_FILTER); $('fQuery').value = ''; });
document.addEventListener('pointerdown', (ev) => {
  if (app.filterOpen && !$('filterWrap').contains(ev.target)) { app.filterOpen = false; renderFilter(); }
});
