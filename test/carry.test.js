import { test } from 'node:test';
import assert from 'node:assert/strict';
import { carryForward } from '../lib/core.js';

const scene = (over = {}) => ({
  stage: { grid: true, color: null, opacity: 1 },
  bubbles: [{ id: 'b1', title: 'B', hue: 'blue', x: 0, y: 0, orbit: null, tags: [] }],
  elements: [
    { id: 'e1', bubbleId: 'b1', label: 'One', icon: null, imageId: null, tags: [], hue: null },
    { id: 'e2', bubbleId: 'b1', label: 'Two', icon: null, imageId: null, tags: [], hue: null },
  ],
  links: [{ id: 'l1', from: 'e1', to: 'e2', label: 'goes', head: 'end', dash: 'solid', elasticity: 0, tags: [], messages: [] }],
  ...over,
});
const view = (id, sc) => ({ id, name: id, scene: sc, camera: { x: 0, y: 0, zoom: 1 } });
const deck3 = () => [view('v1', scene()), view('v2', scene()), view('v3', scene()), view('v4', scene())];
const withLink = (sc, patch) => ({ ...sc, links: sc.links.map((l) => ({ ...l, ...patch })) });
const withEl = (sc, id, patch) => ({ ...sc, elements: sc.elements.map((e) => (e.id === id ? { ...e, ...patch } : e)) });

test('a changed link setting reaches the same link on every later slide, not earlier ones', () => {
  const views = deck3();
  const before = views[1].scene, after = withLink(before, { elasticity: 0.5 });
  const r = carryForward(views, 1, before, after);
  assert.equal(r.changed, 2);
  assert.equal(r.views[0], views[0]);
  assert.equal(r.views[2].scene.links[0].elasticity, 0.5);
  assert.equal(r.views[3].scene.links[0].elasticity, 0.5);
});
test('only fields changed here are copied: a later slide keeps its own label', () => {
  const views = deck3();
  views[2] = view('v3', withLink(scene(), { label: 'own label' }));
  const before = views[1].scene, after = withLink(before, { elasticity: 0.3 });
  const r = carryForward(views, 1, before, after);
  assert.equal(r.views[2].scene.links[0].label, 'own label');
  assert.equal(r.views[2].scene.links[0].elasticity, 0.3);
});
test('a later slide without the item is left alone', () => {
  const views = deck3();
  views[3] = view('v4', scene({ links: [] }));
  const r = carryForward(views, 1, views[1].scene, withLink(views[1].scene, { dash: 'dashed' }));
  assert.equal(r.changed, 1);
  assert.equal(r.views[3], views[3]);
});
test('positions, membership, ends and story state never carry', () => {
  const views = deck3();
  const before = views[1].scene;
  let after = withEl(before, 'e1', { bubbleId: 'b2', ghost: true, strike: true, seq: 9 });
  after = { ...after, bubbles: after.bubbles.map((b) => ({ ...b, x: 500, y: 500 })), links: after.links.map((l) => ({ ...l, from: 'e2', to: 'e1' })) };
  const r = carryForward(views, 1, before, after);
  assert.equal(r.changed, 0);
  assert.deepEqual(r.views.slice(2), views.slice(2));
});
test('an item deleted here keeps its copies on later slides', () => {
  const views = deck3();
  const r = carryForward(views, 1, views[1].scene, { ...views[1].scene, links: [] });
  assert.equal(r.changed, 0);
  assert.equal(r.views[2].scene.links.length, 1);
});
test('saving the last slide carries nothing', () => {
  const views = deck3();
  const r = carryForward(views, 3, views[3].scene, withLink(views[3].scene, { elasticity: 1 }));
  assert.equal(r.changed, 0);
  assert.deepEqual(r.views, views);
});
test('a field absent before and set after carries; absent in both is no change', () => {
  const views = deck3().map((v) => ({ ...v, scene: { ...v.scene, links: v.scene.links.map(({ elasticity, ...l }) => l) } }));
  const before = views[1].scene;
  assert.equal(carryForward(views, 1, before, before).changed, 0);
  const r = carryForward(views, 1, before, withLink(before, { elasticity: 0.4 }));
  assert.equal(r.changed, 2);
  assert.equal(r.views[3].scene.links[0].elasticity, 0.4);
});
test('element and bubble settings carry too', () => {
  const views = deck3();
  const before = views[1].scene;
  const after = { ...withEl(before, 'e2', { icon: 'key' }), bubbles: before.bubbles.map((b) => ({ ...b, hue: 'green' })) };
  const r = carryForward(views, 1, before, after);
  assert.equal(r.views[2].scene.elements.find((e) => e.id === 'e2').icon, 'key');
  assert.equal(r.views[3].scene.bubbles[0].hue, 'green');
  assert.equal(r.views[3].scene.elements.find((e) => e.id === 'e1').icon, null);
});
test('a field set to its default where it was absent is no change, so later slides keep their own value', () => {
  const views = deck3();
  views[2] = view('v3', withEl(scene(), 'e1', { description: '<b>my notes</b>', textHue: 'rose', fill: true }));
  const before = views[1].scene;
  const after = withEl(before, 'e1', { description: '', textHue: null, showDescription: false, fill: false });
  const r = carryForward(views, 1, before, withLink(after, { opacity: 1 }));
  assert.equal(r.changed, 0);
  assert.equal(r.views[2].scene.elements.find((e) => e.id === 'e1').description, '<b>my notes</b>');
});
