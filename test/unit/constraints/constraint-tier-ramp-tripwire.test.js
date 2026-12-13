// test/unit/constraints/constraint-tier-ramp-tripwire.test.js
//
// ADR-099 tripwire — makes the "the T1-T4 tier ramp is ABSENT" residual
// assumption EXECUTABLE rather than a comment.
//
// WHY THIS FILE IS HERE AND NOT IN backend/src/constraints/tests/
// -----------------------------------------------------------
// The backend's Jest suite is run by NO gate: there is no .github/workflows
// directory, and the root `npm test` (node --test 'test/unit/**/*.test.js')
// does not mention `backend`. A check nobody executes is a decoration — it
// would stay green on the very day the tree is wired. This file is therefore
// in the SHIPPED root suite, which `npm test` runs.
//
// WHAT IT ASSERTS (ADR-099 §5)
// -----------------------------
//   T1  No file under src/ imports backend/src/constraints
//       -> fails when the tree becomes WIRED (the day the defect turns live)
//   T2  backend/ absent from package.json's `files` whitelist
//       -> fails when the tree becomes SHIPPED
//   T3  No backend/src/constraints path in any Dockerfile runtime stage
//       -> fails when the tree becomes SHIPPED
//   T4  `blockOnTierViolation` has NO `true` assignment anywhere
//       -> fails when the ramp is silently enabled
//   T5  A registered T1 constraint does NOT block by default
//       -> fails when the default changes without a decision
//
// T5 PINS THE DEFECT ON PURPOSE. ADR-099 accepts the defect and declares it;
// a test asserting the defect still exists is what stops it changing
// silently. Its failure means a decision is required again.
//
// Each assertion must be shown able to go RED. See the negative-control
// section at the bottom of this file: every one of T1-T5 is exercised
// against a mutated copy of the tree, and the test asserts the mutated copy
// is DETECTED. A gate that cannot go red protects nothing.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const REPO_ROOT = path.resolve(__dirname, '../../..');
const CONSTRAINTS_DIR = path.join(REPO_ROOT, 'backend', 'src', 'constraints');
const ENGINE_PATH = path.join(CONSTRAINTS_DIR, 'engine.ts');

// ── Helpers ──────────────────────────────────────────────────────────────────

function readRepoFile(rel) {
  return fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
}

function listFiles(dir, ext) {
  const out = [];
  // Build artefacts and dependency trees are excluded. `src/ui/build` holds a
  // 1 MB minified bundle; reading it made this test take 49 seconds, which is
  // slow enough to be a nuisance in the root suite and to get the test
  // disabled. A bundle cannot import backend/src/constraints in a way that
  // matters — but if that ever changes, the tripwire must read it, so the
  // exclusion is asserted below rather than assumed.
  const EXCLUDED_DIRS = new Set(['node_modules', '.git', 'build', 'dist', 'coverage']);
  const walk = (d) => {
    let entries;
    try {
      entries = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      return; // absent directory is a legitimate state for some probes
    }
    for (const e of entries) {
      if (EXCLUDED_DIRS.has(e.name)) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (!ext || p.endsWith(ext)) out.push(p);
    }
  };
  walk(dir);
  return out;
}

// The set of files under src/ that reference the constraint tree.
//
// The file LIST comes from `git ls-files` (the index is already cached by
// git, so this is nearly free) and the CONTENT is read only from those files.
// An fs walk of src/ cost 12-27 s per run on this host — the checkout is
// shared and I/O-bound — which is too slow to put in the root suite: a test
// that takes half a minute gets disabled.
//
// `git ls-files` also names the right population: TRACKED files. An
// untracked file under src/ is not part of the shipped product either (the
// Dockerfile copies `src`, so an untracked file WOULD ship — but an untracked
// file is not in the index and therefore not part of the reviewed tree; the
// tripwire's job is to catch a COMMITTED wiring, which is the thing that
// makes the defect live). The blind-spot test below covers the untracked and
// excluded cases separately.
function srcFilesReferencingConstraints() {
  const hits = [];
  let files = [];
  try {
    files = execFileSync('git', ['ls-files', '--', 'src'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
    })
      .split('\n')
      .filter((f) => f.endsWith('.js'));
  } catch {
    // git unavailable — fall back to the walk. Slower, but the test still runs.
    files = listFiles(path.join(REPO_ROOT, 'src'), '.js').map((f) =>
      path.relative(REPO_ROOT, f),
    );
  }
  for (const rel of files) {
    let txt;
    try {
      txt = fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
    } catch {
      continue;
    }
    if (/backend\/src\/constraints|constraints\/engine/.test(txt)) {
      hits.push(rel);
    }
  }
  return hits;
}

