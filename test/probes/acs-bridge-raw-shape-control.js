#!/usr/bin/env node
// test/probes/acs-bridge-raw-shape-control.js
//
// The NON-VACUITY CONTROL for the coordinator's ACS bridge (ADR-094 §3
// item 1 / §5 row 4). Kanban card t_c8f18906.
//
// WHAT THIS PROVES
// ----------------
// That the defect the bridge fixes is REAL, and that the deployed-stack
// probe (test/probes/acs-bridge-envelope-probe.js) is measuring the
// bridge rather than something that was already true.
//
// The card measured three defects against "the ADR's own proposed shape"
// -- an express app with `express.json()` plus the real
// `src/api/routes/acs.js` router, delegated from a raw `node:http`
// server:
//
//   1. a malformed body -> an HTML page with a body-parser stack trace
//      in it (including the container's absolute node_modules paths)
//   2. a missing body   -> HTTP 200 with a deny verdict and a receipt
//      carrying a hardcoded `intervention_point: "agent_startup"`
//   3. an unknown path  -> express's HTML 404
//
// A NOTE ON WHAT MEASUREMENT FOUND FOR (2)
// ---------------------------------------
// The card describes the missing-body response as "200 + observed:true".
// MEASURED against the real route module, the raw shape answers 200 with a
// deny verdict and the hardcoded receipt point, but the response carries NO
// `observed` key at all -- the tool-observation seam has no tool call to
// observe, so it degrades and says nothing.
//
// The DEFECT is therefore stated here as measured: the raw shape answers a
// body-less request 200, with a deny verdict and a receipt naming an
// intervention point ("agent_startup") that the caller never asked for --
// the shape a caller reads as a real observation of a real point. The
// `observed` key's absence is asserted too, because that is what the raw
// shape actually does and a control must assert what is, not what a card
// paraphrased.
//
// This script BUILDS that raw shape, in-process, against the REAL route
// module, and asserts that it really does exhibit all three defects.
// If any of the three did NOT reproduce, the deployed-stack probe would
// be asserting a property the raw shape already had -- i.e. the probe
// would be vacuous -- and this control fails.
//
// WHY THE RAW SHAPE IS BUILT HERE RATHER THAN IN A DEPLOYED IMAGE
// ----------------------------------------------------------------
// The defect is in the DELEGATION, not in the route. Building the raw
// shape in-process against the same real route module makes the
// comparison an A/B of the delegation alone, which is exactly the claim
// the card makes. The deployed-stack negative control
// (test/probes/acs-bridge-envelope-negative-control.sh) covers the other
// half: the same deployed probe against a coordinator WITHOUT the bridge.
//
// EXIT CODES
//   0  the raw shape reproduces all three defects (the probe is not vacuous)
//   1  the raw shape did NOT reproduce a defect (the probe is vacuous)
//   2  the control could not run

'use strict';

const http = require('node:http');
const path = require('node:path');

const REPO = path.resolve(__dirname, '..', '..');

let express;
let acsRouter;
try {
  express = require('express');
  acsRouter = require(path.join(REPO, 'src', 'api', 'routes', 'acs.js'));
} catch (err) {
  console.error(`PROBE=ERROR cannot load express or the real ACS route: ${err.message}`);
  process.exit(2);
}

// ── the raw shape ADR-094 §3 item 1 prescribes ──────────────────────────

/**
 * Build the raw delegation: an express app with `express.json()` and the
 * real ACS router, mounted exactly as the card measured it.
 *
 * @returns {Function} The express app.
 */
function buildRawApp() {
  const app = express();
  app.use('/api/acs', express.json({ limit: '1mb' }));
  app.use('/api/acs', acsRouter);
  return app;
}

// ── the request helper ───────────────────────────────────────────────────

/**
 * Issue one request against a raw node:http server.
 *
 * @param {Function} app - The express app.
 * @param {string} route - The path.
 * @param {string|null} body - The raw body, or null for no body.
 * @returns {Promise<{status: number, text: string, json: Object|null}>}
 */
