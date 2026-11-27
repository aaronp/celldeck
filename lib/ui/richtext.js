// Rich-text descriptions: sanitising and the small editor.
import { UserError } from '../core.js';
import { $ } from './dom.js';
import { showError } from './state.js';

// ---------- rich-text description ----------
// Descriptions are stored as HTML and can arrive from any ?src deck, so every render goes through this allowlist.
const RT_TAGS = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'UL', 'OL', 'LI', 'A', 'BR', 'P', 'DIV']);
const RT_DROP = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'MATH', 'NOSCRIPT', 'TITLE', 'HEAD']);
const safeUrl = (u) => /^(https?:|mailto:)/i.test(String(u).trim()) ? String(u).trim() : null;
/** Sanitised DocumentFragment for stored description HTML: allowlisted tags only, no attributes but a safe link href. */
export function safeHtml(html) {
  const src = new DOMParser().parseFromString(`<body>${html}`, 'text/html').body; // inert: nothing runs or loads
  const copy = (from, to) => {
    for (const n of from.childNodes) {
      if (n.nodeType === Node.TEXT_NODE) { to.append(n.data); continue; }
      if (n.nodeType !== Node.ELEMENT_NODE) continue;
      const tag = n.tagName.toUpperCase(); // SVG/MathML children keep lower-case names
      if (RT_DROP.has(tag)) continue;
      if (!RT_TAGS.has(tag) || n.namespaceURI !== 'http://www.w3.org/1999/xhtml') { copy(n, to); continue; } // anything else: keep its text only
      const el = document.createElement(tag.toLowerCase());
      if (tag === 'A') {
        const href = safeUrl(n.getAttribute('href'));
        if (!href) { copy(n, to); continue; }
        Object.assign(el, { href, target: '_blank', rel: 'noopener noreferrer' });
      }
      copy(n, el); to.append(el);
    }
    return to;
  };
  return copy(src, document.createDocumentFragment());
}
function cleanDescription(root) {
  if (!root.textContent.trim()) return '';
  const box = document.createElement('div');
  box.append(safeHtml(root.innerHTML));
  for (const a of box.querySelectorAll('a')) { a.removeAttribute('target'); a.removeAttribute('rel'); }
  return box.innerHTML;
}
/** Show a stored description in its editor unless the user is typing there; `key` names what is being edited. */
export function syncRich(prefix, key, obj) {
  const ed = $(prefix), tag = `${key}\n${obj.description ?? ''}`;
  if (document.activeElement !== ed && ed.dataset.of !== tag) { ed.replaceChildren(safeHtml(obj.description ?? '')); ed.dataset.of = tag; }
  $(`${prefix}Show`).checked = !!obj.showDescription;
}
/** Wire one rich-text field (editor, toolbar, show toggle); `update(patch)` writes description/showDescription. */
export function wireRich(prefix, update) {
  const ed = $(prefix);
  ed.addEventListener('input', () => {
    const description = cleanDescription(ed);
    if (description.length > 4000) { showError(new UserError('The description is too long (4000 characters of formatted text at most).')); return; }
    if (update({ description })) ed.dataset.of = (ed.dataset.of ?? '').split('\n')[0] + `\n${description}`;
  });
  ed.addEventListener('keydown', (ev) => ev.stopPropagation()); // typing here is not a stage shortcut
  $(`${prefix}Show`).addEventListener('change', (ev) => update({ showDescription: ev.target.checked }));
  for (const b of $(`${prefix}Bar`).children) {
    b.addEventListener('mousedown', (ev) => ev.preventDefault()); // keep the editor's selection
    b.addEventListener('click', () => {
      const sel = getSelection();
      const range = sel.rangeCount && ed.contains(sel.anchorNode) ? sel.getRangeAt(0) : null;
      ed.focus();
      if (b.dataset.cmd !== 'link') { document.execCommand(b.dataset.cmd); return; }
      const raw = prompt('Link to (https://…)', 'https://');
      if (!raw || raw.trim() === 'https://') return;
      const href = safeUrl(raw) ?? safeUrl(`https://${raw.trim()}`);
      if (range) { sel.removeAllRanges(); sel.addRange(range); }
      if (sel.isCollapsed || !range) {
        const a = Object.assign(document.createElement('a'), { href, textContent: href });
        document.execCommand('insertHTML', false, a.outerHTML);
      } else document.execCommand('createLink', false, href);
    });
  }
}