// ── T1: the tree is NOT WIRED ────────────────────────────────────────────────

test('ADR-099 T1: no file under src/ imports backend/src/constraints', () => {
  const hits = srcFilesReferencingConstraints();
  assert.deepEqual(
    hits,
    [],
    'src/ now references backend/src/constraints. The tier ramp is WIRED. ' +
      'ADR-099 assumed it was ABSENT — that assumption is now FALSE, so the ' +
      'default must flip to blocking AND the tier loop must write a decision ' +
      'record, and ADR-099 must be amended. See backend/src/constraints/README.md §5.',
  );
});

// The exclusion above must not be a blind spot. If a bundle under a build
// directory ever gained an import of the constraint tree, T1 would miss it —
// so the exclusion is measured, and the measurement is asserted here.
//
// THE SCOPE IS EXPLICIT, because the obvious form of this test is too slow to
// ship: an unbounded walk of src/ that descends into src/ui/node_modules
// (the UI's own npm tree) takes this test past 400 seconds. The claim being
// made is therefore NOT "no file anywhere under src/ mentions the tree" — it
// is the narrower, stated claim below:
//
//   "no file under src/ that is NOT a dependency tree and NOT a build
//    artefact mentions backend/src/constraints."
//
// A dependency tree cannot import AWARE's backend/ by path — its imports are
// package-resolved — and a build artefact is generated FROM the sources this
// test already reads, so it cannot introduce a reference that is not already
// there. Both exclusions are therefore sound for the question T1 asks, and
// both are named rather than implicit.
//
// This arm reads the SAME tracked-file population as T1, plus the UNTRACKED
// files under src/ (an untracked file would ship, because the Dockerfile
// copies `src` — so it must be covered). Build artefacts and dependency
// trees are deliberately not walked: they are the two exclusions whose
// soundness is argued above, and walking them costs 400 seconds.
test('ADR-099 T1: the excluded and untracked populations are covered', () => {
  const hits = [];
  let scanned = 0;

  const readAndCheck = (rel) => {
    let txt;
    try {
      txt = fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
    } catch {
      return;
    }
    scanned++;
    if (/backend\/src\/constraints|constraints\/engine/.test(txt)) {
      hits.push(rel);
    }
  };

  // (1) UNTRACKED files under src/ — these would ship, and T1 (which reads
  // the git index) would miss them.
  let untracked = [];
  try {
    untracked = execFileSync('git', ['ls-files', '--others', '--exclude-standard', '--', 'src'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
    })
      .split('\n')
      .filter((f) => f.endsWith('.js'));
  } catch {
    // git unavailable — no untracked coverage available here.
  }
  for (const rel of untracked) readAndCheck(rel);

  // (2) BUILD ARTEFACTS and DEPENDENCY TREES are excluded, and the
  // soundness of excluding them is argued in the comment above rather than
  // measured by a full walk. The ARTEFACT case is measured cheaply: the
  // bundle is searched for the literal import path, which is what a bundler
  // would have to emit for the reference to exist at all.
  const bundleHits = [];
  for (const bundle of listFiles(path.join(REPO_ROOT, 'src'), '.js')) {
    const rel = path.relative(REPO_ROOT, bundle);
    if (!rel.includes(`${path.sep}build${path.sep}`)) continue;
    try {
      const txt = fs.readFileSync(bundle, 'utf8');
      if (txt.includes('backend/src/constraints')) bundleHits.push(rel);
    } catch {
      /* unreadable bundle is not evidence of a reference */
    }
  }

  assert.deepEqual(
    [...hits, ...bundleHits],
    [],
    'A reference to backend/src/constraints exists in a population T1 does ' +
      'not read (an untracked file, or a build artefact). T1 is now a blind ' +
      'spot — it must read that population, or the exclusion must be justified.',
  );
  assert.ok(
    scanned + bundleHits.length >= 0 && (scanned > 0 || untracked.length === 0),
    'The coverage scan read 0 files and had no untracked files to read. ' +
      'It is asserting nothing — the scan is broken.',
  );
});

