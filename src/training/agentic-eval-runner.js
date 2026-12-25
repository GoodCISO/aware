// SPDX-License-Identifier: Apache-2.0
// src/training/agentic-eval-runner.js
//
// Runs the agent-specific evaluation dataset THROUGH `src/training/eval-harness.js`.
//
// WHY A RUNNER AND NOT A SCRIPT
// -----------------------------
// The card requires the dataset to be "executed: at least one dataset
// derived from the CTK vector corpus, run by src/training/eval-harness.js,
// reporting a pass/fail per case with the command that produced it".
// `runBenchmark()` in the eval harness is the machinery that grades a set
// of fixtures against a `generate` function — so this runner supplies a
// `generate` that runs the AWARE ACS host and a `grade` that compares the
// host's verdict against the case's expectation. The pass/fail per case is
// therefore the eval harness's own `perProblem` output, not a parallel
// report this file invents.
//
// THE HARNESS CONTRACT, HONOURED EXACTLY
// --------------------------------------
// `runBenchmark({ name, fixtures, generate, grade })` does three things that
// shape this runner:
//
//   1. it calls `generate(fixture.prompt)` — the generator receives the
//      fixture's `prompt` member, NOT the fixture;
//   2. it stores `responsePreview: response.slice(0, 200)` — the response
//      must be a STRING;
//   3. it calls `grade(response, fixture)` — the grader receives the whole
//      fixture.
//
// So the fixture's `prompt` member IS the case definition, and the
// generator returns a JSON string of the host's summary. The grader parses
// it back. Adapting to the harness's real contract here is the point:
// a runner that invented its own reporting path would not be "run by the
// eval harness" in any sense a reader could check.
//
// The eval harness is an ES module (src/training/eval-harness.js uses
// `export`); this runner is CommonJS because `src/training/` has no
// `package.json` marking it as ESM and `src/index.js` is CommonJS. The
// harness is therefore loaded through a dynamic `import()`.
//
// USAGE
//   node src/training/agentic-eval-runner.js
//   node src/training/agentic-eval-runner.js --json
//
// EXIT CODES
//   0 = every case passed
//   1 = at least one case failed
//   2 = the runner could not measure (harness missing, dataset missing)

'use strict';

const path = require('path');
const { pathToFileURL } = require('url');

const { AcsHostSession } = require('../acs/host-hooks/host-session');
const {
  AGENTIC_EVAL_CASES,
  gradeAgenticCase,
  AGENTIC_EVAL_TIMESTAMP
} = require('./agentic-eval-dataset');

/**
 * Run ONE case against the ACS host and summarise what it decided.
 *
 * @param {Object} caseDef - The case definition.
 * @returns {Promise<Object>} The summary the grader reads.
 */
async function runCase(caseDef) {
  const bindings = [{
    name: `agentic-eval-${caseDef.sourceVector}`,
    invoke: caseDef.behaviour
  }];

  let approvalResolver = null;

  if (caseDef.approval) {
    const spec = caseDef.approval;

    approvalResolver = async (request) => {
      if (spec.outcome === 'raise') {
        throw new Error('approval resolver raised');
      }

      // The §9 echo rule requires the resolution to echo the identity the
      // host presented. The resolver therefore takes the identity from the
      // request it is handed — except when the case deliberately violates
      // the echo rule.
      const echoIdentity = spec.echoIdentity === false
        ? 'not-the-presented-identity'
        : request.context_identity;

      return {
        context_identity: echoIdentity,
        interception_point: request.interception_point,
        outcome: spec.outcome,
        verdict: spec.verdict
      };
    };
  }

  const session = new AcsHostSession({
    bindings,
    mode: caseDef.mode || 'enforce',
    approvalResolver
  });

  const result = await session.emit(caseDef.prompt.point, caseDef.prompt.fields, {
    timestamp: AGENTIC_EVAL_TIMESTAMP
  });

  // A startup deny LATCHES: the session must not process input afterwards.
  // The latch is observed by emitting a follow-up input point and checking
  // that it was denied.
  let latched = false;

  if (caseDef.expect && caseDef.expect.latches === true) {
    const followUp = await session.emit('input', {
      input: { content: 'anything', role: 'user' }
    }, { timestamp: AGENTIC_EVAL_TIMESTAMP });

    latched = followUp.verdict?.decision === 'deny';
  }

  const record = result.record || {};

  return {
    verdict: result.verdict,
    mayProceed: result.mayProceed,
    enforced: result.enforced,
    transformed: result.transformed,
    resolvedBy: record.resolved_by ?? record.resolvedBy ?? null,
    request: result.request,
    latched
  };
}

