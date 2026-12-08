#!/usr/bin/env node
// test/probes/acs-bridge-envelope-probe.js
//
// The DEPLOYED-STACK probe for the coordinator's ACS bridge contract
// (ADR-094 §3 item 1 / §5 row 4). Kanban card t_c8f18906.
//
// WHAT IT ASSERTS
// ---------------
// The coordinator's JSON error envelope for the three request shapes the
// bridge covers, exercised against a RUNNING coordinator:
//
//   POST /api/acs/evaluate  body '{not json'  -> 400, JSON {error,kind,request_id}
//   POST /api/acs/evaluate  NO body           -> 400, JSON, and NO observed /
//                                                 verdict / receipt
//   POST /api/acs/nope                         -> 404, JSON {error,kind,request_id}
//
// and, on every one of those responses: no HTML, no stack frame, no
// absolute container path.
//
// Plus a POSITIVE control: a well-formed request still reaches the real
// route and still observes (HTTP 200, observed:true). Without it the
// probe would pass against a surface that answers 404 to everything --
// which is exactly what a tree WITHOUT the bridge answers.
//
// NON-VACUITY
// -----------
// The status codes are the discriminating signal, not the envelope's
// shape. A tree WITHOUT the bridge answers a JSON envelope for these
// paths TOO -- but with 404, because the path does not exist there. So
// this probe asserts the EXACT status (400 for a malformed or missing
// body) and asserts that the body is ABSENT for the missing-body case.
// Asserting only "4xx" would pass on a tree with no bridge at all.
//
// The sibling script test/probes/acs-bridge-envelope-negative-control.js
// runs THIS probe against a tree without the bridge and asserts that it
// FAILS there. If this probe ever passes on that tree, it is not
// measuring the bridge.
//
// USAGE
//   node test/probes/acs-bridge-envelope-probe.js \
//     --base http://127.0.0.1:18080 [--token "$AWARE_COORDINATOR_TOKEN"]
//
// `--base` may be the gateway (the default, and what the card asks for)
// or the coordinator's own published port.
//
// EXIT CODES
//   0  every assertion held
//   1  an assertion failed (the output names it)
//   2  the probe could not run (bad args, base unreachable)

'use strict';

const http = require('node:http');
const { URL } = require('node:url');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

// ── argument parsing ─────────────────────────────────────────────────────

function parseArgs(argv) {
  const out = { base: 'http://127.0.0.1:18080', token: null };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--base' && argv[i + 1]) { out.base = argv[i + 1]; i += 1; }
    else if (argv[i] === '--token' && argv[i + 1]) { out.token = argv[i + 1]; i += 1; }
  }
  return out;
}

/**
 * The coordinator's bearer token.
 *
 * The token lives in the credential store, not in the shell. A probe that
 * reads os.environ only reports a wall of 401s when the token is absent
 * -- it fails for a reason that has nothing to do with the behaviour
 * under test.
 *
 * @returns {string} The token, or '' if it cannot be read.
 */
function readToken() {
  if (process.env.AWARE_COORDINATOR_TOKEN) return process.env.AWARE_COORDINATOR_TOKEN;
  const creds = path.join(os.homedir(), '.aware', 'credentials.env');
  if (!fs.existsSync(creds)) return '';
  try {
    return execFileSync('sh', ['-c',
      `set -a; . ${creds}; set +a; printf '%s' "$AWARE_COORDINATOR_TOKEN"`],
      { encoding: 'utf8', timeout: 30000 }).trim();
  } catch (err) {
    return '';
  }
}

const args = parseArgs(process.argv.slice(2));
const TOKEN = args.token || readToken();
const BASE = args.base.replace(/\/$/, '');

if (!TOKEN) {
  console.error('PROBE=ERROR no coordinator bearer token (--token, AWARE_COORDINATOR_TOKEN, or the credential store)');
  process.exit(2);
}

// ── the request helper ───────────────────────────────────────────────────

/**
 * Issue one POST.
 *
 * @param {string} urlStr - The full URL.
 * @param {string|null} body - The raw body, or null to send no body.
 * @returns {Promise<{status: number, text: string, json: Object|null}>}
 */
function post(urlStr, body) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    const headers = { 'Content-Type': 'application/json' };
    headers['Authorization'] = `Bearer ${TOKEN}`;
    const payload = body === null ? Buffer.alloc(0) : Buffer.from(body, 'utf8');
    headers['Content-Length'] = String(payload.length);
    const req = http.request({
      hostname: u.hostname,
      port: u.port || 80,
      path: u.pathname + u.search,
      method: 'POST',
      headers,
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch (err) { json = null; }
        resolve({ status: res.statusCode, text, json });
      });
    });
    req.on('error', reject);
    req.setTimeout(30000, () => req.destroy(new Error('request timed out')));
    req.end(payload);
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

