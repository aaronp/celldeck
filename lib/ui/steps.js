// Message steps: the step dialog and its editors.
import { ActionSchema, ICONS, ICON_KEYS, LIMITS, UserError, actionTexts, describeAction, describeSelector, fieldRefs, filterActive, indexOf, parseFields, parseOrThrow, parseTags, resolveSelector, sendableMessages, whichOf } from '../core.js';
import { $, dragReorder, field, huePicker, iconPicker, iconSvg, labelled, renderTagChips, segmented, stepper, textInput, uid } from './dom.js';
import { app, showError } from './state.js';

const ACTION_GLYPH = {
  add: 'M12 6v12M6 12h12',
  split: 'M8 12a4 4 0 1 1 0 .01M16 12a4 4 0 1 1 0 .01',
  clone: 'M8 8h11v11H8z M5 16V5h11',
  remove: 'M6 6l12 12M18 6L6 18',
  connect: 'M5 18l5-5M14 9l5-5M9 9l6 6',
  send: 'M4 12h13M13 7l5 5-5 5',
  move: 'M3 12h10M10 8l4 4-4 4M16 5h5v14h-5',
  restyle: 'M4 20l4-1 10-10-3-3L5 16z M13 7l3 3',
};
export const glyph = (kind) => {
  const d = ACTION_GLYPH[kind];
  if (!d) throw new Error(`bug: no glyph for ${kind}`);
  return `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="${d}"/></svg>`;
};
/**
 * Tag chips plus an "Add a tag" box, as in the element panel, for message steps. A tag starting with $ uses a
 * message field ($env); the suggestions list the stage's tags and the message's fields.
 */
