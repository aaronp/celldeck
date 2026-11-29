import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EMPTY_DECK, ICONS, UserError, applyCommand, whichOf, describeSelector, resolveSelector, pickElements, fillAction, parseTags, parseFields, actionTexts, newElement, parseOrThrow, SelectorSchema, sendableMessages, admitSends, LIMITS, ActionSchema } from '../lib/core.js';

const scene = EMPTY_DECK.scene;
const link = { id: 'l', from: 'el-ui', to: 'el-identity' };
const query = (q, tags = [], icons = []) => ({ kind: 'query', q, tags, icons });

test('whichOf defaults to the target', () => {
  assert.deepEqual(whichOf({ kind: 'clone' }), { kind: 'target' });
  assert.deepEqual(whichOf({ kind: 'clone', which: query('db') }), query('db'));
});

test('describeSelector names source, target and query conditions', () => {
  assert.equal(describeSelector({ kind: 'source' }), 'source');
  assert.equal(describeSelector(query('db', ['prod'], ['database'])), `“db” + #prod + ${ICONS.database[0]}`);
  assert.equal(describeSelector(query('')), 'nothing');
});

test('resolveSelector drops ids that are no longer on the stage', () => {
  const gone = applyCommand(scene, { type: 'deleteElement', id: 'el-identity' });
  assert.deepEqual(resolveSelector(gone, { kind: 'target' }, link), []);
});

test('pickElements throws a UserError naming the message and the verb', () => {
  assert.throws(() => pickElements(scene, link, query('zzz-no-match'), 'm', 'clone'), (e) => e instanceof UserError && /^“m”: nothing matched .* to clone\.$/.test(e.message));
  const gone = applyCommand(scene, { type: 'deleteElement', id: 'el-identity' });
  assert.throws(() => pickElements(gone, link, { kind: 'target' }, 'm', 'clone'), (e) => e instanceof UserError && /target was removed/.test(e.message));
  assert.deepEqual(pickElements(scene, link, { kind: 'target' }, 'm', 'clone'), ['el-identity']);
});

test('fillAction rejects unknown kinds', () => {
  assert.throws(() => fillAction({ kind: 'nope' }, {}), /bug: unknown action/);
});

test('parseTags normalises plain tags and keeps $field tags', () => {
  assert.deepEqual(parseTags('Prod, $env ,prod'), ['prod', '$env']);
});

test('parseFields accepts up to 8 identifiers', () => {
  assert.deepEqual(parseFields('name, $env'), ['name', 'env']);
  assert.throws(() => parseFields('a,b,c,d,e,f,g,h,i'), UserError);
});

test('actionTexts lists every templated string of a step', () => {
  assert.deepEqual(actionTexts({ kind: 'connect', from: { kind: 'source' }, to: query('$q', ['$t']), label: 'L' }), ['L', '$q', '$t']);
  assert.deepEqual(actionTexts({ kind: 'clone' }), []);
});

// ---- move ----
// Device bubble with key + wallet; chain bubble with accounts. key → accounts carries one message whose only step is the move.
import { createRuntime, messageCommand, newLink, describeAction as describe } from '../lib/core.js';
const el = (id, bubbleId) => ({ id, bubbleId, label: id, icon: 'lock', imageId: null, tags: [], hue: null });
const base = {
  stage: { grid: true, color: null, opacity: 1 },
  bubbles: [{ id: 'dev', title: 'Device', hue: 'teal', x: -250, y: 0, orbit: null, tags: [] }, { id: 'chain', title: 'Chain', hue: 'violet', x: 250, y: 0, orbit: null, tags: [] }],
  elements: [el('key', 'dev'), el('wallet', 'dev'), el('accounts', 'chain')],
  links: [],
};
/** Send one message carrying `move` along key → accounts; returns the scene after and the hints. */
function sendMove(move, values = {}) {
  const msg = { id: 'm', label: 'publish', fields: Object.keys(values), actions: [move] };
  const s = applyCommand(base, { type: 'addLink', link: { id: 'k2a', from: 'key', to: 'accounts', label: '', head: 'end', dash: 'solid', elasticity: 0, tags: [], messages: [msg] } });
  const r = messageCommand(s, createRuntime(s, { x: 0, y: 0, zoom: 1 }), { kind: 'link', id: 'k2a' }, 'm', 's', values);
  return { before: s, after: applyCommand(s, r.cmd), hints: r.hints };
}
const byId = (s, id) => s.elements.find((e) => e.id === id);
const mv = (over) => ({ kind: 'move', which: { kind: 'source' }, into: 'target', leave: 'nothing', trail: false, ...over });

