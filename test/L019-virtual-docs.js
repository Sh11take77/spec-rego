// L019-virtual-docs: virtual documents (DESIGN.md "Leaves"). Expected outcomes are
// OPA v1.23.0's.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const bound = (modules, query, data) => JSON.parse(rego({ modules, query, data }))
  .map((row) => row.bindings);

test('a package reads as the object of its children\'s documents', () => {
  const modules = ['package a.b\n\np := 1\n', 'package a.c\n\nq := 2\n'];
  assert.deepEqual(bound(modules, 'data.a = v'), [{ v: { b: { p: 1 }, c: { q: 2 } } }]);
});

test('an undefined rule and a function leave no entry in the extent', () => {
  const modules = ['package a\n\np := 1\n\nq := 2 if {\n  false\n}\n\nf(x) := x + 1\n'];
  assert.deepEqual(bound(modules, 'data.a = v'), [{ v: { p: 1 } }]);
});

test('a variable segment over a nested package iterates its keys', () => {
  const modules = ['package a.b\n\np := 1\n', 'package a.c\n\nq := 2\n'];
  assert.deepEqual(bound(modules, 'data.a[x] = v'), [
    { v: { p: 1 }, x: 'b' },
    { v: { q: 2 }, x: 'c' },
  ]);
});

test('dynamic dispatch through the rule tree', () => {
  const modules = ['package a.b.c\n\np := 1\n'];
  assert.deepEqual(bound(modules, 'data[x][y] = v'), [{ v: { c: { p: 1 } }, x: 'a', y: 'b' }]);
});

test('a variable segment iterates virtual and base keys together', () => {
  const modules = ['package a\n\np := 1\n'];
  assert.deepEqual(bound(modules, 'data.a[x] = v', '{"a": {"z": 9}}'), [
    { v: 1, x: 'p' },
    { v: 9, x: 'z' },
  ]);
});
