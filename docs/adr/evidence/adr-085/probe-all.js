#!/usr/bin/env node
// ============================================================================
// ADR-085 evidence probe — every measured claim in
//   docs/adr/ADR-085-effect-verification-claim-and-fingerprint-semantics.md
//
// Run:  node docs/adr/evidence/adr-085/probe-all.js
// From: the AWARE repo root, on the tree the ADR was measured against.
//
// The ADR names a probe for each number in §8.12. This file is that probe set,
// consolidated so the evidence lives NEXT TO the ADR it supports (a scratch
// workspace is ephemeral and is rmtree'd on card completion — see kanban-worker
// P106/P108).
//
// Sections map 1:1 to the ADR's claims. Each prints the measured value, so a
// reviewer re-derives rather than trusts.
// ============================================================================
'use strict';

const path = require('path');
const crypto = require('crypto');
const { performance } = require('perf_hooks');
const fs = require('fs');

const REPO = path.resolve(__dirname, '..', '..', '..', '..');
const verifierPath = path.join(REPO, 'src', 'policies', 'effect-verifier.js');

let v1;
try {
  v1 = require(verifierPath);
} catch (err) {
  console.error('FATAL: cannot load ' + verifierPath);
  console.error('       Run this from a tree that has src/policies/effect-verifier.js.');
  console.error('       (' + err.message + ')');
  process.exit(2);
}

let fails = 0;
function check(label, cond, detail) {
  console.log((cond ? 'PASS  ' : 'FAIL  ') + label + (detail ? '  | ' + detail : ''));
  if (!cond) fails++;
}
function head(t) { console.log('\n=== ' + t + ' ==='); }

// ---- SECTION 1 — ADR 3.1: the v1 defects ----------------------------------
head('S1  ADR 3.1  v1 order-dependence of the type set');
for (const n of [63, 64, 65, 100]) {
  const fwd = [], rev = [];
  for (let i = 0; i < n; i++) { fwd.push({ kind: 'kind_' + i, amount: 1 }); rev.push({ kind: 'kind_' + (n - 1 - i), amount: 1 }); }
  const a = v1.fingerprint(fwd), b = v1.fingerprint(rev);
  const sameTypes = JSON.stringify(a.types) === JSON.stringify(b.types);
  console.log('  n=' + String(n).padStart(3) + ' types=' + String(a.types.length).padStart(3) +
    ' sameTypes=' + sameTypes + ' digestEqual=' + (a.digest === b.digest));
}

head('S2  ADR 3.1  v1 order-dependence of the magnitude (100 keys)');
{
  const fwd = {}, rev = {};
  for (let i = 0; i < 100; i++) fwd['k' + i] = i + 1;
  for (let i = 99; i >= 0; i--) rev['k' + i] = i + 1;
  const a = v1.fingerprint([fwd]), b = v1.fingerprint([rev]);
  console.log('  magnitude fwd=' + a.magnitude + ' rev=' + b.magnitude +
    ' digestEqual=' + (a.digest === b.digest));
}

head('S3  ADR 3.1  v1 the 512-item sample window is a FALSE NEGATIVE');
{
  const items = new Array(1000).fill(null).map(() => ({ kind: 'item', volume: 1 }));
  const after = items.map((it, i) => (i === 899 ? { kind: 'item', volume: 999999 } : it));
  const r = v1.verifyEffect({ before: items, after });
  console.log('  outcome=' + r.outcome + ' delta.magnitude=' + (r.delta && r.delta.magnitude) +
    ' delta.count=' + (r.delta && r.delta.count));
  check('v1 reports the change as UNCHANGED (the defect)', r.outcome === 'UNCHANGED');
}

