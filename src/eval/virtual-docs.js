// L019-virtual-docs: Virtual documents: a ref that stops above rules (a package as an
// object), variables in refs over the rule tree, dynamic dispatch (DESIGN.md "Leaves").
// A package reads as the object of its children's documents: a rule child's value when
// it has one, a nested package's extent, and no entry for a function or an undefined
// rule. That extent is the hook below, over the evaluation core's node documents.
//
// A variable segment over such a node iterates its keys, virtual and base together:
// `data.a[x]` over packages a.b and a.c binds x to "b" and to "c", each with that
// child's document, and `data[x][y]` dispatches dynamically through the tree. The
// core's walk answers a variable over a nested package from the base document alone,
// so a ref whose ground prefix stops at a virtual node (no rule set of its own) with
// an unbound variable segment still to come is read here: the node's merged document
// is materialised and the remaining segments walk it as a value. Every other ref is
// the core's.

import { writtenKey } from '../compiler/modules.js';
import { intercept } from '../core/eval.js';
import { defineHook } from '../core/registry.js';
import { isObject, keyOf, objectOf } from '../core/value.js';
import { baseStep, valueStep, walkWithStep } from './eval/lookup.js';
import { extentOf } from './eval/rules.js';

defineHook('extent', (node, ctx) => extentOf(node, ctx));

// The tree node and base value a ground prefix of `path` stops at, or null when the
// prefix is not ground, leaves the tree, or stops at a rule set: those refs are the
// core's. `at` is the first segment that is an unbound variable.
function virtualAt(path, at, env) {
  let node = env.ctx.program.tree;
  let base = env.ctx.data;
  for (let i = 0; i < at; i++) {
    const seg = path[i];
    let key;
    if (seg.kind === 'Scalar') key = seg.value;
    else if (seg.kind === 'Var' && env.isBound(seg.name)) key = env.lookup(seg.name);
    else return null;
    if (node === undefined || node.rules !== null) return null;
    node = node.children.get(writtenKey(key));
    base = base !== undefined ? baseStep(base, key) : undefined;
  }
  if (node === undefined || node.rules !== null || node.children.size === 0) return null;
  return { node, base };
}

// The base document under a virtual extent, merged at every depth: a key both hold
// merges their objects, and the virtual value wins where they are not both objects.
function mergeDeep(base, ext) {
  if (!isObject(base) || !isObject(ext)) return isObject(ext) && ext.size === 0 ? base : ext;
  const byKey = new Map();
  for (const [k, v] of base.entries()) byKey.set(keyOf(k), [k, v]);
  for (const [k, v] of ext.entries()) {
    const id = keyOf(k);
    byKey.set(id, byKey.has(id) ? [k, mergeDeep(byKey.get(id)[1], v)] : [k, v]);
  }
  return objectOf([...byKey.values()]);
}

function* evalVirtualRef(ref, env, next) {
  if (ref.head.kind !== 'Var' || ref.head.name !== 'data' || env.isBound('data')) {
    yield* next();
    return;
  }
  const at = ref.path.findIndex((seg) => seg.kind === 'Var' && !env.isBound(seg.name));
  const found = at < 0 ? null : virtualAt(ref.path, at, env);
  if (found === null) {
    yield* next();
    return;
  }
  const doc = found.base !== undefined ? mergeDeep(found.base, extentOf(found.node, env.ctx)) : extentOf(found.node, env.ctx);
  if (!isObject(doc)) return;
  for (const [key, value] of doc.entries()) {
    yield* walkWithStep(value, ref.path, at + 1, env.bind(ref.path[at].name, key), valueStep);
  }
}

intercept('node', 'Ref', evalVirtualRef);