test('move, leaving nothing: the element itself moves and keeps its connections', () => {
  const { before, after } = sendMove(mv());
  assert.equal(byId(after, 'key').bubbleId, 'chain');
  assert.equal(after.elements.length, before.elements.length);
  assert.ok(after.links.some((l) => l.id === 'k2a'));
});

test('move, leaving a copy: a twin buds off and lands in the destination', () => {
  const { after, hints } = sendMove(mv({ leave: 'copy' }));
  assert.equal(byId(after, 'key').bubbleId, 'dev');
  assert.equal(byId(after, 'key').ghost, undefined);
  const twin = after.elements.find((e) => e.label === 'key' && e.id !== 'key');
  assert.equal(twin.bubbleId, 'chain');
  assert.equal(hints.spawnFrom[twin.id], 'key');
});

test('move, leaving a ghost: as copy, and the original is ghosted', () => {
  const { after } = sendMove(mv({ leave: 'ghost' }));
  assert.equal(byId(after, 'key').ghost, true);
  assert.equal(after.elements.filter((e) => e.label === 'key').length, 2);
});

test('a trail joins what stays to what moved, only when something stays', () => {
  const copy = sendMove(mv({ leave: 'copy', trail: true }));
  const trails = copy.after.links.filter((l) => l.id !== 'k2a');
  assert.equal(trails.length, 1);
  assert.equal(trails[0].from, 'key');
  assert.equal(trails[0].dash, 'dashed');
  assert.equal(trails[0].opacity, 0.35);
  assert.equal(sendMove(mv({ trail: true })).after.links.length, 1);
});

test('move into the source\'s bubble', () => {
  const { after } = sendMove(mv({ which: { kind: 'target' }, into: 'source' }));
  assert.equal(byId(after, 'accounts').bubbleId, 'dev');
});

test('an element already in the destination is skipped, and a step with nothing to move says so', () => {
  assert.throws(() => sendMove(mv({ which: { kind: 'query', q: 'wallet', tags: [], icons: [] }, into: 'source' })), (e) => e instanceof UserError && /already in that bubble/.test(e.message));
});

test('move query text takes $fields', () => {
  const { after } = sendMove(mv({ which: { kind: 'query', q: '$k', tags: [], icons: [] } }), { k: 'wallet' });
  assert.equal(byId(after, 'wallet').bubbleId, 'chain');
});

test('describeAction names what moves, where, and what stays', () => {
  assert.equal(describe(mv({ leave: 'ghost', trail: true })), 'Move source → target\'s bubble, leave ghost + trail');
  assert.equal(describe(mv({ trail: true })), 'Move source → target\'s bubble');
  assert.equal(describe({ kind: 'move', into: 'source', leave: 'copy', trail: false }), 'Move target → source\'s bubble, leave copy');
});

test('resending a ghost move: the twin never arrives ghosted', () => {
  const { after } = sendMove(mv({ leave: 'ghost' }));
  const r = messageCommand(after, createRuntime(after, { x: 0, y: 0, zoom: 1 }), { kind: 'link', id: 'k2a' }, 'm', 's2', {});
  const again = applyCommand(after, r.cmd);
  const twins = again.elements.filter((e) => e.label === 'key' && e.id !== 'key');
  assert.equal(twins.length, 2);
  assert.ok(twins.every((e) => !e.ghost), JSON.stringify(twins));
});

test('a step with nothing to do stops the steps after it; earlier steps stay done', () => {
  // step 1 moves key; step 2 matches nothing; step 3 would move wallet
  const q = (t) => ({ kind: 'query', q: t, tags: [], icons: [] });
  const msg = { id: 'm', label: 'publish', actions: [mv(), mv({ which: q('zzz-none') }), mv({ which: q('wallet') })] };
  const s = applyCommand(base, { type: 'addLink', link: { id: 'k2a', from: 'key', to: 'accounts', label: '', head: 'end', dash: 'solid', elasticity: 0, tags: [], messages: [msg] } });
  const r = messageCommand(s, createRuntime(s, { x: 0, y: 0, zoom: 1 }), { kind: 'link', id: 'k2a' }, 'm', 's');
  const after = applyCommand(s, r.cmd);
  assert.equal(byId(after, 'key').bubbleId, 'chain');
  assert.equal(byId(after, 'wallet').bubbleId, 'dev');
  assert.equal(r.notes.length, 1);
  assert.match(r.notes[0], /nothing matched/);
});

