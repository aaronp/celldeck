import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';

// The page is plain ES modules with no bundler: lib/main.js plus lib/ui/*.js. Imports must point at real files,
// run one way (no cycles, so every module is fully evaluated before anything that imports it runs), and never reach
// back into main.js.
const files = ['lib/main.js', 'lib/core.js', 'lib/store.js', ...readdirSync('lib/ui').filter((f) => f.endsWith('.js')).map((f) => `lib/ui/${f}`)];
const edges = new Map(files.map((f) => [f, [...readFileSync(f, 'utf8').matchAll(/^import [^;]*? from '(\.[^']+)';/gm)].map((m) => normalize(join(dirname(f), m[1])))]));

test('every relative import points at a file that exists', () => {
  for (const [f, deps] of edges) for (const d of deps) assert.ok(existsSync(d), `${f} imports missing ${d}`);
});

test('nothing imports main.js', () => {
  for (const [f, deps] of edges) assert.ok(!deps.includes('lib/main.js'), `${f} imports main.js`);
});

test('the import graph has no cycles', () => {
  const state = new Map();
  const visit = (f, path) => {
    state.set(f, 'open');
    for (const d of edges.get(f) ?? []) {
      assert.notEqual(state.get(d), 'open', `cycle: ${[...path, f, d].join(' → ')}`);
      if (!state.has(d)) visit(d, [...path, f]);
    }
    state.set(f, 'done');
  };
  for (const f of files) if (!state.has(f)) visit(f, []);
});

test('index.html loads one module script, lib/main.js', () => {
  const html = readFileSync('index.html', 'utf8');
  assert.deepEqual([...html.matchAll(/<script type="module"([^>]*)>/g)].map((m) => m[1].trim()), ['src="lib/main.js"']);
});