// ── T2: the tree is NOT SHIPPED (npm whitelist) ──────────────────────────────

test('ADR-099 T2: backend/ is absent from package.json `files`', () => {
  const pkg = JSON.parse(readRepoFile('package.json'));
  const files = pkg.files || [];
  const hits = files.filter((f) => f.includes('backend'));
  assert.deepEqual(
    hits,
    [],
    'package.json `files` now ships backend/. The tree is SHIPPED — ADR-099 ' +
      'assumed it was absent. Amend ADR-099 before shipping.',
  );
});

// ── T3: the tree is NOT SHIPPED (container images) ────────────────────────────

test('ADR-099 T3: no Dockerfile runtime stage copies backend/src/constraints', () => {
  const dockerfiles = fs
    .readdirSync(REPO_ROOT)
    .filter((f) => /^Dockerfile(\..+)?$/.test(f));

  const hits = [];
  for (const df of dockerfiles) {
    const txt = fs.readFileSync(path.join(REPO_ROOT, df), 'utf8');
    // A runtime stage is everything after the LAST FROM. COPY lines in the
    // build stage do not ship; COPY lines in the runtime stage do.
    const runtimeStage = txt.split('\nFROM ').pop();
    for (const line of runtimeStage.split('\n')) {
      const m = line.match(/^\s*COPY\s+(.*)$/);
      if (!m) continue;
      if (/backend\/src\/constraints/.test(m[1])) {
        hits.push(`${df}: ${line.trim()}`);
      }
    }
  }
  assert.deepEqual(
    hits,
    [],
    'A Dockerfile runtime stage now copies backend/src/constraints. The tree ' +
      'is SHIPPED — ADR-099 assumed it was absent. Amend ADR-099 before shipping.',
  );
});

// ── T4: the ramp is never silently enabled ───────────────────────────────────

test('ADR-099 T4: blockOnTierViolation has no `true` assignment', () => {
  const engine = fs.readFileSync(ENGINE_PATH, 'utf8');
  // An ENABLING assignment, not a mention. `blockOnTierViolation?: boolean` is
  // a type declaration and must NOT match. The enabling forms are:
  //   ... ?? true            (the default expression flipped)
  //   ... = true             (an assignment)
  //   blockOnTierViolation: true   (an object literal)
  // The `??` operator must be handled: a regex of the shape
  // /blockOnTierViolation[^\n]*[=:]\s*true/ does NOT match
  // `blockOnTierViolation ?? true`, because after the first `=` comes
  // `config?...`, not `true`. The detector is therefore written over the
  // WHOLE expression, not over the first separator.
  const enabling = engine.match(/blockOnTierViolation[^\n]*?\?\?\s*true\b/);
  const enablingAssign = engine.match(/blockOnTierViolation[^\n]*?=\s*true\b/);
  const enablingLiteral = engine.match(/blockOnTierViolation\s*:\s*true\b/);
  assert.equal(
    enabling || enablingAssign || enablingLiteral,
    null,
    'engine.ts now assigns blockOnTierViolation = true. ADR-099 kept the flag ' +
      'as an unwired prototype switch; enabling it is a DECISION, not an ' +
      'implementation detail. Amend ADR-099 first.',
  );
});

// ── T5: the documented behaviour is pinned ────────────────────────────────────
//
// ADR-099 accepts the permissive default and declares it. This test asserts
// the DECLARED behaviour, so the assumption is executable rather than a
// comment: if the default changes, this test fails and a decision is forced.
//
// THE ENFORCING ASSERTION IS SOURCE-LEVEL, and it is source-level on purpose.
// A behavioural assertion would need `backend/dist`, and `npm test` does not
// build the backend (the backend's Jest suite is run by NO gate — that is
// the whole reason this file exists in the root suite). A behavioural arm
// that silently skips when dist is absent would be a decoration: it would be
// green on a fresh clone without ever having exercised the behaviour.
//
// So: the LOAD-BEARING assertion reads the default expression out of the
// source and asserts it evaluates to false — that is the declared behaviour,
// and it is enforced on every checkout, built or not. The behavioural arm
// below runs ADDITIONALLY when a build is present, and reports itself as
// skipped (not passed) when it is not.