// ---- how many ----
test('a counted query picks the oldest matches first', () => {
  let s = applyCommand(scene, { type: 'addElement', bubbleId: 'bb-app', element: newElement({ id: 'n1', label: 'coin' }) });
  s = applyCommand(s, { type: 'addElement', bubbleId: 'bb-app', element: newElement({ id: 'n2', label: 'coin' }) });
  s = applyCommand(s, { type: 'moveElement', id: 'n1', toBubbleId: 'bb-app', cell: 1 }); // re-homing appends n1 to the end of scene.elements; age must win
  assert.deepEqual(s.elements.filter((e) => e.label === 'coin').map((e) => e.id), ['n2', 'n1']);
  assert.deepEqual(resolveSelector(s, { ...query('coin'), count: 1 }, link), ['n1']);
  assert.deepEqual(resolveSelector(s, { ...query('coin'), count: 5 }, link), ['n1', 'n2']);
  assert.deepEqual(resolveSelector(s, query('coin'), link), ['n1', 'n2']);
});
test('describeSelector names the count', () => {
  assert.equal(describeSelector({ ...query('db'), count: 1 }), 'first “db”');
  assert.equal(describeSelector({ ...query('', ['x']), count: 3 }), 'first 3 #x');
});
test('a query count must be at least 1', () => {
  assert.throws(() => parseOrThrow(SelectorSchema, { ...query('db'), count: 0 }, 'Selector'));
  parseOrThrow(SelectorSchema, { ...query('db'), count: 2 }, 'Selector');
});

// ---- element actions ----
const cam = { x: 0, y: 0, zoom: 1 };
const withActions = (s, id, messages) => applyCommand(s, { type: 'updateElement', id, patch: { messages } });

test('an element action runs on its own element: add buds into its bubble', () => {
  const s = withActions(base, 'wallet', [{ id: 'earn', label: 'earn', actions: [{ kind: 'add', label: '$100', icon: null, tags: ['usd'], hue: null }] }]);
  const r = messageCommand(s, createRuntime(s, cam), { kind: 'element', id: 'wallet' }, 'earn', 's');
  const after = applyCommand(s, r.cmd);
  assert.equal(after.elements.find((e) => e.label === '$100').bubbleId, 'dev');
  assert.deepEqual(Object.values(r.hints.spawnFrom), ['wallet']);
});
test('send reaches element actions as well as connection messages with that label', () => {
  // key has a connection message "go" on k2a and also its own action "go"; wallet's action sends "go" from key
  let s = applyCommand(base, { type: 'addLink', link: newLink({ id: 'k2a', from: 'key', to: 'accounts', messages: [{ id: 'm', label: 'go', actions: [mv()] }] }) });
  s = withActions(s, 'key', [{ id: 'own', label: 'go', actions: [mv()] }]);
  s = withActions(s, 'wallet', [{ id: 't', label: 'trigger', actions: [{ kind: 'send', from: { kind: 'query', q: 'key', tags: [], icons: [] }, message: 'go' }] }]);
  const r = messageCommand(s, createRuntime(s, cam), { kind: 'element', id: 'wallet' }, 't', 's');
  assert.deepEqual(r.sends.map((x) => x.at).sort((a, b) => a.kind.localeCompare(b.kind)), [{ kind: 'element', id: 'key' }, { kind: 'link', id: 'k2a' }]);
});
test('an element action on a removed element says so', () => {
  assert.throws(() => messageCommand(base, createRuntime(base, cam), { kind: 'element', id: 'nope' }, 'x', 's'), (e) => e instanceof UserError && /element was removed/.test(e.message));
});
test('Find senders lists an element\'s own actions too', () => {
  const s = withActions(base, 'key', [{ id: 'own', label: 'mint', actions: [mv()] }]);
  assert.deepEqual(sendableMessages(s, ['key']).map((m) => m.label), ['mint']);
});

