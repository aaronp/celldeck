import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EMPTY_DECK, UserError, fitPresses, parseDeck, playPress } from '../lib/core.js';

const msg = { id: 'm-hi', label: 'hello', fields: ['who'], actions: [{ kind: 'add', label: '$who', icon: null, tags: [], hue: null }] };
const mk = (presses) => {
  const d = JSON.parse(JSON.stringify(EMPTY_DECK));
  d.scene.elements[0].messages = [msg];
  d.views = [{ id: 'v1', name: 'One', scene: d.scene, camera: d.camera, ...(presses && { presses }) }];
  return d;
};
const at = { kind: 'element', id: 'el-ui' };
const good = { at, messageId: 'm-hi', values: { who: 'Ann' } };
const rejects = (presses, re) => assert.throws(() => parseDeck(mk(presses)), (e) => e instanceof UserError && re.test(e.message));

test('a view with a valid press parses', () => {
  assert.deepEqual(parseDeck(mk([good])).views[0].presses, [good]);
});
test('a press on something not in the scene is rejected', () => rejects([{ ...good, at: { kind: 'element', id: 'el-x' } }], /is no longer on this slide/));
test('a press whose message is gone is rejected', () => rejects([{ ...good, messageId: 'nope' }], /the message is gone/));
test('a values key that is not a field is rejected', () => rejects([{ ...good, values: { why: 'x' } }], /is not one of its fields/));
test('21 presses are rejected by the schema', () => rejects(Array(21).fill(good), /malformed/));
test('a deck without presses round-trips unchanged', () => {
  const d = mk();
  assert.deepEqual(parseDeck(JSON.parse(JSON.stringify(d))), d);
});

test('fitPresses keeps the good, drops the bad, in order', () => {
  const bad = { ...good, messageId: 'nope' };
  const { kept, dropped } = fitPresses(mk().scene, [good, bad, good]);
  assert.deepEqual(kept, [good, good]);
  assert.equal(dropped.length, 1);
  assert.equal(dropped[0].press, bad);
  assert.match(dropped[0].note, /^Dropped press “.+” on .+: .+\.$/);
});

test('playPress fills $fields', () => {
  const s = playPress(mk().scene, good, 'a-');
  assert.ok(s.elements.some((e) => e.label === 'Ann'));
});
test('playPress throws a UserError when a step can do nothing', () => {
  const d = mk();
  d.scene.elements[0].messages = [{ id: 'm-hi', label: 'go', actions: [{ kind: 'move', which: { kind: 'query', q: 'zzz-nothing', tags: [], icons: [] }, into: 'target', leave: 'nothing', trail: false }] }];
  assert.throws(() => playPress(d.scene, { at, messageId: 'm-hi' }, 'a-'), UserError);
});
test('fitPresses names a missing owner and message from labelsFrom', () => {
  const old = mk().scene;
  const now = { ...old, elements: old.elements.filter((e) => e.id !== 'el-ui') };
  const label = old.elements.find((e) => e.id === 'el-ui').label;
  const { dropped } = fitPresses(now, [good], old);
  assert.equal(dropped[0].note, `Dropped press “hello” on ${label}: ${label} is no longer on this slide.`);
});