/**
 * The response must not leak an HTML page, a stack frame, or an absolute
 * container path.
 *
 * @param {string} label - The case label.
 * @param {string} text - The response body.
 */
function chkNoLeak(label, text) {
  chkTrue(`${label}: no <!DOCTYPE html>`, !text.includes('<!DOCTYPE html>'));
  chkTrue(`${label}: no HTML tag`, !/<html|<body|<pre|<h1/i.test(text));
  chkTrue(`${label}: no stack frame`, !/\n\s+at\s+/.test(text) && !text.includes('at Object.'));
  chkTrue(`${label}: no absolute container path`, !text.includes('/app/node_modules') && !text.includes('/app/src/'));
}

// ── the run ──────────────────────────────────────────────────────────────

(async () => {
  const wellFormed = JSON.stringify({
    intervention_point: 'pre_tool_call',
    tool_name: 'exec:bash',
    snapshot: { tool_call: { name: 'exec:bash', args: { command: 'echo hi' } } },
  });

  // The positive control FIRST: if the surface is not there at all, every
  // negative assertion below would be satisfied vacuously.
  console.log(`=== base ${BASE} ===`);
  console.log();
  console.log('=== P. the surface is really there (positive control) ===');
  let positive;
  try {
    positive = await post(`${BASE}/api/acs/evaluate`, wellFormed);
  } catch (err) {
    console.log(`FAIL  P0 the base is unreachable (${err.message})`);
    fails.push('P0 unreachable');
    positive = { status: 0, text: '', json: null };
  }
  chk('P1 a well-formed request is 200', positive.status, 200);
  chkTrue('P2 observed is true', positive.json && positive.json.observed === true);
  chkTrue('P3 the response is JSON', positive.json !== null);
  chkNoLeak('P', positive.text);

  console.log();
  console.log('=== M. a malformed body is the coordinator\'s JSON request envelope ===');
  const malformed = await post(`${BASE}/api/acs/evaluate`, '{not json');
  chk('M1 a malformed body is 400', malformed.status, 400);
  chkTrue('M2 the response is JSON', malformed.json !== null);
  chk('M3 the envelope carries kind=request', malformed.json && malformed.json.kind, 'request');
  chkTrue('M4 the envelope carries a request_id',
    Boolean(malformed.json && malformed.json.request_id));
  chkTrue('M5 the envelope carries an error',
    Boolean(malformed.json && malformed.json.error));
  chkNoLeak('M', malformed.text);

  console.log();
  console.log('=== N. a missing body is a request error, not a 200 observation ===');
  const missing = await post(`${BASE}/api/acs/evaluate`, null);
  chk('N1 a missing body is 400', missing.status, 400);
  chkTrue('N2 the response is JSON', missing.json !== null);
  chk('N3 the envelope carries kind=request', missing.json && missing.json.kind, 'request');
  chkTrue('N4 the envelope carries a request_id',
    Boolean(missing.json && missing.json.request_id));
  chkTrue('N5 `observed` is ABSENT', !(missing.json && 'observed' in missing.json));
  chkTrue('N6 `verdict` is ABSENT', !(missing.json && 'verdict' in missing.json));
  chkTrue('N7 `receipt` is ABSENT', !(missing.json && 'receipt' in missing.json));
  chkTrue('N8 no dispatch_decision_id is returned',
    !(missing.json && 'dispatch_decision_id' in missing.json));
  chkNoLeak('N', missing.text);

  console.log();
  console.log('=== U. an unknown ACS path is the coordinator\'s JSON 404 ===');
  const unknown = await post(`${BASE}/api/acs/nope`, '{}');
  chk('U1 an unknown path is 404', unknown.status, 404);
  chkTrue('U2 the response is JSON', unknown.json !== null);
  chk('U3 the envelope carries kind=request', unknown.json && unknown.json.kind, 'request');
  chkTrue('U4 the envelope carries a request_id',
    Boolean(unknown.json && unknown.json.request_id));
  chkNoLeak('U', unknown.text);

  console.log();
  if (fails.length) {
    console.log(`PROBE=FAIL fails=${fails.length} passes=${passes}`);
    fails.forEach((f) => console.log(`  - ${f}`));
    process.exit(1);
  }
  console.log(`PROBE=OK passes=${passes}`);
  process.exit(0);
})().catch((err) => {
  console.error('PROBE=ERROR', err && err.stack ? err.stack : err);
  process.exit(2);
});
