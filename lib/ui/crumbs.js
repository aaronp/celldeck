// Breadcrumbs above the inspector, with quick bubble actions.
import { indexOf } from '../core.js';
import { $ } from './dom.js';
import { addAround, duplicateBubble } from './inspector.js';
import { app, render } from './state.js';

// ---------- breadcrumbs: hub / … / bubble / element, with quick bubble actions on hover ----------
const QA_ICON = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const BUBBLE_ACTIONS = [
  ['Add element', 'M12 5v14M5 12h14', (id) => $('bAddEl').click(), () => true],
  ['Add around', 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M12 8v8M8 12h8', (id) => addAround(id), () => true],
  ['Orbit…', 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M12 12h.01', () => { app.pick = 'orbit'; render(); }, (b) => !b.orbit],
  ['Duplicate', 'M9 9h11v11H9z M5 15H4V4h11v1', () => duplicateBubble(), () => true],
];
export function renderCrumbs(selB, selE) {
  const nav = $('crumbs');
  const ix = indexOf(app.scene);
  const leaf = selB ?? (selE && ix.bubbles.get(selE.bubbleId));
  nav.hidden = !leaf || app.mode !== 'edit';
  if (nav.hidden) return;
  const chain = [];
  for (let b = leaf; b && !chain.includes(b); b = b.orbit && ix.bubbles.get(b.orbit.hubId)) chain.unshift(b);
  const crumb = (text, current, onGo, bubble) => {
    const c = document.createElement('span'); c.className = 'crumb';
    const go = document.createElement('button');
    go.type = 'button'; go.className = 'go'; go.textContent = text; go.title = text;
    go.setAttribute('aria-current', String(current));
    go.addEventListener('click', onGo);
    c.append(go);
    if (bubble) {
      const qa = document.createElement('div'); qa.className = 'qa';
      const row = document.createElement('div'); row.className = 'qa-in'; row.setAttribute('role', 'toolbar'); row.setAttribute('aria-label', `Actions for ${text}`);
      for (const [label, d, run, show] of BUBBLE_ACTIONS) {
        if (!show(bubble)) continue;
        const b = document.createElement('button');
        b.type = 'button'; b.title = label; b.setAttribute('aria-label', `${label}: ${text}`); b.innerHTML = QA_ICON(d);
        b.addEventListener('click', () => { app.selection = { kind: 'bubble', id: bubble.id }; run(bubble.id); render(); });
        row.append(b);
      }
      qa.append(row); c.append(qa);
    }
    return c;
  };
  const sep = () => Object.assign(document.createElement('span'), { className: 'sep', textContent: '/' });
  const parts = chain.map((b) => crumb(b.title || 'Untitled bubble', !selE && b === leaf, () => { app.selection = { kind: 'bubble', id: b.id }; render(); }, b));
  if (selE) parts.push(crumb(selE.label || 'Element', true, () => {}, null));
  nav.replaceChildren(...parts.flatMap((p, i) => (i ? [sep(), p] : [p])));
}
