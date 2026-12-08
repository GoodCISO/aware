#!/usr/bin/env node
// Probe: does a DELEGATED express app inherit the coordinator's raw-http
// bearer gate?
//
// The card t_38c076fb claim: the coordinator's guard lives in the RAW
// node:http request handler (src/coordinator/http-server.js:388), BEFORE
// any routing. A delegated express app mounted "in the same shape as the
// gateway's mountAudit() pattern" does NOT automatically carry that guard.
//
// Three configurations, same request, same body:
//
//   A. GATE_THEN_DELEGATE — the delegation happens INSIDE the gated
//      handler, after the gate check. (The shape the decision requires.)
//   B. DELEGATE_BEFORE_GATE — the express app is consulted BEFORE the
//      gate check runs (the "mount the router like the gateway does"
////      shape, transplanted).
//   C. SEPARATE_LISTENER — the express app is mounted on its own http
//      server / socket, so the coordinator's handler never sees the
//      request at all.
//
// EXPECTED (this is the ADR's requirement):
//   A -> 401 (gate holds)
//   B -> 200 (UNAUTHENTICATED — the defect the decision must forbid)
//   C -> 200 (UNAUTHENTICATED — the defect the decision must forbid)
//
// If B or C returns 401 the probe is vacuous: it would be measuring
// something else. The probe asserts that it CAN see the defect.

'use strict';

const http = require('node:http');
const express = require('express');

const TOKEN = 'probe-token-abc123';

function isAuthorized(req) {
  const h = req.headers.authorization;
  if (typeof h !== 'string') return false;
  const m = /^Bearer\s+(.+)$/i.exec(h);
  return !!m && m[1] === TOKEN;
}

// The delegated express app: exactly the shape the decision's item 1
// prescribes — the same CJS-style router, mounted at /api/acs.
function makeAcsApp() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));
  app.post('/api/acs/evaluate', (req, res) => {
    res.status(200).json({ observed: true, tool: (req.body || {}).tool_name });
  });
  return app;
}

// The coordinator's raw node:http handler has no express response
// helpers (src/coordinator/http-server.js uses its own sendJson), so the
// probe mirrors that: a plain JSON writer over the raw response.
function json(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) });
  res.end(payload);
}

function listen(server) {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

// A: gate first, then delegate.
async function configA() {
  const acs = makeAcsApp();
  const server = http.createServer(async (req, res) => {
    if (!isAuthorized(req)) {
      json(res, 401, { error: 'unauthorized', kind: 'auth' });
      return;
    }
    if (req.url.startsWith('/api/acs/')) {
      acs(req, res);
      return;
    }
    json(res, 404, { error: 'not found', kind: 'request' });
  });
  await listen(server);
  return { server, target: server };
}

// B: delegate first, gate after (the transplant the ADR must forbid).
async function configB() {
  const acs = makeAcsApp();
  const server = http.createServer(async (req, res) => {
    if (req.url.startsWith('/api/acs/')) {
      acs(req, res);
      return;
    }
    if (!isAuthorized(req)) {
      json(res, 401, { error: 'unauthorized', kind: 'auth' });
      return;
    }
    json(res, 404, { error: 'not found', kind: 'request' });
  });
  await listen(server);
  return { server, target: server };
}

// C: separate listener — the coordinator's handler never sees it.
async function configC() {
  const acs = makeAcsApp();
  const acsServer = http.createServer(acs);
  await listen(acsServer);
  const server = http.createServer(async (req, res) => {
    if (!isAuthorized(req)) {
      json(res, 401, { error: 'unauthorized', kind: 'auth' });
      return;
    }
    json(res, 404, { error: 'not found', kind: 'request' });
  });
  await listen(server);
  server._acsServer = acsServer;
  // The probe hits the ACS listener's own port — that is the whole point
  // of configuration C: the coordinator's handler never sees the request.
  return { server, target: acsServer };
}

function post(port, path) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify({ intervention_point: 'pre_tool_call', tool_name: 'exec:bash' });
    const req = http.request({
      method: 'POST',
      host: '127.0.0.1',
      port,
      path,
      headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) },
    }, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => resolve({ status: res.statusCode, body: data }));
    });
    req.on('error', reject);
    req.end(body);
  });
}

async function run() {
  const results = [];
  for (const [name, factory] of [['A', configA], ['B', configB], ['C', configC]]) {
    const { server, target } = await factory();
    const port = target.address().port;
    const unauth = await post(port, '/api/acs/evaluate');
    results.push({ config: name, unauth_status: unauth.status, unauth_body: unauth.body.slice(0, 120) });
    if (server._acsServer) server._acsServer.close();
    server.close();
  }
  return results;
}

run().then((results) => {
  const byName = Object.fromEntries(results.map((r) => [r.config, r]));
  console.log(JSON.stringify(results, null, 2));
  const expect = { A: 401, B: 200, C: 200 };
  let ok = true;
  for (const [k, want] of Object.entries(expect)) {
    if (byName[k].unauth_status !== want) {
      ok = false;
      console.error(`ASSERT FAIL: config ${k} expected ${want}, got ${byName[k].unauth_status}`);
    }
  }
  console.log(ok ? 'PROBE=PASS (the probe CAN see the defect)' : 'PROBE=FAIL (probe is vacuous)');
  process.exit(ok ? 0 : 1);
}).catch((err) => {
  console.error('PROBE ERROR', err);
  process.exit(2);
});