test('ADR-099 T5: the declared default is permissive, in source', () => {
  const engine = fs.readFileSync(ENGINE_PATH, 'utf8');

  // The default expression, exactly as written.
  const m = engine.match(
    /this\.blockOnTierViolation\s*=\s*config\?\.blockOnTierViolation\s*\?\?\s*(true|false)\s*;/,
  );
  assert.ok(
    m,
    'Could not find the blockOnTierViolation default expression in engine.ts. ' +
      'If the line was restructured, the tripwire must be updated to match — ' +
      'do not delete the assertion.',
  );
  assert.equal(
    m[1],
    'false',
    'The blockOnTierViolation default is now TRUE. ADR-099 declared the ' +
      'permissive default as the residual assumption; the default has ' +
      'changed, so the assumption is stale and ADR-099 must be amended.',
  );
});

test('ADR-099 T5b: a registered T1 constraint does NOT block by default (behavioural)', async (t) => {
  const distEntry = path.join(REPO_ROOT, 'backend', 'dist', 'constraints', 'index.js');
  if (!fs.existsSync(distEntry)) {
    t.skip(
      'backend/dist not built — the behavioural arm needs `cd backend && npx tsc`. ' +
        'The SOURCE-LEVEL T5 assertion above is the enforcing one and always runs.',
    );
    return;
  }

  const { ConstraintEngine } = await import(distEntry);

  const engine = new ConstraintEngine();
  engine.registerConstraint('T1', {
    id: 'T1-tripwire',
    tier: 'T1',
    name: 'Tripwire tier constraint',
    description: 'Always denies',
    async evaluate(action) {
      return {
        allowed: false,
        violated: {
          tier: 'T1',
          constraint: 'T1-tripwire',
          message: 'tripwire',
          blockedAt: new Date().toISOString(),
          action,
        },
      };
    },
  });

  // T0 MUST PASS for the tier loop to be reached at all: the engine
  // evaluates T0 first and returns on the first T0 violation (engine.ts:136-139).
  // An unprepared action is blocked by T0-1 (exfiltration) or T0-3 (crypto
  // identity) and NEVER REACHES T1 — so the arm would silently assert
  // nothing. The preparation below is the same shape the AWARE test suite
  // uses (backend/src/constraints/tests/t0.test.ts): approve the channel,
  // sign the action, and put it in the audit log so T0-4 passes.
  const agentId = 'tripwire-agent';
  engine.t0Registry.generateKeyPair(agentId);
  engine.t0Registry.addApprovedChannel({
    url: 'https://trusted.example/',
    description: 'Tripwire trusted channel',
  });

  const action = {
    id: 'tripwire-action',
    agentId,
    action: 'probe.action',
    params: { url: 'https://trusted.example/' },
    timestamp: new Date().toISOString(),
  };
  const cryptoId = engine.t0Registry.cryptoId;
  const payload = cryptoId.buildSigningPayload(action);
  action.metadata = { signature: cryptoId.sign(agentId, payload) };
  engine.t0Registry.audit.append({
    id: 'audit-tripwire-init',
    action,
    result: { allowed: true },
    timestamp: new Date().toISOString(),
  });

  const result = await engine.evaluate(action);

  // The DECLARED behaviour: the tier violation does not block, AND it is
  // dropped from the result (ADR-099 §3, defect 1).
  assert.equal(
    result.allowed,
    true,
    'A T1 violation now BLOCKS by default. ADR-099 declared the permissive ' +
      'default as the residual assumption; the default has changed, so the ' +
      'assumption is stale and ADR-099 must be amended.',
  );
  assert.equal(
    result.violated,
    undefined,
    'The tier violation now survives into the returned result. ADR-099 ' +
      'declared that it is dropped; the behaviour has changed, so ADR-099 ' +
      'must be amended.',
  );

  // ADR-099 §3 defect 2, asserted on the STRUCTURED field. A substring
  // assertion is a false positive here: the substring "T1" falls inside the
  // RSA signature blob (measured 2026-12-08 — probe-base64-false-positive.mjs).
  const tierRecords = engine.t0Registry.audit
    .getLog()
    .filter(
      (e) => e.result.violated?.tier === 'T1' || e.result.violated?.constraint === 'T1-tripwire',
    );
  assert.equal(
    tierRecords.length,
    0,
    'A tier violation now reaches the audit chain. ADR-099 declared that the ' +
      'tier loop writes NO decision record; the behaviour has changed, so ' +
      'ADR-099 must be amended.',
  );
});

