import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EMPTY_DECK, ICONS, UserError, applyCommand, whichOf, describeSelector, resolveSelector, pickElements, fillAction, parseTags, parseFields, actionTexts } from '../lib/core.js';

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