function request(app, route, body) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      app(req, res);
    });
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      const payload = body === null ? Buffer.alloc(0) : Buffer.from(body, 'utf8');
      const r = http.request({
        hostname: '127.0.0.1',
        port,
        path: route,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': String(payload.length),
        },
      }, (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let json = null;
          try { json = JSON.parse(text); } catch (err) { json = null; }
          server.close(() => resolve({ status: res.statusCode, text, json }));
        });
      });
      r.on('error', (err) => { server.close(); reject(err); });
      r.end(payload);
    });
  });
}

// ── the assertions ───────────────────────────────────────────────────────

const fails = [];
let passes = 0;

function chk(label, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) {
    passes += 1;
    console.log(`PASS  ${label}`);
  } else {
    console.log(`FAIL  ${label} (expected ${JSON.stringify(want)} got ${JSON.stringify(got)})`);
    fails.push(label);
  }
}

function chkTrue(label, got) {
  chk(label, Boolean(got), true);
}

(async () => {
  const raw = buildRawApp();

  console.log('=== D1. the raw shape leaks an HTML stack trace on a malformed body ===');
  const malformed = await request(raw, '/api/acs/evaluate', '{not json');
  chk('D1a the raw shape answers 400', malformed.status, 400);
  chkTrue('D1b the raw shape answers an HTML page, not JSON', malformed.json === null);
  chkTrue('D1c the raw shape leaks <!DOCTYPE html>',
    malformed.text.includes('<!DOCTYPE html>') || /<html/i.test(malformed.text));
  chkTrue('D1d the raw shape leaks a stack frame',
    /at\s+(JSON\.parse|parse|invokeCallback|done)\s*\(/.test(malformed.text)
    || /&nbsp;at\s+/.test(malformed.text));
  chkTrue('D1e the raw shape leaks an absolute node_modules path',
    /\/node_modules\//.test(malformed.text));
  chkTrue('D1f the raw shape leaks no coordinator envelope',
    !malformed.text.includes('"kind":"request"'));

  console.log();
  console.log('=== D2. the raw shape answers 200 on a missing body ===');
  const missing = await request(raw, '/api/acs/evaluate', null);
  chk('D2a the raw shape answers 200', missing.status, 200);
  chkTrue('D2b the raw shape carries NO coordinator error envelope',
    !(missing.json && missing.json.kind === 'request'));
  chkTrue('D2c the receipt names a hardcoded intervention point',
    Boolean(missing.json && missing.json.receipt
      && missing.json.receipt.interception_point === 'agent_startup'));
  chk('D2d the verdict is a deny', missing.json && missing.json.verdict
    && missing.json.verdict.decision, 'deny');
  chkTrue('D2e the raw shape reports NO `observed` key at all',
    !(missing.json && 'observed' in missing.json));

  console.log();
  console.log('=== D3. the raw shape answers an HTML 404 for an unknown path ===');
  const unknown = await request(raw, '/api/acs/nope', '{}');
  chk('D3a the raw shape answers 404', unknown.status, 404);
  chkTrue('D3b the raw shape answers an HTML page, not JSON', unknown.json === null);
  chkTrue('D3c the raw shape leaks <!DOCTYPE html>',
    unknown.text.includes('<!DOCTYPE html>') || /<html/i.test(unknown.text));

  console.log();
  if (fails.length) {
    console.log(`PROBE=FAIL fails=${fails.length} passes=${passes}`);
    console.log('The raw shape did NOT reproduce every defect, so the deployed-stack probe');
    console.log('would be asserting a property the raw shape already had: it is VACUOUS.');
    fails.forEach((f) => console.log(`  - ${f}`));
    process.exit(1);
  }
  console.log(`PROBE=OK passes=${passes}`);
  console.log('The raw shape reproduces every defect: the deployed-stack probe is NOT vacuous.');
  process.exit(0);
})().catch((err) => {
  console.error('PROBE=ERROR', err && err.stack ? err.stack : err);
  process.exit(2);
});