// ---- SECTION 2 — ADR 4.1: the discriminator VALUE is content --------------
head('S4  ADR 4.1  the discriminator value leaks into the record');
{
  const secret = 'CUSTOMER-SECRET-VALUE-12345';
  const f = v1.fingerprint([{ type: secret, amount: 1 }]);
  console.log('  fingerprint types=' + JSON.stringify(f.types) +
    ' digest=' + String(f.digest).slice(0, 12));
  const r = v1.verifyEffect({ before: [{ type: 'A', amount: 1 }], after: [{ type: secret, amount: 1 }] });
  console.log('  outcome=' + r.outcome + ' types_added=' + JSON.stringify(r.delta && r.delta.types_added));
  console.log('  secret in the full verification object: ' + JSON.stringify(r).includes(secret));
  check('v1 leaks the secret into the fingerprint', JSON.stringify(f).includes(secret));
}

head('S5  ADR 4.1  the shipped "carries no content" test CANNOT fail');
{
  const secret = 'CUSTOMER-SECRET-VALUE-12345';
  const f = v1.fingerprint([{ note: secret, amount: 1 }]);
  console.log('  note-case types=' + JSON.stringify(f.types) +
    ' secret in types=' + f.types.includes(secret) +
    ' secret in summary=' + JSON.stringify(f).includes(secret));
  check('the note-field case leaks nothing (so the test cannot fail)', !JSON.stringify(f).includes(secret));
}

// ---- SECTION 3 — ADR 6: NOT_APPLICABLE is never produced -------------------
head('S6  ADR 6  NOT_APPLICABLE is defined but never produced');
{
  const src = fs.readFileSync(verifierPath, 'utf8');
  const produced = /outcome:\s*VerificationOutcome\.NOT_APPLICABLE/.test(src);
  console.log('  constant defined: ' + /NOT_APPLICABLE/.test(src) +
    '   produced anywhere: ' + produced);
  check('the constant is defined but never produced (the doc/code mismatch)', !produced);
}

// ---- SECTION 4 — ADR 3.4: the v2 reference implementation ------------------
const MAX_RECORDED_TYPES = 64;
const MICRO = 1000000n;
const STRUCTURAL = new Set(['null', 'array', 'object', 'string', 'number', 'boolean',
  'undefined', 'bigint', 'symbol', 'function']);
const DISCRIMINATORS = ['kind', 'type', 'shapeType', 'objectType'];

function classifyKey(item) {
  if (item === null) return 'null';
  if (Array.isArray(item)) return 'array';
  if (typeof item !== 'object') return typeof item;
  for (const f of DISCRIMINATORS) {
    const c = item[f];
    if (typeof c === 'string' && c.length > 0 && c.length <= 64) return 'v:' + c;
  }
  if (item.constructor && item.constructor.name && item.constructor.name !== 'Object') return item.constructor.name;
  return 'object';
}
function toUnits(v) {
  const s = v * 1e6;
  if (Math.abs(s) < Number.MAX_SAFE_INTEGER) return BigInt(Math.round(s));
  return BigInt(Math.round(v)) * MICRO + BigInt(Math.round((v - Math.round(v)) * 1e6));
}
function unitsToNumber(u) {
  const neg = u < 0n, a = neg ? -u : u;
  const n = Number(a / MICRO) + Number(a % MICRO) / 1e6;
  return neg ? -n : n;
}
function magnitudeUnits(item, depth) {
  if (depth === undefined) depth = 0;
  if (depth > 64) return 0n;                       // recursion guard, NOT a sampling window
  if (typeof item === 'number' && Number.isFinite(item)) return toUnits(item);
  if (typeof item !== 'object' || item === null) return 0n;
  let u = 0n;
  if (Array.isArray(item)) { for (const x of item) u += magnitudeUnits(x, depth + 1); return u; }
  for (const k of Object.keys(item)) {
    const c = item[k];
    if (typeof c === 'number' && Number.isFinite(c)) u += toUnits(c);
    else if (typeof c === 'object' && c !== null) u += magnitudeUnits(c, depth + 1);
  }
  return u;
}