function tagEditor(initial, onChange = () => {}, label = '') {
  let tags = [...initial];
  const chips = Object.assign(document.createElement('div'), { className: 'tags' });
  const list = Object.assign(document.createElement('datalist'), { id: uid('dl') });
  const fields = draftFields(); // a bad list is reported when the message is saved
  list.append(...[...fields.map((f) => `$${f}`), ...[...$('tagList').options].map((o) => o.value)].map((value) => Object.assign(document.createElement('option'), { value })));
  const input = textInput('', fields.length ? `Add a tag or $${fields[0]}, press Enter` : 'Add a tag and press Enter', 24, list.id);
  const render = () => renderTagChips(chips, tags, (t) => { tags = tags.filter((x) => x !== t); render(); onChange(); });
  /** Turn the typed text into a chip; returns false (after reporting) when it isn't a usable tag. */
  const commit = (report = true) => {
    const raw = input.value.replace(/,/g, ' ').trim();
    if (!raw) return true;
    let t;
    try { [t] = parseTags(raw); } catch (err) { if (report) showError(err); return false; }
    if (!tags.includes(t)) {
      if (tags.length >= LIMITS.tags) { if (report) showError(new UserError(`A step can use up to ${LIMITS.tags} tags.`)); return false; }
      tags = [...tags, t];
    }
    input.value = '';
    render(); onChange();
    return true;
  };
  input.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ',') { ev.preventDefault(); commit(); } }); // Enter must not submit the step
  render();
  return {
    field: () => { const f = field('Tags', input, label); input.before(chips); f.append(list); return f; },
    /** Current tags, including any still being typed; strict=false (live previews) ignores a half-typed one. */
    read: (strict = true) => {
      if (strict && !commit()) throw new UserError(`“${input.value.trim()}” isn't a usable tag.`);
      return tags;
    },
  };
}
// ---- small controls: button groups, icon picker, colour picker ----
/** One-line description of a selector, for stepper summaries. */
const selSummary = (s) => { const d = describeSelector(s); return d === 'nothing' ? 'Query: nothing yet' : d[0].toUpperCase() + d.slice(1); };
/** A From/To/Senders selector: source, target, or a query. Returns its element, a reader and a change hook. */
function selectorControl(legend, sel, kinds = [['source', 'Source'], ['target', 'Target'], ['query', 'Query']]) {
  const box = document.createElement('fieldset');
  box.className = 'sel';
  box.append(Object.assign(document.createElement('legend'), { textContent: legend }));
  const kind = segmented(kinds, sel.kind, `${legend}: which elements`);
  const q = document.createElement('div');
  q.className = 'sub';
  const text = textInput(sel.kind === 'query' ? sel.q : '', 'label, tag or icon name', 60);
  const tags = tagEditor(sel.kind === 'query' ? sel.tags : [], () => changed(), 'all of; a bubble\'s tags count for its elements');
  const icons = document.createElement('div');
  icons.className = 'icons'; icons.setAttribute('role', 'group');
  const iconsLbl = Object.assign(document.createElement('span'), { className: 'lbl', id: uid('l'), textContent: 'Icons (any of)' });
  icons.setAttribute('aria-labelledby', iconsLbl.id);
  const listeners = [];
  const changed = () => listeners.forEach((f) => f());
  for (const k of ICON_KEYS) {
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.icon = k; b.title = ICONS[k][0]; b.setAttribute('aria-label', ICONS[k][0]);
    b.setAttribute('aria-pressed', String(sel.kind === 'query' && sel.icons.includes(k)));
    b.innerHTML = iconSvg(k);
    b.addEventListener('click', () => { b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')); changed(); });
    icons.append(b);
  }
  const iconField = document.createElement('div');
  iconField.className = 'field';
  iconField.append(iconsLbl, icons);
  // How many: all matches (absent count), the oldest one, or the oldest N.
  const c0 = sel.kind === 'query' ? sel.count : undefined;
  const many = segmented([['all', 'All'], ['first', 'First'], ['n', 'First N']], !c0 ? 'all' : c0 === 1 ? 'first' : 'n', `${legend}: how many`);
  const n = Object.assign(document.createElement('input'), { type: 'number', min: '2', max: String(LIMITS.elements), step: '1', value: String(c0 > 1 ? c0 : 2) });
  n.setAttribute('aria-label', 'How many matches');
  n.hidden = many.value !== 'n';
  const age = segmented([['oldest', 'Oldest'], ['newest', 'Newest']], sel.kind === 'query' && sel.order === 'newest' ? 'newest' : 'oldest', `${legend}: oldest or newest first`);
  age.el.hidden = many.value === 'all';
  age.onChange(changed);
  many.onChange((v) => { n.hidden = v !== 'n'; age.el.hidden = v === 'all'; changed(); });
  n.addEventListener('input', changed);
  const manyField = document.createElement('div');
  manyField.className = 'field';
  const manyRow = document.createElement('div');
  manyRow.className = 'manyrow';
  manyRow.append(many.el, n);
  manyField.append(Object.assign(document.createElement('span'), { className: 'lbl', textContent: 'How many' }), manyRow, age.el);
  q.append(field('Text', text), tags.field(), iconField, manyField);
  q.hidden = sel.kind !== 'query';
  kind.onChange((v) => { q.hidden = v !== 'query'; changed(); });
  text.addEventListener('input', changed);
  box.append(kind.el, q);
  return {
    el: box,
    onChange: (f) => listeners.push(f),
    /** strict=false is used for live previews, where half-typed input should not raise errors. */
    read: (strict = true) => {
      const k = kind.value;
      if (k === 'source' || k === 'target') return { kind: k };
      if (k !== 'query') throw new Error(`bug: selector kind ${k}`);
      let tagList;
      tagList = tags.read(strict);
      const out = { kind: 'query', q: text.value.trim(), tags: tagList, icons: [...icons.querySelectorAll('[aria-pressed="true"]')].map((b) => b.dataset.icon) };
      if (many.value === 'first') out.count = 1;
      if (many.value === 'n') {
        const k = Math.round(Number(n.value));
        if (strict && !(k >= 2 && k <= LIMITS.elements)) throw new UserError(`“${legend}”: how many must be a whole number from 2 to ${LIMITS.elements}.`);
        out.count = Math.min(Math.max(k || 2, 2), LIMITS.elements);
      }
      if (out.count && age.value === 'newest') out.order = 'newest';
      if (strict && !out.q && !out.tags.length && !out.icons.length) throw new UserError(`Give the “${legend}” query some text, tags or icons to match.`);
      return out;
    },
  };
}
const ACTION_KINDS = [['add', 'Add element'], ['split', 'Split out'], ['clone', 'Clone'], ['remove', 'Remove'], ['connect', 'Connect'], ['send', 'Send message'], ['move', 'Move'], ['restyle', 'Restyle']];
const DEFAULT_ACTION = {
  restyle: () => ({ kind: 'restyle', ghost: true }),
  move: () => ({ kind: 'move', which: { kind: 'source' }, into: 'target', leave: 'nothing', trail: false }),
  add: () => ({ kind: 'add', label: '', icon: null, tags: [], hue: null }),
  split: () => ({ kind: 'split' }), clone: () => ({ kind: 'clone' }), remove: () => ({ kind: 'remove' }),
  connect: () => ({ kind: 'connect', from: { kind: 'source' }, to: { kind: 'query', q: '', tags: [], icons: [] }, label: '', head: 'end', dash: 'solid', elasticity: 0 }),
  send: () => ({ kind: 'send', from: { kind: 'target' }, message: '' }),
};
/** Settings for one step, shown in the dialog; returns { el, read } where read() builds the action or throws a UserError. */
function actionBody(a, link) {
  const el = document.createElement('div');
  el.className = 'sub';
  switch (a.kind) {
    case 'add': {
      const label = textInput(a.label, 'e.g. Postgres (optional with an icon)', 60);
      const tags = tagEditor(a.tags);
      const iconLbl = uid('lbl'), hueLbl = uid('lbl');
      const icon = iconPicker(a.icon, iconLbl);
      const hue = huePicker(a.hue, hueLbl);
      const iconField = document.createElement('div'); iconField.className = 'field';
      iconField.append(Object.assign(document.createElement('span'), { className: 'lbl', id: iconLbl, textContent: 'Icon' }), icon.el);
      const hueField = document.createElement('div'); hueField.className = 'field';
      hueField.append(Object.assign(document.createElement('span'), { className: 'lbl', id: hueLbl, textContent: 'Chip colour' }), hue.el);
      el.append(field('New element label', label), iconField, hueField, tags.field());
      return { el, focus: label, read: () => {
        if (!label.value.trim() && !icon.value) throw new UserError('Give the new element a label or an icon.');
        return { kind: 'add', label: label.value.trim(), icon: icon.value, tags: tags.read(), hue: hue.value };
      } };
    }
    case 'remove': case 'split': case 'clone': {
      const [legend, note] = {
        remove: ['Remove', 'Removes the target, or every element the query matches when the message arrives (e.g. a tag of $env). Their connections go with them.'],
        split: ['Split out', 'The target, or every element the query matches, leaves its bubble, carried on away from the sender.'],
        clone: ['Clone', 'A copy of the target, or of every element the query matches (label, icon, image, tags, colour), appears beside it in the same bubble. Connections are not copied.'],
      }[a.kind];
      const which = selectorControl(legend, whichOf(a), [['target', 'Target'], ['query', 'Query']]);
      el.append(Object.assign(document.createElement('p'), { className: 'note', textContent: note }), which.el);
      return { el, focus: null, read: () => { const w = which.read(); return w.kind === 'target' ? { kind: a.kind } : { kind: a.kind, which: w }; } };
    }
    case 'restyle': {
      const which = selectorControl('What', whichOf(a));
      const box = (key, text) => {
        const c = Object.assign(document.createElement('input'), { type: 'checkbox', id: uid('c'), checked: !!a[key] });
        const l = Object.assign(document.createElement('label'), { className: 'check', htmlFor: c.id });
        l.append(c, text);
        return { c, l };
      };
      const ghost = box('ghost', 'Ghost: a faint wireframe, something that was here (queries no longer match it)');
      const strike = box('strike', 'Strike through the label');
      const checks = Object.assign(document.createElement('div'), { className: 'field' });
      checks.append(ghost.l, strike.l);
      el.append(Object.assign(document.createElement('p'), { className: 'note', textContent: 'Changes how elements look, e.g. ghost the record an exchange no longer owes you.' }), which.el, checks);
      return { el, focus: null, read: () => {
        if (!ghost.c.checked && !strike.c.checked) throw new UserError('Pick Ghost, Strike through or both.');
        const w = which.read();
        return { kind: 'restyle', ...(w.kind === 'target' ? {} : { which: w }), ...(ghost.c.checked ? { ghost: true } : {}), ...(strike.c.checked ? { strike: true } : {}) };
      } };
    }
    case 'move': {
      const which = selectorControl('What moves', whichOf(a));
      const into = segmented([['target', 'Target\'s bubble'], ['source', 'Source\'s bubble']], a.into, 'Into');
      const leave = segmented([['nothing', 'Nothing'], ['copy', 'Copy'], ['ghost', 'Ghost']], a.leave, 'Leave behind');
      const trail = Object.assign(document.createElement('input'), { type: 'checkbox', id: uid('c'), checked: a.trail });
      const trailLabel = Object.assign(document.createElement('label'), { className: 'check', htmlFor: trail.id });
      trailLabel.append(trail, 'Trail: a faint dashed line from what stays to what moved');
      const syncTrail = () => { trail.disabled = leave.value === 'nothing'; };
      leave.onChange(syncTrail);
      syncTrail();
      el.append(
        Object.assign(document.createElement('p'), { className: 'note', textContent: 'Moves elements into another bubble. Leave nothing to move the element itself (with its connections); a copy or a ghost leaves the original where it was and sends a twin, without connections.' }),
        which.el, labelled('Into', into), labelled('Leave behind', leave), Object.assign(document.createElement('div'), { className: 'field' }),
      );
      el.lastChild.append(trailLabel);
      return { el, focus: null, read: () => {
        const w = which.read();
        return { kind: 'move', ...(w.kind === 'target' ? {} : { which: w }), into: into.value, leave: leave.value, trail: trail.checked };
      } };
    }
    case 'connect': {
      const from = selectorControl('From', a.from), to = selectorControl('To', a.to);
      const label = textInput(a.label, 'optional', 60);
      const head = segmented([['end', 'End'], ['both', 'Both'], ['none', 'None']], a.head, 'Arrow');
      const dash = segmented([['solid', 'Solid'], ['dashed', 'Dashed'], ['flow', 'Flowing']], a.dash, 'Line');
      // Elasticity: same controls as the connection panel (a switch, then how loose).
      const elasticField = document.createElement('div');
      elasticField.className = 'field';
      const on = Object.assign(document.createElement('input'), { type: 'checkbox', id: uid('c'), checked: a.elasticity > 0 });
      const onLabel = Object.assign(document.createElement('label'), { className: 'check', htmlFor: on.id });
      onLabel.append(on, 'Rubber band');
      const amount = Object.assign(document.createElement('input'), { type: 'range', id: uid('r'), min: '0.05', max: '1', step: '0.05', value: String(a.elasticity > 0 ? a.elasticity : 0.5), disabled: !(a.elasticity > 0) });
      amount.setAttribute('aria-label', 'Elasticity amount');
      const out = Object.assign(document.createElement('output'), { textContent: a.elasticity > 0 ? a.elasticity.toFixed(2) : 'off' });
      const sync = () => { amount.disabled = !on.checked; out.textContent = on.checked ? Number(amount.value).toFixed(2) : 'off'; };
      on.addEventListener('change', sync);
      amount.addEventListener('input', sync);
      const rangeRow = Object.assign(document.createElement('div'), { className: 'range' });
      rangeRow.append(amount, out);
      elasticField.append(Object.assign(document.createElement('span'), { className: 'lbl', textContent: 'Elasticity' }), onLabel, rangeRow);
      const conn = Object.assign(document.createElement('div'), { className: 'sub' });
      conn.append(field('New line label', label), labelled('Arrow', head), labelled('Line', dash), elasticField);
      const lineSummary = () => [label.value.trim() && `“${label.value.trim()}”`, { solid: 'solid', dashed: 'dashed', flow: 'flowing' }[dash.value], on.checked && 'rubber band'].filter(Boolean).join(', ');
      const steps = stepper([
        { title: 'From', el: from.el, summary: () => selSummary(from.read(false)) },
        { title: 'To', el: to.el, summary: () => selSummary(to.read(false)) },
        { title: 'Connection', el: conn, summary: lineSummary },
      ]);
      from.onChange(steps.refresh); to.onChange(steps.refresh);
      for (const x of [label, on, amount]) x.addEventListener('input', steps.refresh);
      for (const x of [head.el, dash.el]) x.addEventListener('click', steps.refresh);
      el.append(steps.el);
      return { el, focus: null, read: () => ({ kind: 'connect', from: from.read(), to: to.read(), label: label.value.trim(), head: head.value, dash: dash.value, elasticity: on.checked ? Number(amount.value) : 0 }) };
    }
    case 'send': {
      const from = selectorControl('Senders', a.from);
      const find = Object.assign(document.createElement('button'), { type: 'button', className: 'btn', textContent: 'Find senders' });
      const found = Object.assign(document.createElement('div'), { className: 'found' });
      found.setAttribute('aria-live', 'polite');
      const pickLbl = uid('lbl');
      const picks = Object.assign(document.createElement('div'), { className: 'fchips' });
      picks.setAttribute('role', 'group'); picks.setAttribute('aria-labelledby', pickLbl);
      const pickField = document.createElement('div'); pickField.className = 'field';
      pickField.append(Object.assign(document.createElement('span'), { className: 'lbl', id: pickLbl, textContent: 'Message to send' }), picks);
      let chosen = a.message;
      const args = { ...(a.args ?? {}) };
      // Fields the chosen message asks for: map each to text that may use this message's own $fields.
      const mapField = document.createElement('div'); mapField.className = 'field';
      let chosenFields = [];
      const renderMapping = () => {
        mapField.hidden = !chosenFields.length;
        mapField.replaceChildren(Object.assign(document.createElement('span'), { className: 'lbl', textContent: `Fill in “${chosen}”` }), ...chosenFields.map((f) => {
          const inp = textInput(args[f] ?? '', 'e.g. $name, or fixed text', 60);
          inp.addEventListener('input', () => { args[f] = inp.value; });
          const row = Object.assign(document.createElement('div'), { className: 'maprow' });
          const lab = Object.assign(document.createElement('label'), { htmlFor: inp.id, textContent: f });
          row.append(lab, inp);
          return row;
        }));
      };
      // Run the selector against the stage as it is now, and offer the messages those elements can send.
      const runSelector = () => {
        const sel = from.read(false);
        const ids = sel.kind === 'query' && !filterActive({ q: sel.q, tags: sel.tags, icons: sel.icons }) ? [] : resolveSelector(app.scene, sel, link);
        const ix = indexOf(app.scene);
        const names = ids.filter((x) => ix.elements.has(x)).map((x) => ix.elements.get(x).label || 'unnamed');
        const opts = sendableMessages(app.scene, ids);
        const all = chosen && !opts.some((o) => o.label === chosen) ? [{ label: chosen, senders: [] }, ...opts] : opts;
        picks.replaceChildren(...all.map((o) => {
          const b = document.createElement('button');
          b.type = 'button'; b.className = 'fchip';
          b.setAttribute('aria-pressed', String(o.label === chosen));
          b.append(Object.assign(document.createElement('b'), { textContent: o.label }), Object.assign(document.createElement('span'), { className: 'from', textContent: o.senders.length ? ` from ${o.senders.join(', ')}` : ' not available from these elements now' }));
          b.addEventListener('click', () => { chosen = o.label; runSelector(); });
          return b;
        }));
        found.replaceChildren();
        if (!names.length) found.append('No elements match yet.');
        else {
          found.append(`${names.length} match: `, Object.assign(document.createElement('b'), { textContent: names.slice(0, 8).join(', ') + (names.length > 8 ? ` +${names.length - 8}` : '') }), '. ');
          found.append(opts.length ? `${opts.length} message${opts.length === 1 ? '' : 's'} available.` : 'None of them can send a message yet: add messages to their outgoing connections first.');
        }
        pickField.hidden = all.length === 0;
        chosenFields = all.find((o) => o.label === chosen)?.fields ?? Object.keys(args);
        renderMapping();
      };
      find.addEventListener('click', runSelector);
      from.onChange(runSelector);
      el.append(from.el, find, found, pickField, mapField);
      runSelector();
      return { el, focus: null, read: () => {
        const sel = from.read();
        if (!chosen) throw new UserError('Pick which message the senders should send. Use Find senders to see what they can send.');
        const mapped = Object.fromEntries(chosenFields.filter((f) => (args[f] ?? '').trim()).map((f) => [f, args[f].trim()]));
        return { kind: 'send', from: sel, message: chosen, ...(Object.keys(mapped).length ? { args: mapped } : {}) };
      } };
    }
    default: throw new Error(`bug: no editor for action ${a.kind}`);
  }
}
// ---- message editor: label + reorderable step list; each step edits in a dialog ----
// The message's input fields: chips over the hidden #mFields list (which the rest of the editor reads).
// Fields a step uses are added automatically and can't be removed while a step uses them.
const draftFields = () => { try { return parseFields($('mFields').value); } catch { return []; } };
function renderFieldChips() {
  const d = app.msgDraft;
  if (!d) return;
  const used = new Set(d.actions.flatMap((a) => actionTexts(a).filter(Boolean).flatMap(fieldRefs)));
  const fields = [...new Set([...draftFields(), ...used])];
  $('mFields').value = fields.join(', ');
  renderTagChips($('mFieldTags'), fields.map((f) => `$${f}`), (t) => { $('mFields').value = draftFields().filter((f) => `$${f}` !== t).join(', '); renderFieldChips(); }, new Set([...used].map((f) => `$${f}`)));
}
/** Turn the half-typed field into a chip; false (after reporting) when it can't be a field. */
export function commitFieldInput() {
  const raw = $('mFieldIn').value.trim();
  if (!raw) return true;
  try { $('mFields').value = parseFields([...draftFields(), ...raw.split(/[\s,]+/)].join(', ')).join(', '); } catch (err) { showError(err); return false; }
  $('mFieldIn').value = '';
  renderFieldChips();
  return true;
}
$('mFieldIn').addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ',') { ev.preventDefault(); commitFieldInput(); } });
export function renderSteps() {
  const d = app.msgDraft;
  const list = $('mActs');
  if (!d) { list.replaceChildren(); return; }
  renderFieldChips();
  list.replaceChildren(...d.actions.map((a, i) => {
    const li = document.createElement('li');
    li.dataset.i = String(i);
    const handle = Object.assign(document.createElement('button'), { type: 'button', className: 'grip' });
    handle.setAttribute('aria-label', `Step ${i + 1}: drag, or use the up and down arrow keys, to reorder`);
    handle.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>';
    handle.addEventListener('pointerdown', (ev) => { ev.preventDefault(); dragReorder(ev, li, [...list.children], list, 'y', moveStep); });
    handle.addEventListener('keydown', (ev) => {
      if (ev.key !== 'ArrowUp' && ev.key !== 'ArrowDown') return;
      ev.preventDefault();
      const j = i + (ev.key === 'ArrowUp' ? -1 : 1);
      if (j < 0 || j >= d.actions.length) return;
      moveStep(i, j);
      $('mActs').children[j].querySelector('.grip').focus();
    });
    const open = Object.assign(document.createElement('button'), { type: 'button', className: 'sopen' });
    open.innerHTML = glyph(a.kind);
    open.append(Object.assign(document.createElement('span'), { textContent: describeAction(a) }));
    open.setAttribute('aria-label', `Edit step ${i + 1}: ${describeAction(a)}`);
    open.addEventListener('click', () => openStepDialog(i));
    const del = Object.assign(document.createElement('button'), { type: 'button', className: 'sdel', textContent: '✕' });
    del.setAttribute('aria-label', `Delete step ${i + 1}`);
    del.disabled = d.actions.length === 1;
    del.title = d.actions.length === 1 ? 'A message needs at least one step' : 'Delete step';
    del.addEventListener('click', () => { app.msgDraft = { ...d, actions: d.actions.filter((_, k) => k !== i) }; renderSteps(); });
    li.append(handle, open, del);
    return li;
  }));
  $('mActAdd').disabled = d.actions.length >= LIMITS.actions;
}
function moveStep(i, j) {
  const d = app.msgDraft;
  const actions = [...d.actions];
  const [x] = actions.splice(i, 1);
  actions.splice(j, 0, x);
  app.msgDraft = { ...d, actions };
  renderSteps();
}
let stepEdit = null;
 // { index | null (new), kind, body, original, quick }
