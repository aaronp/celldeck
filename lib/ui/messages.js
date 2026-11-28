// Messages on connections: sending, delivery, the message bar and editor.
import { LIMITS, MessageSchema, UserError, actionTexts, clamp, describeMessage, fieldRefs, indexOf, linkGeometry, messageCommand, parseFields, parseOrThrow, pointAlong } from '../core.js';
import { $, newId, uid } from './dom.js';
import { app, dispatch, render, selectedLinkId, showError } from './state.js';
import { commitFieldInput, glyph, openStepDialog, renderSteps } from './steps.js';

/** Messages the selected element can send right now: one per message on each connection that starts at it. */
export function availableMessages() {
  if (app.selection?.kind !== 'element') return [];
  const ix = indexOf(app.scene);
  return app.scene.links.filter((l) => l.from === app.selection.id).flatMap((l) => l.messages.map((msg) => ({ link: l, msg, target: ix.elements.get(l.to) })));
}
function sendMessage(linkId, messageId, depth = 0, values = {}) {
  const l = indexOf(app.scene).links.get(linkId);
  if (!l) throw new Error(`bug: send on missing connection ${linkId}`);
  const msg = l.messages.find((m) => m.id === messageId);
  if (!msg) throw new Error(`bug: send of missing message ${messageId}`);
  const body = app.rt.links[linkId];
  const g = body && linkGeometry(app.rt, body);
  const len = g ? pointAlong(g.pts, 1).total : 200;
  app.packets = [...app.packets, { key: newId('pk'), linkId, messageId, depth, values, label: msg.label, start: app.rt.t, dur: clamp(len / 380, 0.7, 1.8) }];
}
/** Send a message from its button: straight away, or after asking for its fields in a small form under the message bar. */
export function requestSend(linkId, messageId) {
  const msg = indexOf(app.scene).links.get(linkId)?.messages.find((m) => m.id === messageId);
  if (!msg) throw new Error(`bug: send of missing message ${messageId}`);
  if (!msg.fields?.length) { sendMessage(linkId, messageId); return; }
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
    if (!indexOf(app.scene).links.get(linkId)?.messages.some((m) => m.id === messageId)) { showError(new UserError(`“${msg.label}” is no longer on the stage.`)); return; }
    sendMessage(linkId, messageId, 0, Object.fromEntries(inputs.map((inp) => [inp.name, inp.value.trim()])));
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
  for (const pk of arrived) {
    try {
      const { cmd, hints, sends, notes } = messageCommand(app.scene, app.rt, { kind: 'link', id: pk.linkId }, pk.messageId, newId('m'), pk.values);
      if (cmd.cmds.length && !dispatch(cmd, hints)) continue;
      if (notes.length) showError(new UserError(notes.join(' ')));
      if (sends.length && pk.depth + 1 >= LIMITS.chain) { showError(new UserError(`Stopped a chain of messages after ${LIMITS.chain} hops, so a loop cannot run forever.`)); continue; }
      for (const sd of sends) {
        if (sd.at.kind === 'link') sendMessage(sd.at.id, sd.messageId, pk.depth + 1, sd.values);
        else showError(new UserError('Element actions are not wired up in the page yet.')); // replaced in Task 4
      }
    } catch (err) { showError(err); }
  }
}
function openMessageEditor(linkId, messageId) {
  const l = indexOf(app.scene).links.get(linkId);
  if (!l) throw new Error(`bug: editor for missing connection ${linkId}`);
  const existing = messageId === null ? null : l.messages.find((m) => m.id === messageId);
  if (messageId !== null && !existing) throw new Error(`bug: editor for missing message ${messageId}`);
  if (!existing && l.messages.length >= LIMITS.messages) { showError(new UserError(`A connection holds up to ${LIMITS.messages} messages.`)); return; }
  app.msgDraft = { linkId, messageId, actions: existing ? existing.actions : [] };
  $('msgEdTitle').textContent = existing ? `Edit “${existing.label}”` : 'New message';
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
  const l = indexOf(app.scene).links.get(d.linkId);
  const messages = d.messageId === null ? [...l.messages, msg] : l.messages.map((m) => (m.id === d.messageId ? msg : m));
  if (dispatch({ type: 'updateLink', id: d.linkId, patch: { messages } })) closeMessageEditor();
});
$('mCancel').addEventListener('click', closeMessageEditor);
$('lMsgAdd').addEventListener('click', () => openMessageEditor(selectedLinkId(), null));
let msgDeleteArmed = null;
export function renderMessages() {
  // Connection panel: its messages, and the editor if it belongs to this connection.
  const sel = app.selection;
  const l = sel?.kind === 'link' ? indexOf(app.scene).links.get(sel.id) : null;
  if (app.msgDraft && (!l || app.msgDraft.linkId !== l.id)) app.msgDraft = null;
  $('msgEd').hidden = !app.msgDraft;
  renderSteps();
  $('lMsgAdd').hidden = !!app.msgDraft;
  if (l) {
    const ix = indexOf(app.scene);
    const from = ix.elements.get(l.from), to = ix.elements.get(l.to);
    $('lMsgs').replaceChildren(...l.messages.map((m) => {
      const li = document.createElement('li');
      const txt = document.createElement('div'); txt.className = 'mtxt';
      txt.append(Object.assign(document.createElement('b'), { textContent: m.label }), Object.assign(document.createElement('span'), { textContent: `${describeMessage(m)} · ${from.label || 'start'} → ${to.label || 'end'}` }));
      const send = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Send' });
      send.addEventListener('click', () => requestSend(l.id, m.id));
      const edit = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Edit' });
      edit.addEventListener('click', () => openMessageEditor(l.id, m.id));
      const armed = msgDeleteArmed === m.id;
      const del = Object.assign(document.createElement('button'), { type: 'button', textContent: armed ? 'Confirm' : 'Delete', className: armed ? 'armed' : '' });
      del.setAttribute('aria-label', armed ? `Confirm deleting message ${m.label}` : `Delete message ${m.label}`);
      del.addEventListener('click', () => {
        if (msgDeleteArmed !== m.id) {
          msgDeleteArmed = m.id; renderMessages();
          setTimeout(() => { if (msgDeleteArmed === m.id) { msgDeleteArmed = null; renderMessages(); } }, 3000);
          return;
        }
        msgDeleteArmed = null;
        dispatch({ type: 'updateLink', id: l.id, patch: { messages: l.messages.filter((x) => x.id !== m.id) } });
      });
      li.append(txt, send, edit, del);
      return li;
    }));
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
  bar.replaceChildren(head, ...avail.map(({ link, msg, target }, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'mbtn';
    b.title = `${describeMessage(msg)}${i < 9 ? ` (key ${i + 1})` : ''}`;
    if (i < 9) b.append(Object.assign(document.createElement('span'), { className: 'k', textContent: String(i + 1) }));
    b.insertAdjacentHTML('beforeend', glyph(msg.actions[0].kind));
    b.append(Object.assign(document.createElement('span'), { textContent: msg.label }), Object.assign(document.createElement('span'), { className: 'to', textContent: `→ ${target.label || 'target'}` }));
    b.addEventListener('click', () => requestSend(link.id, msg.id));
    return b;
  }));
  if (wasHidden) { bar.style.animation = 'none'; void bar.offsetWidth; bar.style.animation = ''; }
}