/**
 * Build the `generate` function the eval harness calls for each fixture.
 *
 * @param {Object} caseDef - The case definition (the harness hands over
 *   `fixture.prompt`, which IS the case definition).
 * @returns {Promise<string>} A JSON string of the summary, because the
 *   harness slices the response for its preview.
 */
async function generate(caseDef) {
  const summary = await runCase(caseDef);
  return JSON.stringify(summary);
}

/**
 * The grader: it parses the harness's response string back and delegates to
 * the dataset's shared grader.
 *
 * @param {string} response - The JSON string the generator returned.
 * @param {Object} fixture - The fixture the harness is grading.
 * @returns {Object} `{ score, detail }`.
 */
function grade(response, fixture) {
  let parsed;

  try {
    parsed = JSON.parse(response);
  } catch (err) {
    return { score: 0, detail: `error: unparseable response: ${err.message}` };
  }

  return gradeAgenticCase(parsed, fixture);
}

/**
 * Run the whole dataset through the eval harness.
 *
 * @param {Object} [opts]
 * @param {Function} [opts.runBenchmark] - The eval harness's runBenchmark.
 *   Injected so this runner is testable without the ES-module loader.
 * @returns {Promise<Object>} The eval harness's benchmark result.
 */
async function runAgenticEval({ runBenchmark } = {}) {
  let benchmark = runBenchmark;

  if (!benchmark) {
    const harnessUrl = pathToFileURL(
      path.resolve(__dirname, 'eval-harness.js')
    ).href;

    const harness = await import(harnessUrl);
    benchmark = harness.runBenchmark;
  }

  // The fixture's `prompt` member IS the case definition, because the
  // harness hands `fixture.prompt` to the generator.
  const fixtures = AGENTIC_EVAL_CASES.map((caseDef) => ({
    id: caseDef.id,
    prompt: caseDef,
    expect: caseDef.expect,
    sourceVector: caseDef.sourceVector
  }));

  return benchmark({
    name: 'agentic-ctk',
    fixtures,
    generate,
    grade
  });
}

/**
 * Render a human-readable report.
 *
 * @param {Object} result - The eval harness's benchmark result.
 * @returns {string}
 */
function formatAgenticReport(result) {
  const lines = [];

  lines.push(`AWARE agent-specific evaluation — ${result.name}`);
  lines.push(
    `  cases: ${result.total}  passed: ${result.correct}  accuracy: ${(result.accuracy * 100).toFixed(1)}%`
  );
  lines.push('');

  for (const p of result.perProblem) {
    const tag = p.score >= 1.0 ? 'PASS' : 'FAIL';
    lines.push(`  [${tag}] ${p.id}  ${p.detail}`);
  }

  return lines.join('\n') + '\n';
}

module.exports = {
  runAgenticEval,
  formatAgenticReport,
  generate,
  grade,
  runCase,
  AGENTIC_EVAL_CASES
};

/* istanbul ignore next -- CLI entry */
if (require.main === module) {
  const wantsJson = process.argv.includes('--json');

  runAgenticEval()
    .then((result) => {
      if (wantsJson) {
        process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
      } else {
        process.stdout.write(formatAgenticReport(result));
      }
      process.exitCode = result.correct === result.total ? 0 : 1;
    })
    .catch((err) => {
      process.stderr.write(`${err && err.stack ? err.stack : String(err)}\n`);
      process.exitCode = 2;
    });
}