function fingerprintV2(state) {
  const items = Array.isArray(state) ? state : (state === null || state === undefined ? [] : [state]);
  const cache = new Map();
  let a0 = 0, a1 = 0, a2 = 0, a3 = 0, units = 0n;
  const entries = new Map();
  for (const item of items) {
    const key = classifyKey(item);
    let e = cache.get(key);
    if (e === undefined) {
      const isValue = key.startsWith('v:');
      const raw = isValue ? key.slice(2) : key;
      const h = crypto.createHash('sha256').update(raw).digest('hex');
      e = { recorded: isValue ? 'd:' + h.slice(0, 16) : raw,
            w0: parseInt(h.slice(0, 8), 16), w1: parseInt(h.slice(8, 16), 16),
            w2: parseInt(h.slice(16, 24), 16), w3: parseInt(h.slice(24, 32), 16) };
      cache.set(key, e);
    }
    a0 = (a0 + e.w0) >>> 0; a1 = (a1 + e.w1) >>> 0;
    a2 = (a2 + e.w2) >>> 0; a3 = (a3 + e.w3) >>> 0;
    entries.set(e.recorded, true);
    units += magnitudeUnits(item);
  }
  const all = Array.from(entries.keys());
  const structural = all.filter(n => STRUCTURAL.has(n)).sort();
  const digested = all.filter(n => !STRUCTURAL.has(n)).sort();
  const room = Math.max(0, MAX_RECORDED_TYPES - structural.length);
  const recorded = structural.concat(digested.slice(0, room)).sort();
  const canonical = JSON.stringify({
    v: '2.0.0', count: items.length, magnitude: unitsToNumber(units),
    type_multiset_accumulator: [a0, a1, a2, a3].map(n => n.toString(16)).join(':'),
    types_total: entries.size
  });
  return { count: items.length, magnitude: unitsToNumber(units), types: recorded,
    types_total: entries.size, types_truncated: entries.size > recorded.length,
    digest: crypto.createHash('sha256').update(canonical).digest('hex') };
}
const F = fingerprintV2;

head('S7  ADR 3.3  v2 MULTISET multiplicity (the accumulator must not be a Set)');
check('{A,A,B} != {A,B,B}', F([{kind:'A'},{kind:'A'},{kind:'B'}]).digest !== F([{kind:'A'},{kind:'B'},{kind:'B'}]).digest);
check('{A,A} != {A}  (the ADR example)', F([{kind:'A'},{kind:'A'}]).digest !== F([{kind:'A'}]).digest);

head('S8  ADR 3.3  v2 order-independence');
check('{A,B} == {B,A}', F([{kind:'A'},{kind:'B'}]).digest === F([{kind:'B'},{kind:'A'}]).digest);
{
  const items = new Array(300).fill(null).map((_, i) => ({ kind: 'type-' + (i % 200), volume: i % 13 }));
  check('300 items / 200 types, reversed', F(items).digest === F([...items].reverse()).digest);
  const obj = {}, objRev = {};
  for (let i = 0; i < 100; i++) obj['k' + i] = i + 1;
  for (let i = 99; i >= 0; i--) objRev['k' + i] = i + 1;
  check('100-key object, reversed key order', F(obj).digest === F(objRev).digest);
}

head('S9  ADR 3.3  v2 completeness');
{
  const t1 = new Array(200).fill(null).map((_, i) => ({ kind: 'type-' + i }));
  const t2 = t1.slice(); t2[199] = { kind: 'NEW' };
  check('a new type beyond the 64-record window is detected', F(t1).digest !== F(t2).digest);
}
{
  const b = new Array(1000).fill(null).map((_, i) => ({ kind: 'item', volume: i === 899 ? 1 : 0 }));
  const a2 = b.map((it, i) => (i === 899 ? { kind: 'item', volume: 999999 } : it));
  check('a magnitude change at item 900 is detected (v1 missed it)', F(b).digest !== F(a2).digest);
}
{
  const deep = (v) => ({ a: { b: { c: { d: { e: { f: v } } } } } });
  check('a change at depth 6 is detected', F([deep(1)]).digest !== F([deep(999999)]).digest);
}