// ---- chain limits: the walk the page does (fire → deliver → admitSends → fire), without travel time ----
function walk(scene, at, messageId) {
  const trigger = { left: LIMITS.chainSends, stopped: false };
  const queue = [{ at, messageId, depth: 0 }];
  let s = scene, deliveries = 0;
  const notes = [];
  while (queue.length) {
    const { at: a, messageId: m, depth } = queue.shift();
    const r = messageCommand(s, createRuntime(s, cam), a, m, `w${deliveries}`);
    deliveries++;
    s = applyCommand(s, r.cmd);
    const { ok, note } = admitSends(trigger, depth, r.sends.length);
    if (note) notes.push(note);
    if (ok) queue.push(...r.sends.map((x) => ({ ...x, depth: depth + 1 })));
  }
  return { deliveries, notes };
}
test('an action that sends itself stops after the hop limit, with one note', () => {
  const s = withActions(base, 'key', [{ id: 'loop', label: 'loop', actions: [{ kind: 'send', from: { kind: 'source' }, message: 'loop' }] }]);
  const { deliveries, notes } = walk(s, { kind: 'element', id: 'key' }, 'loop');
  assert.equal(deliveries, LIMITS.chain);
  assert.equal(notes.length, 1);
  assert.match(notes[0], /Stopped a chain/);
});
test('a fan-out loop is bounded in total work, with one note', () => {
  const step = { kind: 'send', from: { kind: 'source' }, message: 'loop' };
  const s = withActions(base, 'key', [{ id: 'loop', label: 'loop', actions: [step, step, step] }]);
  const { deliveries, notes } = walk(s, { kind: 'element', id: 'key' }, 'loop');
  assert.ok(deliveries <= LIMITS.chainSends + 1, String(deliveries));
  assert.equal(notes.length, 1);
});

// ---- newest first; ghosts never match a query ----
test('newest first picks the most recently created match', () => {
  let s = applyCommand(scene, { type: 'addElement', bubbleId: 'bb-app', element: newElement({ id: 'n1', label: 'coin' }) });
  s = applyCommand(s, { type: 'addElement', bubbleId: 'bb-app', element: newElement({ id: 'n2', label: 'coin' }) });
  assert.deepEqual(resolveSelector(s, { ...query('coin'), count: 1, order: 'newest' }, link), ['n2']);
  assert.deepEqual(resolveSelector(s, { ...query('coin'), count: 1 }, link), ['n1']);
  assert.equal(describeSelector({ ...query('coin'), count: 1, order: 'newest' }), 'newest “coin”');
  assert.equal(describeSelector({ ...query('coin'), count: 3, order: 'newest' }), 'newest 3 “coin”');
  assert.throws(() => parseOrThrow(SelectorSchema, { ...query('coin'), order: 'oldest' }, 'Selector'));
});
test('queries skip ghosts; source and target still name a ghost', () => {
  const s = applyCommand(scene, { type: 'updateElement', id: 'el-identity', patch: { ghost: true } });
  assert.deepEqual(resolveSelector(s, query('identity'), link), []);
  assert.deepEqual(resolveSelector(s, { kind: 'target' }, link), ['el-identity']);
});

// ---- restyle ----
const restyle = (over) => ({ kind: 'restyle', which: { kind: 'source' }, ghost: true, ...over });
const runOwn = (s, el, actions) => { const t = withActions(s, el, [{ id: 'a', label: 'act', actions }]); return { s: t, r: messageCommand(t, createRuntime(t, cam), { kind: 'element', id: el }, 'a', 's') }; };
test('restyle ghosts what it picks', () => {
  const { s, r } = runOwn(base, 'key', [restyle()]);
  assert.equal(byId(applyCommand(s, r.cmd), 'key').ghost, true);
});
test('restyling something already in that style stops the message', () => {
  const ghosted = applyCommand(base, { type: 'updateElement', id: 'key', patch: { ghost: true } });
  assert.throws(() => runOwn(ghosted, 'key', [restyle(), mv()]), (e) => e instanceof UserError && /already/.test(e.message));
});
test('restyle needs ghost or strike, and describes itself', () => {
  assert.throws(() => parseOrThrow(ActionSchema, { kind: 'restyle' }, 'Step'));
  parseOrThrow(ActionSchema, restyle(), 'Step');
  assert.equal(describe(restyle({ strike: true })), 'Ghost + strike source');
  assert.equal(describe({ kind: 'restyle', ghost: false }), 'Unghost target');
});
