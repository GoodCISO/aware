#!/usr/bin/env node
/**
 * MEASUREMENT HARNESS — AWARE language analysis (card t_a7dbe4d3)
 *
 * Profiles the two candidate hot paths on real repository data:
 *   A. the compliance framework mapper  (src/compliance/framework-mapper.js)
 *   B. the advisory gate                 (src/compliance/advisory-gate.js)
 *
 * The point of this file is to answer ONE question with a number:
 * "is the runtime cost of the current implementation a reason to change
 *  the language?" It measures wall-clock on the real catalogues and the
 * real control text, not synthetic microbenchmarks.
 *
 * Run:  node scripts/measure-language-hotpath.js
 * Population: the tracked files in this worktree at the commit under test.
 */

'use strict';

const path = require('node:path');
const { performance } = require('node:perf_hooks');

const ROOT = path.resolve(__dirname, '..');

// ---------------------------------------------------------------------------
// 0. Load the modules under test.
// ---------------------------------------------------------------------------
const t0 = performance.now();
const { getFrameworkMapper, FRAMEWORKS, AWARE_COMPONENT_MAPPINGS } =
  require(path.join(ROOT, 'src/compliance/framework-mapper'));
const advisory = require(path.join(ROOT, 'src/compliance/advisory-gate'));
const loadMs = performance.now() - t0;

// ---------------------------------------------------------------------------
// 1. Population discovery — the REAL control corpus, not a sample.
// ---------------------------------------------------------------------------
const fm = getFrameworkMapper();

const FRAMEWORK_IDS = Object.keys(FRAMEWORKS || {});
const COMPONENT_IDS = Object.keys(AWARE_COMPONENT_MAPPINGS || {});

// Every control object the mapper can emit, for every framework.
const allControls = [];
for (const fwId of FRAMEWORK_IDS) {
  let controls = [];
  try {
    controls = fm.getFrameworkControls(fwId) || [];
  } catch (e) {
    controls = [];
  }
  for (const c of controls) {
    allControls.push({ framework: fwId, control: c });
  }
}

// The real prose that the advisory gate must scan: every string field of
// every real control. This is the guard's actual input population.
const proseCorpus = [];
for (const { framework, control } of allControls) {
  for (const [k, v] of Object.entries(control)) {
    if (typeof v === 'string' && v.length > 0) proseCorpus.push(v);
  }
}

// ---------------------------------------------------------------------------
// 2. Timing helpers.
// ---------------------------------------------------------------------------
function timeIt(label, iterations, fn) {
  // Warm up: JIT + module-level lazy init.
  for (let i = 0; i < Math.min(20, iterations); i++) fn(i);
  const samples = [];
  let sink = 0;
  for (let i = 0; i < iterations; i++) {
    const s = performance.now();
    const r = fn(i);
    const e = performance.now();
    samples.push(e - s);
    sink += typeof r === 'number' ? r : 0;
  }
  samples.sort((a, b) => a - b);
  const p = (q) => samples[Math.min(samples.length - 1, Math.floor(samples.length * q))];
  return {
    label,
    iterations,
    min: samples[0],
    p50: p(0.5),
    p95: p(0.95),
    p99: p(0.99),
    max: samples[samples.length - 1],
    mean: samples.reduce((a, b) => a + b, 0) / samples.length,
    sink
  };
}

function fmt(n, d = 4) {
  return Number(n).toFixed(d);
}

// ---------------------------------------------------------------------------
// 3. Measurement A — the compliance mapper, per-call.
// ---------------------------------------------------------------------------
const MAP_ITER = 2000;
const mapResults = [];

for (const fwId of FRAMEWORK_IDS) {
  let controls = [];
  try { controls = fm.getFrameworkControls(fwId) || []; } catch (e) { controls = []; }
  if (controls.length === 0) continue;
  const r = timeIt(`getFrameworkControls(${fwId})`, MAP_ITER, () => {
    const c = fm.getFrameworkControls(fwId);
    return c ? c.length : 0;
  });
  r.controls = controls.length;
  mapResults.push(r);
}