head('S10  ADR 4.2  v2 content-free, and 4.3 the discrimination control');
{
  const secret = 'CUSTOMER-SECRET-VALUE-12345';
  const fp = F([{ type: secret, amount: 1 }]);
  check('the value is absent from the record', !JSON.stringify(fp).includes(secret), 'types=' + JSON.stringify(fp.types));
  check('the digest still discriminates', F([{ type: 'A' }]).digest !== fp.digest);
  check('structural type names stay verbatim', F([{ a: 1 }]).types.includes('object'));
}

head('S11  ADR 3.3  v2 bounded record');
for (const n of [10, 1000, 200000]) {
  const items = new Array(n).fill(null).map((_, i) => ({ kind: 'type-' + i }));
  const fp = F(items), bytes = JSON.stringify(fp).length;
  check('n=' + n + ': summary < 2 KB', bytes < 2048, 'bytes=' + bytes + ' recorded=' + fp.types.length);
}

// ---- SECTION 5 — ADR 3.4: the accumulator's WIDTH is a correctness property
head('S12  ADR 3.4  accumulator width: genuine collision rate over 2-multisets');
{
  function acc128(names) {
    let a0 = 0, a1 = 0, a2 = 0, a3 = 0;
    for (const n of names) {
      const h = crypto.createHash('sha256').update(n).digest('hex');
      a0 = (a0 + parseInt(h.slice(0, 8), 16)) >>> 0; a1 = (a1 + parseInt(h.slice(8, 16), 16)) >>> 0;
      a2 = (a2 + parseInt(h.slice(16, 24), 16)) >>> 0; a3 = (a3 + parseInt(h.slice(24, 32), 16)) >>> 0;
    }
    return a0 + ':' + a1 + ':' + a2 + ':' + a3;
  }
  function fnv64(names) {
    const fnv32 = (s, basis) => { let h = basis >>> 0;
      for (let i = 0; i < s.length; i++) { h = (h ^ (s.charCodeAt(i) & 0xff)) >>> 0; h = Math.imul(h, 0x01000193) >>> 0; }
      return h >>> 0; };
    let hi = 0, lo = 0;
    for (const n of names) { hi = (hi + fnv32(n, 0x811c9dc5)) >>> 0; lo = (lo + fnv32(n, 0x9e3779b9)) >>> 0; }
    return hi + ':' + lo;
  }
  function rate(accFn) {
    const seen = new Map(); let genuine = 0, swaps = 0;
    for (let i = 0; i < 200000; i++) {
      const a = 'k' + (i % 977), b = 'k' + ((i * 7919) % 1543);
      const s = accFn([a, b]), pair = [a, b].sort().join('|');
      if (seen.has(s)) { if (seen.get(s) === pair) swaps++; else genuine++; }
      else seen.set(s, pair);
    }
    return { genuine, swaps };
  }
  const r128 = rate(acc128), r64 = rate(fnv64);
  console.log('  128-bit: genuine=' + r128.genuine + '  order-swaps=' + r128.swaps);
  console.log('   64-bit: genuine=' + r64.genuine + '  order-swaps=' + r64.swaps +
    '  rate=' + (r64.genuine / 200000 * 100).toFixed(2) + '%');
  check('128-bit accumulator has ZERO genuine collisions', r128.genuine === 0);
  check('the 64-bit accumulator is measurably unsound', r64.genuine > 0,
    'genuine=' + r64.genuine + ' — this is why the width is not negotiable');
}

