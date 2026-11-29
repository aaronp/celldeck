// Messages on connections and elements' own actions: sending, delivery, the message bar and editor.
// A message is found by where it lives: at = { kind: 'link', id } travels as a packet; { kind: 'element', id } runs at once.
import { LIMITS, MessageSchema, UserError, actionTexts, admitSends, clamp, describeAction, describeMessage, fieldRefs, fillAction, findMessage, fitPresses, indexOf, linkGeometry, messageCommand, parseFields, parseOrThrow, pointAlong, presentedScene } from '../core.js';
import { $, newId, uid } from './dom.js';
import { app, dispatch, render, selectedLinkId, setScene, showError } from './state.js';
import { commitFieldInput, glyph, openStepDialog, renderSteps } from './steps.js';
import { goToView, replayPresses, sceneSig, setPressPlayer, updateView } from './views.js';

/** What the selected element can send right now: its own actions first, then each message on each connection that starts at it. */
export function availableMessages() {
  if (app.selection?.kind !== 'element') return [];
  const ix = indexOf(app.scene);
  const e = ix.elements.get(app.selection.id);
  if (!e) return [];
  return [
    ...(e.messages ?? []).map((msg) => ({ at: { kind: 'element', id: e.id }, msg, target: null })),
    ...app.scene.links.filter((l) => l.from === e.id).flatMap((l) => l.messages.map((msg) => ({ at: { kind: 'link', id: l.id }, msg, target: ix.elements.get(l.to) }))),
  ];
}
function sendMessage(linkId, messageId, depth, values, trigger) {
  const l = indexOf(app.scene).links.get(linkId);
  if (!l) throw new Error(`bug: send on missing connection ${linkId}`);
  const msg = l.messages.find((m) => m.id === messageId);
  if (!msg) throw new Error(`bug: send of missing message ${messageId}`);
  const body = app.rt.links[linkId];
  const g = body && linkGeometry(app.rt, body);
  const len = g ? pointAlong(g.pts, 1).total : 200;
  app.packets = [...app.packets, { key: newId('pk'), linkId, messageId, depth, values, trigger, label: msg.label, start: app.rt.t, dur: clamp(len / 380, 0.7, 1.8) }];
}
/** Launch a message: a connection's travels as a packet; an element's own action runs now, with a pulse. */
// trigger: one per button press, shared by everything it sets off (see admitSends).
function fire(at, messageId, depth = 0, values = {}, trigger = { left: LIMITS.chainSends, stopped: false }) {
  if (at.kind === 'link') { sendMessage(at.id, messageId, depth, values, trigger); return; }
  app.pulses = [...app.pulses, { id: at.id, start: app.rt.t }];
  deliver(at, messageId, values, depth, trigger);
}
/** Every button press ends here once its values are known: recorded onto the active view while Record is on, then fired. */
export function pressFromButton(at, messageId, values) {
  const id = app.activeViewId;
  if (app.recording && app.views.some((v) => v.id === id)) {
    const snap = presentedScene(app.views, id);
    const press = { at, messageId, ...(Object.keys(values).length ? { values } : {}) };
    const { dropped } = fitPresses(snap, [press]);
    if (dropped.length) {
      const owner = (at.kind === 'link' ? indexOf(app.scene).links : indexOf(app.scene).elements).get(at.id);
      const gone = !(at.kind === 'link' ? indexOf(snap).links : indexOf(snap).elements).has(at.id);
      showError(new UserError(gone ? `Recording: “${owner?.label || at.id}” was made by an earlier press, so it can't be replayed. Not recorded.` : `${dropped[0].note} Not recorded.`));
      return;
    }
    const old = app.views.find((v) => v.id === id)?.presses ?? [];
    if (old.length >= LIMITS.presses) { showError(new UserError(`A slide records up to ${LIMITS.presses} presses. Not recorded.`)); return; }
    // Replay runs this press after the slide's earlier ones, so a recording's first press starts from there,
    // with no chain from before still travelling.
    if (app.recordFresh) {
      const start = replayPresses(snap, old);
      if (start.fail) { showError(new UserError(`Recording: this slide's ${start.fail} Not recorded.`)); return; }
      if (app.packets.length || sceneSig(app.scene) !== sceneSig(start.scene)) {
        goToView(id); app.recording = true;
        if (old.length) setScene(start.scene, { history: true });
      }
    }
    app.recordFresh = false;
    updateView({ presses: [...old, press] });
    render();
  }
  fire(at, messageId, 0, values);
}
/** Present mode's →: play the active slide's next recorded press. False when none is left; true (and ignored) while a chain still travels. */
export function playNextPress() {
  const p = app.views.find((v) => v.id === app.activeViewId)?.presses?.[app.pressAt];
  if (app.packets.length && (p || app.pressAt > 0)) return true; // a chain still travels: wait, even to leave the slide
  if (!p) return false;
  app.captionTrigger = { left: LIMITS.chainSends, stopped: false };
  app.caption = [];
  app.pressAt++;
  // Earlier presses, or the presenter, can remove what a later press fires on: say so and carry on.
  if (!findMessage(app.scene, p.at, p.messageId)) {
    const label = findMessage(presentedScene(app.views, app.activeViewId), p.at, p.messageId)?.msg.label ?? p.messageId;
    showError(new UserError(`“${label}” can't play: its ${p.at.kind === 'link' ? 'connection' : 'element'} is no longer on the stage.`));
    render();
    return true;
  }
  fire(p.at, p.messageId, 0, p.values ?? {}, app.captionTrigger);
  render();
  return true;
}
setPressPlayer(playNextPress);
/** Send a message from its button: straight away, or after asking for its fields in a small form under the message bar. */
export function requestSend(at, messageId) {
  const msg = findMessage(app.scene, at, messageId)?.msg;
  if (!msg) throw new Error(`bug: send of missing message ${messageId}`);
  if (!msg.fields?.length) { pressFromButton(at, messageId, {}); return; }
  const form = $('msgForm');
  const inputs = msg.fields.map((f) => Object.assign(document.createElement('input'), { type: 'text', id: uid('mf'), name: f, maxLength: 60, autocomplete: 'off', required: true }));
  form.replaceChildren(
    Object.assign(document.createElement('h3'), { textContent: msg.label }),
    ...inputs.map((inp) => {
      const row = Object.assign(document.createElement('div'), { className: 'maprow' });
      row.append(Object.assign(document.createElement('label'), { htmlFor: inp.id, textContent: inp.name }), inp);
      return row;
    }),
    (() => {
      const row = Object.assign(document.createElement('div'), { className: 'actions' });
      const cancel = Object.assign(document.createElement('button'), { type: 'button', className: 'btn', textContent: 'Cancel' });
      cancel.addEventListener('click', closeSendForm);
      row.append(Object.assign(document.createElement('button'), { type: 'submit', className: 'btn primary', textContent: 'Send' }), cancel);
      return row;
    })(),
  );
  form.onsubmit = (ev) => {
    ev.preventDefault();
    closeSendForm();
    if (!findMessage(app.scene, at, messageId)) { showError(new UserError(`“${msg.label}” is no longer on the stage.`)); return; }
    pressFromButton(at, messageId, Object.fromEntries(inputs.map((inp) => [inp.name, inp.value.trim()])));
  };
  const bar = $('msgbar');
  form.style.top = bar.hidden ? '' : `${bar.offsetTop + bar.offsetHeight + 8}px`;
  form.hidden = false;
  inputs[0].focus();
}
function closeSendForm() { $('msgForm').hidden = true; $('msgForm').replaceChildren(); }
$('msgForm').addEventListener('keydown', (ev) => { ev.stopPropagation(); if (ev.key === 'Escape') closeSendForm(); });
 // typing here is not a stage shortcut