/** quick: a brand-new message in one go: its label sits at the top and Save adds the message too. */
export function openStepDialog(index, quick = false) {
  const d = app.msgDraft;
  if (!d) throw new Error('bug: step dialog without a message draft');
  // What the steps see as the message's ends; an element's own action is both.
  const link = d.at.kind === 'link' ? indexOf(app.scene).links.get(d.at.id) : { from: d.at.id, to: d.at.id };
  const original = index === null ? DEFAULT_ACTION.add() : d.actions[index];
  stepEdit = { index, original, kind: original.kind, body: null, quick, saved: false };
  $('stepDlgTitle').textContent = quick ? 'New message' : index === null ? `Step ${d.actions.length + 1}` : `Step ${index + 1}`;
  $('stepMsgField').hidden = !quick;
  $('stepMsgLabel').value = '';
  $('stepSave').textContent = quick ? 'Save' : 'Save step';
  stepProblem(null); syncStepSave();
  const kinds = $('stepKinds');
  kinds.replaceChildren(...ACTION_KINDS.map(([k, name]) => {
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.kind = k;
    b.innerHTML = glyph(k);
    b.append(Object.assign(document.createElement('span'), { textContent: name }));
    b.addEventListener('click', () => setStepKind(k, link));
    return b;
  }));
  setStepKind(original.kind, link);
  $('stepDlg').showModal();
  (quick ? $('stepMsgLabel') : stepEdit.body.focus ?? kinds.querySelector('[aria-pressed="true"]')).focus();
}
function setStepKind(kind, link) {
  stepEdit.kind = kind;
  for (const b of $('stepKinds').children) b.setAttribute('aria-pressed', String(b.dataset.kind === kind));
  const seed = kind === stepEdit.original.kind ? stepEdit.original : DEFAULT_ACTION[kind]();
  stepEdit.body = actionBody(seed, link);
  const fields = draftFields(); // a bad list is reported when the message is saved
  const hint = fields.length && ['add', 'connect', 'send'].includes(kind)
    ? [Object.assign(document.createElement('p'), { className: 'note', textContent: `This message's fields: ${fields.map((f) => `$${f}`).join(', ')}. Use them in the text boxes and tags below.` })] : [];
  $('stepBody').replaceChildren(...hint, stepEdit.body.el);
}
// Problems are shown in the dialog, not in the app bar behind it.
const stepProblem = (err) => { $('stepErr').hidden = !err; $('stepErr').textContent = err ? err.message ?? String(err) : ''; };
const needsLabel = () => !!stepEdit?.quick && !$('stepMsgLabel').value.trim();
function syncStepSave() {
  $('stepSave').setAttribute('aria-disabled', String(needsLabel()));
  if (!needsLabel()) $('stepMsgErr').hidden = true;
}
$('stepMsgLabel').addEventListener('input', syncStepSave);
$('stepForm').addEventListener('input', () => stepProblem(null));
$('stepForm').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const quick = stepEdit.quick;
  if (needsLabel()) { $('stepMsgErr').hidden = false; $('stepMsgLabel').focus(); return; }
  let action;
  try { action = parseOrThrow(ActionSchema, stepEdit.body.read(), 'Step'); } catch (err) { stepProblem(err); return; }
  const d = app.msgDraft;
  const actions = stepEdit.index === null ? [...d.actions, action] : d.actions.map((x, k) => (k === stepEdit.index ? action : x));
  app.msgDraft = { ...d, actions };
  stepEdit.saved = true;
  $('stepDlg').close();
  renderSteps();
  if (quick) { $('mLabel').value = $('stepMsgLabel').value.trim(); $('msgEd').requestSubmit(); } // save the message too (fields fill in from the step)
});
$('stepCancel').addEventListener('click', () => $('stepDlg').close());
$('stepClose').addEventListener('click', () => $('stepDlg').close());
$('stepDlg').addEventListener('close', () => {
  const dropDraft = stepEdit?.quick && !stepEdit.saved; // cancelled a new message: nothing to keep
  stepEdit = null; $('stepBody').replaceChildren();
  if (dropDraft) $('mCancel').click(); // closes the message editor without steps importing it
});
$('mActAdd').addEventListener('click', () => openStepDialog(null));