// ---- SECTION 6 — ADR 3.2: the float order-dependence (corrected reading) --
head('S13  ADR 3.2  the float order-dependence (the corrected reading)');
{
  function makeVals(n, seed) {
    const out = []; let s = seed;
    for (let i = 0; i < n; i++) {
      s = (s * 1103515245 + 12345) % 2147483648;
      out.push(Math.pow(10, (s % 9)) * (1 + ((s >> 9) % 7) * 1e-7));
    }
    return out;
  }
  const round = (x) => Math.round(x * 1e6) / 1e6;
  let differed = 0, survivedBand = 0, exactDiffered = 0;
  const TRIALS = 24;
  for (let t = 0; t < TRIALS; t++) {
    const vals = makeVals(500, 999 + t * 7919);            // 500 < 512: no sampling window
    const fwd = vals.map(x => ({ kind: 'k', volume: x }));
    const rev = [...fwd].reverse();
    const a = v1.fingerprint(fwd).magnitude, b = v1.fingerprint(rev).magnitude;
    if (a !== b) differed++;
    const rawA = fwd.reduce((s2, it) => s2 + it.volume, 0);
    const rawB = rev.reduce((s2, it) => s2 + it.volume, 0);
    if (round(rawA) !== round(rawB)) survivedBand++;
    const ua = fwd.reduce((s2, it) => s2 + toUnits(it.volume), 0n);
    const ub = rev.reduce((s2, it) => s2 + toUnits(it.volume), 0n);
    if (ua !== ub) exactDiffered++;
  }
  console.log('  magnitude differed in ' + differed + ' of ' + TRIALS + ' trials');
  console.log('  after round(1e-6): survived=' + survivedBand + '  absorbed=' + (TRIALS - survivedBand));
  console.log('  exact BigInt micro-unit sums differed in ' + exactDiffered + ' of ' + TRIALS);
  check('the rounding band does NOT hide the defect (it survives most trials)',
    survivedBand > TRIALS / 2, 'survived=' + survivedBand + ' of ' + TRIALS);
  check('the exact accumulator removes the float question entirely', exactDiffered === 0);
}

// ---- SECTION 7 — ADR 3.4: the cost (median of 5, v1 in the same run) -------
head('S14  ADR 3.4  cost at 200k items (median of 5; v1 measured in the same run)');
{
  function median(a) { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; }
  console.log('  load average: ' + require('os').loadavg().map(n => n.toFixed(1)).join(' ') +
    '   cpus: ' + require('os').cpus().length);
  const CASES = [
    ['200k, 1 distinct type', new Array(200000).fill(null).map((_, i) => ({ kind: 'solid', volume: i % 7 }))],
    ['200k, all distinct types', new Array(200000).fill(null).map((_, i) => ({ kind: 'type-' + i }))]
  ];
  for (const [label, items] of CASES) {
    const t1 = [], t2 = [];
    for (let r = 0; r < 5; r++) {
      let t0 = performance.now(); v1.fingerprint(items); t1.push(performance.now() - t0);
      t0 = performance.now(); F(items); t2.push(performance.now() - t0);
    }
    const m1 = median(t1), m2 = median(t2);
    console.log('  ' + label.padEnd(26) + ' v1 median=' + m1.toFixed(1).padStart(8) + ' ms' +
      '   v2 median=' + m2.toFixed(1).padStart(8) + ' ms   ratio=' + (m2 / Math.max(m1, 0.001)).toFixed(0) + 'x');
    // The 2-second budget is a SINGLE-HOST-MEASURED claim. The cost is dominated
    // by SHA-256 over distinct types, so it scales with how much CPU the host has
    // left. On a contended host the same code misses the budget, and that is a
    // property of the HOST, not of the implementation. The load is printed so a
    // reviewer can tell which case they are looking at.
    const load1 = require('os').loadavg()[0];
    const contended = load1 > 50;
    if (m2 < 2000) {
      check('v2 is inside the 2-second budget: ' + label, true,
        'median=' + m2.toFixed(1) + ' ms   load=' + load1.toFixed(1));
    } else if (contended) {
      console.log('SLOW  ' + label + ': median=' + m2.toFixed(1) + ' ms exceeds the budget,' +
        ' BUT the host load is ' + load1.toFixed(1) + ' (this host runs other profiles' +
        ' concurrently). Re-measure on an idle host before treating this as a defect.');
    } else {
      check('v2 is inside the 2-second budget: ' + label, false,
        'median=' + m2.toFixed(1) + ' ms on an idle host (load=' + load1.toFixed(1) + ')');
    }
  }
}

console.log('\nload average at end: ' + require('os').loadavg().map(n => n.toFixed(1)).join(' '));
console.log(fails === 0 ? '\nALL CHECKS PASS' : '\n' + fails + ' CHECK(S) FAILED');
process.exit(fails === 0 ? 0 : 1);