export function deliverArrivedPackets() {
  const arrived = app.packets.filter((pk) => app.rt.t - pk.start >= pk.dur);
  if (!arrived.length) return;
  app.packets = app.packets.filter((pk) => !arrived.includes(pk));
  for (const pk of arrived) deliver({ kind: 'link', id: pk.linkId }, pk.messageId, pk.values, pk.depth, pk.trigger);
}
/** Apply what a message does, then launch what it sends; the hop limit is checked before anything further fires. */
function deliver(at, messageId, values, depth, trigger) {
  try {
    const msg = findMessage(app.scene, at, messageId)?.msg;
    const { cmd, hints, sends, notes } = messageCommand(app.scene, app.rt, at, messageId, newId('m'), values);
    if (cmd.cmds.length && !dispatch(cmd, hints)) return;
    if (msg && trigger === app.captionTrigger) { app.caption = [...app.caption, { label: msg.label, steps: msg.actions.map((a) => describeAction(fillAction(a, values))) }]; render(); }
    if (notes.length) showError(new UserError(notes.join(' ')));
    const { ok, note } = admitSends(trigger, depth, sends.length);
    if (note) showError(new UserError(note));
    if (ok) for (const sd of sends) fire(sd.at, sd.messageId, depth + 1, sd.values, trigger);
  } catch (err) { showError(err); }
}
/** The messages list of whatever owns the draft: a connection's messages or an element's own actions. */
const ownerOf = (at) => (at.kind === 'link' ? indexOf(app.scene).links.get(at.id) : indexOf(app.scene).elements.get(at.id));
function openMessageEditor(at, messageId) {
  const owner = ownerOf(at);
  if (!owner) throw new Error(`bug: editor for missing ${at.kind} ${at.id}`);
  const list = owner.messages ?? [];
  const existing = messageId === null ? null : list.find((m) => m.id === messageId);
  if (messageId !== null && !existing) throw new Error(`bug: editor for missing message ${messageId}`);
  const own = at.kind === 'element';
  if (!existing && list.length >= LIMITS.messages) { showError(new UserError(own ? `An element holds up to ${LIMITS.messages} actions.` : `A connection holds up to ${LIMITS.messages} messages.`)); return; }
  app.msgDraft = { at, messageId, actions: existing ? existing.actions : [] };
  // One editor form, shown under whichever panel owns the draft.
  if (own) $('eActAdd').after($('msgEd')); else $('lMsgAdd').parentElement.after($('msgEd'));
  $('mActsLbl').textContent = own ? 'When it runs, in order' : 'When it arrives, in order';
  $('msgEdTitle').textContent = existing ? `Edit “${existing.label}”` : own ? 'New action' : 'New message';
  $('mLabel').value = existing?.label ?? '';
  $('mFields').value = (existing?.fields ?? []).join(', ');
  $('mFieldIn').value = '';
  render();
  if (existing) $('mLabel').focus();
  else openStepDialog(null, true);
}
function closeMessageEditor() { app.msgDraft = null; render(); }
$('msgEd').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const d = app.msgDraft;
  if (!d) throw new Error('bug: message form submitted with no draft');
  let msg;
  try {
    const label = $('mLabel').value.trim();
    if (!label) throw new UserError('Give the message a label; it appears on the send button and on the packet.');
    if (!d.actions.length) throw new UserError('Add at least one step.');
    if (!commitFieldInput()) return;
    const fields = parseFields($('mFields').value);
    d.actions.forEach((a, i) => {
      const unknown = [...new Set(actionTexts(a).flatMap(fieldRefs))].filter((f) => !fields.includes(f));
      if (unknown.length) throw new UserError(`Step ${i + 1} uses ${unknown.map((f) => `$${f}`).join(', ')}, which ${unknown.length > 1 ? 'are not fields' : 'is not a field'} of this message. Add ${unknown.length > 1 ? 'them' : 'it'} to Input fields, or write $$ for a plain $.`);
    });
    msg = parseOrThrow(MessageSchema, { id: d.messageId ?? newId('msg'), label, ...(fields.length ? { fields } : {}), actions: d.actions }, 'Message');
  } catch (err) { showError(err); return; }
  const list = ownerOf(d.at)?.messages ?? [];
  const messages = d.messageId === null ? [...list, msg] : list.map((m) => (m.id === d.messageId ? msg : m));
  if (dispatch({ type: d.at.kind === 'link' ? 'updateLink' : 'updateElement', id: d.at.id, patch: { messages } })) closeMessageEditor();
});
$('mCancel').addEventListener('click', closeMessageEditor);
$('lMsgAdd').addEventListener('click', () => openMessageEditor({ kind: 'link', id: selectedLinkId() }, null));
$('eActAdd').addEventListener('click', () => { if (app.selection?.kind === 'element') openMessageEditor({ kind: 'element', id: app.selection.id }, null); });
let msgDeleteArmed = null;
/** One row of a messages or actions list: label + what it does, then Send, Edit and an armed Delete. */
function messageRow(at, m, subtitle) {
  const owner = ownerOf(at);
  const li = document.createElement('li');
  const txt = document.createElement('div'); txt.className = 'mtxt';
  txt.append(Object.assign(document.createElement('b'), { textContent: m.label }), Object.assign(document.createElement('span'), { textContent: subtitle }));
  const send = Object.assign(document.createElement('button'), { type: 'button', textContent: at.kind === 'link' ? 'Send' : 'Run' });
  send.addEventListener('click', () => requestSend(at, m.id));
  const edit = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Edit' });
  edit.addEventListener('click', () => openMessageEditor(at, m.id));
  const armed = msgDeleteArmed === m.id;
  const del = Object.assign(document.createElement('button'), { type: 'button', textContent: armed ? 'Confirm' : 'Delete', className: armed ? 'armed' : '' });
  del.setAttribute('aria-label', armed ? `Confirm deleting ${m.label}` : `Delete ${m.label}`);
  del.addEventListener('click', () => {
    if (msgDeleteArmed !== m.id) {
      msgDeleteArmed = m.id; renderMessages();
      setTimeout(() => { if (msgDeleteArmed === m.id) { msgDeleteArmed = null; renderMessages(); } }, 3000);
      return;
    }
    msgDeleteArmed = null;
    dispatch({ type: at.kind === 'link' ? 'updateLink' : 'updateElement', id: at.id, patch: { messages: owner.messages.filter((x) => x.id !== m.id) } });
  });
  li.append(txt, send, edit, del);
  return li;
}
export function renderMessages() {
  // Connection panel: its messages; element panel: its own actions; the editor under whichever owns the draft.
  const sel = app.selection;
  const ix = indexOf(app.scene);
  const l = sel?.kind === 'link' ? ix.links.get(sel.id) : null;
  const e = sel?.kind === 'element' ? ix.elements.get(sel.id) : null;
  const d = app.msgDraft;
  if (d && !(d.at.kind === 'link' ? l && d.at.id === l.id : e && d.at.id === e.id)) app.msgDraft = null;
  $('msgEd').hidden = !app.msgDraft;
  renderSteps();
  $('lMsgAdd').hidden = $('eActAdd').hidden = !!app.msgDraft;
  if (e) $('eActs').replaceChildren(...(e.messages ?? []).map((m) => messageRow({ kind: 'element', id: e.id }, m, describeMessage(m))));
  if (l) {
    const from = ix.elements.get(l.from), to = ix.elements.get(l.to);
    $('lMsgs').replaceChildren(...l.messages.map((m) => messageRow({ kind: 'link', id: l.id }, m, `${describeMessage(m)} · ${from.label || 'start'} → ${to.label || 'end'}`)));
  }

  // Message bar for the selected element (edit and present).
  const avail = availableMessages();
  const bar = $('msgbar');
  const wasHidden = bar.hidden;
  bar.hidden = avail.length === 0;
  if (!avail.length) return;
  const src = indexOf(app.scene).elements.get(app.selection.id);
  const head = document.createElement('span');
  head.className = 'from';
  head.append('From ', Object.assign(document.createElement('b'), { textContent: src.label || 'this element' }));
  bar.replaceChildren(head, ...avail.map(({ at, msg, target }, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'mbtn';
    b.title = `${describeMessage(msg)}${i < 9 ? ` (key ${i + 1})` : ''}`;
    if (i < 9) b.append(Object.assign(document.createElement('span'), { className: 'k', textContent: String(i + 1) }));
    b.insertAdjacentHTML('beforeend', glyph(msg.actions[0].kind));
    b.append(Object.assign(document.createElement('span'), { textContent: msg.label }));
    if (target) b.append(Object.assign(document.createElement('span'), { className: 'to', textContent: `→ ${target.label || 'target'}` }));
    b.addEventListener('click', () => requestSend(at, msg.id));
    return b;
  }));
  if (wasHidden) { bar.style.animation = 'none'; void bar.offsetWidth; bar.style.animation = ''; }
}