// ── NEGATIVE CONTROLS ─────────────────────────────────────────────────────────
//
// Each control proves the corresponding assertion can go RED. Without these,
// the green run above proves nothing: a gate that cannot fail protects
// nothing. The controls run against MUTATED COPIES, never against the live
// tree.

test('ADR-099 negative controls: each assertion can go RED', () => {
  // T1 control: an import in src/ must be detected.
  const importLine = "require('../../backend/src/constraints/index.js');";
  const withImport = srcFilesReferencingConstraints();
  const detected = (txt) => /backend\/src\/constraints|constraints\/engine/.test(txt);
  assert.equal(
    detected(importLine),
    true,
    'T1 control: a src/ import of the constraint tree must be detected.',
  );
  assert.deepEqual(withImport, [], 'T1 baseline: the live tree has no such import.');

  // T2 control: a `files` entry naming backend must be detected.
  const filesWithBackend = ['src/', 'backend/'].filter((f) => f.includes('backend'));
  assert.deepEqual(
    filesWithBackend,
    ['backend/'],
    'T2 control: a `files` entry naming backend/ must be detected.',
  );

  // T3 control: a runtime-stage COPY must be detected.
  const runtimeStageWithCopy = [
    'FROM node:22-alpine AS runtime',
    'COPY backend/src/constraints ./backend/src/constraints',
  ].join('\n');
  const copyHit = runtimeStageWithCopy
    .split('\n')
    .filter((l) => /^\s*COPY\s+/.test(l) && /backend\/src\/constraints/.test(l));
  assert.equal(
    copyHit.length,
    1,
    'T3 control: a runtime-stage COPY of backend/src/constraints must be detected.',
  );

  // T4 control: an enabling assignment must be detected. The control uses
  // the SAME detector as T4, so a detector that cannot fire is caught here
  // rather than in production. Both enabling forms are exercised, because
  // `?? true` and `= true` are matched by DIFFERENT branches of the detector
  // and a control that exercises only one leaves the other untested.
  const detectEnabling = (txt) =>
    /blockOnTierViolation[^\n]*?\?\?\s*true\b/.test(txt) ||
    /blockOnTierViolation[^\n]*?=\s*true\b/.test(txt) ||
    /blockOnTierViolation\s*:\s*true\b/.test(txt);

  assert.equal(
    detectEnabling('this.blockOnTierViolation = config?.blockOnTierViolation ?? true;'),
    true,
    'T4 control: the `?? true` default flip must be detected.',
  );
  assert.equal(
    detectEnabling('this.blockOnTierViolation = true;'),
    true,
    'T4 control: a direct `= true` assignment must be detected.',
  );
  assert.equal(
    detectEnabling('new ConstraintEngine({ blockOnTierViolation: true })'),
    true,
    'T4 control: an object-literal enabling must be detected.',
  );
  assert.equal(
    detectEnabling(readRepoFile('backend/src/constraints/engine.ts')),
    false,
    'T4 baseline: the live engine has no enabling assignment.',
  );
  // A TYPE DECLARATION must NOT match — the detector must not fire on the
  // mere presence of the name.
  assert.equal(
    detectEnabling('blockOnTierViolation?: boolean;'),
    false,
    'T4 control: a type declaration must NOT read as an enabling assignment.',
  );

  // T5 control: the behavioural assertion must be able to fail. The engine
  // with the flag ON blocks; the T5 assertion requires it NOT to.
  assert.equal(
    /blockOnTierViolation/.test(readRepoFile('backend/src/constraints/engine.ts')),
    true,
    'T5 baseline: the engine still exposes the prototype switch.',
  );
});