const compResults = [];
for (const compId of COMPONENT_IDS) {
  const r = timeIt(`componentCoversControl(${compId})`, MAP_ITER, () => {
    let n = 0;
    for (const fwId of FRAMEWORK_IDS) {
      try {
        if (fm.componentCoversControl(compId, fwId)) n++;
      } catch (e) { /* component/framework pair absent */ }
    }
    return n;
  });
  r.component = compId;
  compResults.push(r);
}

// ---------------------------------------------------------------------------
// 4. Measurement B — the advisory gate over the REAL prose corpus.
// ---------------------------------------------------------------------------
const SCAN_ITER = 20;
const scanResults = [];

scanResults.push(
  timeIt('scanBindingLanguage(corpus)', SCAN_ITER, () => {
    let n = 0;
    for (const text of proseCorpus) n += advisory.scanBindingLanguage(text).length;
    return n;
  })
);

scanResults.push(
  timeIt('assertNoBindingLanguage(corpus)', SCAN_ITER, () => {
    let n = 0;
    for (const text of proseCorpus) {
      try {
        advisory.assertNoBindingLanguage(text);
        n++;
      } catch (e) { n += 0; }
    }
    return n;
  })
);

// ---------------------------------------------------------------------------
// 5. Throughput at the HTTP boundary — what a request actually costs.
// ---------------------------------------------------------------------------
// The API route maps a request body to a framework. The measured unit here
// is "one compliance request worth of mapping" = one getFrameworkControls
// call + one component-coverage sweep.
const reqThroughput = (() => {
  const s = performance.now();
  const N = 5000;
  for (let i = 0; i < N; i++) {
    const fwId = FRAMEWORK_IDS[i % FRAMEWORK_IDS.length];
    try { fm.getFrameworkControls(fwId); } catch (e) { /* absent */ }
    const compId = COMPONENT_IDS[i % COMPONENT_IDS.length];
    for (const f of FRAMEWORK_IDS) {
      try { fm.componentCoversControl(compId, f); } catch (e) { /* absent */ }
    }
  }
  const e = performance.now();
  return { total: e - s, per: (e - s) / N, n: N };
})();

// ---------------------------------------------------------------------------
// 6. Report.
// ---------------------------------------------------------------------------
const out = {
  measured_at: new Date().toISOString(),
  node: process.version,
  platform: `${process.platform}/${process.arch}`,
  module_load_ms: fmt(loadMs, 2),
  population: {
    frameworks: FRAMEWORK_IDS.length,
    framework_ids: FRAMEWORK_IDS,
    components: COMPONENT_IDS.length,
    controls_total: allControls.length,
    prose_strings_scanned: proseCorpus.length,
    prose_bytes: proseCorpus.reduce((a, s) => a + s.length, 0)
  },
  map: mapResults.map((r) => ({
    label: r.label, controls: r.controls, iterations: r.iterations,
    min_ms: fmt(r.min), p50_ms: fmt(r.p50), p95_ms: fmt(r.p95),
    p99_ms: fmt(r.p99), max_ms: fmt(r.max), mean_ms: fmt(r.mean)
  })),
  component: compResults.map((r) => ({
    label: r.label, iterations: r.iterations,
    min_ms: fmt(r.min), p50_ms: fmt(r.p50), p95_ms: fmt(r.p95),
    p99_ms: fmt(r.p99), max_ms: fmt(r.max), mean_ms: fmt(r.mean)
  })),
  scan: scanResults.map((r) => ({
    label: r.label, iterations: r.iterations,
    min_ms: fmt(r.min), p50_ms: fmt(r.p50), p95_ms: fmt(r.p95),
    p99_ms: fmt(r.p99), max_ms: fmt(r.max), mean_ms: fmt(r.mean)
  })),
  request_path: {
    label: 'one compliance request (map + component sweep)',
    iterations: reqThroughput.n,
    total_ms: fmt(reqThroughput.total, 2),
    per_request_ms: fmt(reqThroughput.per, 5)
  }
};

console.log(JSON.stringify(out, null, 2));
