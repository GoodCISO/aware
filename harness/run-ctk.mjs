// harness/run-ctk.mjs — run the Agent Hooks 0.8 (draft-path) CTK against AWARE's
// ACS host and emit a per-part report. Usage:
//   node harness/run-ctk.mjs [--vectors DIR] [--json] [--only AH-CTK-001,AH-CTK-002]
//
// Exit codes: 0 = every applicable vector passed; 1 = at least one applicable
// vector failed; 2 = harness/runner error (could not measure).
//
// The report names NO claim: the SDK runner refuses a report naming
// agent-hooks/draft (STEP0-FEASIBILITY.md). This output is evidence, not a
// §13.3 claim.

import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { AcsHarness, loadCtk, sdkRoot } from './acs-harness.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}
const wantJson = process.argv.includes('--json');
const onlyArg = arg('--only', '');
const only = onlyArg ? new Set(onlyArg.split(',').map((s) => s.trim()).filter(Boolean)) : null;
// The vectors live in the UPSTREAM agent-hooks repository, next to the SDK
// build. Derive that path from the SDK root instead of hardcoding a
// machine-local temp directory: the old default
// ('/private/tmp/agent-hooks-ctk/...') made `npm run verify:hooks` fail with
// ENOENT on any machine whose /tmp had been cleaned, which broke
// scripts/verify-acs-conformance.sh check 7 (measured 2026-12-20: the gate
// reported FAIL while a manual run with --vectors passed 52/0/65).
// The SDK root is <repo>/sdk/typescript, so the vectors are two levels up
// under conformance/. AGENT_HOOKS_SDK overrides the SDK root; --vectors
// overrides the vectors directory outright.
function defaultVectorsDir() {
  const sdk = sdkRoot();                       // e.g. <repo>/sdk/typescript
  const repo = resolve(sdk, '..', '..');       // e.g. <repo>
  const candidates = [
    join(repo, 'conformance', 'draft', 'vectors'),
    join(repo, 'conformance', '0.8', 'vectors'),
  ];
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  return candidates[0];
}
const vectorsDir = arg('--vectors', defaultVectorsDir());

const DECLARED = new Set(['model_calls', 'tool_calls']);

// Named exclusions with reasons (measured, not guessed):
//  - AH-CTK-099 (§9 redaction + echo_recomputed): the draft runner's scripted
//    resolver RECOMPUTES the context identity with the draft (0.1-shaped
//    AgentContext) projection — including sequence/agent/session/target — and
//    echoes that. A conformant 0.8 host computes §10.2 identity over the
//    Request projection (spec/timestamp/interception_point/conditional only;
//    §4.1 core has no sequence/agent/session/target in 0.8). The two
//    identities differ by construction (verified empirically: ours 6fe5… vs
//    native 5856… over the identical draft ctx), so no correct 0.8 host can
//    pass this vector through the draft runner. Our redaction semantics are
//    otherwise correct (identity over the redacted context, records
//    unaffected) and are covered by host-hooks-host tests.
const NAMED_EXCLUSIONS = {
  'AH-CTK-099': 'draft identity (0.1 AgentContext projection incl. sequence/agent/session/target) differs from 0.8 §10.2 Request projection; echo_recomputed cannot match a conformant 0.8 host',
};

// A vector applies to our declared surface iff every capability it requires is
// declared AND its composition (when present) is sequential/first_deny with
// on_approval stop (the only profile our host implements; §7.4).
function applicability(v) {
  if (NAMED_EXCLUSIONS[v.id]) return { applies: false, reason: NAMED_EXCLUSIONS[v.id] };
  const caps = v.capabilities || [];
  const missing = caps.filter((c) => !DECLARED.has(c));
  if (missing.length) return { applies: false, reason: `capability ${missing.join(',')} not declared` };
  const comp = v.composition;
  if (comp && (comp.profile !== 'sequential/first_deny' || (comp.on_approval && comp.on_approval !== 'stop'))) {
    return { applies: false, reason: `composition ${comp.profile}/${comp.on_approval || 'stop'} outside declared surface` };
  }
  return { applies: true };
}

async function main() {
  const ctk = await loadCtk();
  const vectors = ctk.loadVectors(vectorsDir);
  const selected = only ? vectors.filter((v) => only.has(v.id)) : vectors;

  const results = [];
  for (const v of selected) {
    const app = applicability(v);
    if (!app.applies && !only) {
      results.push({ id: v.id, title: v.title, part: v.part ?? '', status: 'skip', detail: app.reason, failures: [] });
      continue;
    }
    let r;
    try {
      r = await ctk.runVector(new AcsHarness(), v);
    } catch (e) {
      r = { id: v.id, title: v.title, part: v.part ?? '', status: 'fail', detail: `harness threw: ${e.stack || e}`, failures: [String(e)] };
    }
    results.push(r);
  }

  // Group by part (§13.1), in name order; vectors keep run order.
  const parts = new Map();
  for (const r of results) {
    const key = r.part ?? '';
    if (!parts.has(key)) parts.set(key, { part: key, passed: 0, failed: 0, skipped: 0, vectors: [] });
    const p = parts.get(key);
    if (r.status === 'pass') p.passed++;
    else if (r.status === 'skip') p.skipped++;
    else p.failed++;
    p.vectors.push(r);
  }
  const ordered = [...parts.values()].sort((a, b) => (a.part < b.part ? -1 : a.part > b.part ? 1 : 0));
  const total = (k) => ordered.reduce((n, p) => n + p[k], 0);
  const report = {
    spec: 'agent-hooks/draft (0.8 vectors via the draft path; no §13.3 claim)',
    sdk: sdkRoot(),
    harness: 'aware-acs',
    declared_surface: ['model_calls', 'tool_calls'],
    parts: ordered,
    passed: total('passed'),
    failed: total('failed'),
    skipped: total('skipped'),
  };

  if (wantJson) {
    const out = arg('--out', '');
    const text = JSON.stringify(report, null, 2);
    if (out) { mkdirSync(dirname(resolve(out)), { recursive: true }); writeFileSync(out, text + '\n'); }
    console.log(text);
  } else {
    console.log(`Agent Hooks 0.8 CTK (draft path) — AWARE ACS host`);
    console.log(`SDK: ${sdkRoot()}`);
    console.log('');
    for (const p of ordered) {
      console.log(`${p.part || '(no part)'}: ${p.passed} passed, ${p.failed} failed, ${p.skipped} skipped`);
      for (const v of p.vectors) {
        const mark = v.status === 'pass' ? 'ok  ' : v.status === 'skip' ? 'skip' : 'FAIL';
        console.log(`  [${mark}] ${v.id} ${v.title}`);
        if (v.status === 'fail' && v.failures && v.failures.length) {
          for (const f of v.failures.slice(0, 6)) console.log(`         - ${f}`);
        }
        if (v.status === 'skip' && v.detail) console.log(`         (${v.detail})`);
      }
    }
    console.log('');
    console.log(`TOTAL: ${report.passed} passed, ${report.failed} failed, ${report.skipped} skipped`);
    console.log('No §13.3 claim is made: the SDK runner refuses a report naming agent-hooks/draft.');
  }
  return report.failed > 0 ? 1 : 0;
}

main().then((code) => process.exit(code)).catch((e) => {
  console.error(`run-ctk: ERROR: ${e.stack || e}`);
  process.exit(2);
});
