// AWARE 2.0 coordinator service — HTTP API
// Per ADR (internal) Decision 1: persistent coordinator session + lightweight task workers
// Per ADR (internal) Decision 3: 3-tier model fallback (provider → Ollama)
// Per ADR (internal) Decision 4: T0-T4 enforcement (timeout, retry, cost-cap, fallback, kill-switch)
//
// This module is the *service surface* for the coordinator. It exposes:
//   - POST /coordinate  → run rl-pipeline on a problem, return selected answer
//   - GET  /health      → router health snapshot (200 healthy, 503 degraded)
//   - GET  /version     → coordinator version + build phase
//
// It uses Node's built-in `http` module — no Express — so the surface stays
// small and the deployable artifact is just `node src/coordinator/http-server.js`.
//
// T0-T4 enforcement (this layer):
//   - T0 timeout:    per-request wall-clock cap (env AWARE_REQUEST_TIMEOUT_MS, default 120_000)
//   - T2 cost-cap:   per-request USD cap (env AWARE_REQUEST_COST_CAP_USD, default 1.00)
//   - T4 kill-switch: global env AWARE_KILL_SWITCH=1 returns 503 immediately
// T3 fallback lives in the router. T1 retry is handled by rl-pipeline itself.

import http from 'node:http';
import { randomUUID, timingSafeEqual, createHash } from 'node:crypto';
import { coordinate, buildDefaultRouter, buildDefaultJudgeClient, COORDINATOR_VERSION, COORDINATOR_BUILD_PHASE } from './index.js';
import config from '../config/index.cjs';
import rlmConfig from '../config/rlm.cjs';
import { verifyDeployedJudgePath } from '../config/rl-pipeline-build.cjs';
import { logConversationFireAndCodert } from '../db/logger.js';
import { runMigrations } from '../db/index.js';
import { checkBudget, getBudgetStatus, isEnabled as isBudgetEnabled } from '../budget/watchdog.js';
import { makeLoraReloader } from './lora-reloader.js';
import { createRequire } from 'node:module';

// C-step finding #16 (AR-HIGH-001 partial — v2 surface): the hash-chained
// decision logger is the canonical compliance audit trail. Without a
// write hook here, the audit HTTP API on the gateway would surface an
// empty chain.
//
// decision-logger.js is CJS and `src/coordinator/http-server.js` is ESM,
// so we bridge via `createRequire` rather than `await import()` — the
// latter puts the CJS module.exports under `.default` and would force
// an awkward destructure. `createRequire` is the canonical Node ESM↔CJS
// bridge and lets us treat the audit module like a normal dependency.
//
// The module is loaded lazily so the coordinator can still boot in
// unit tests without /data/audit present (the logger opens a file on load).
const _decisionLoggerRequire = createRequire(import.meta.url);
function getDecisionLogger() {
  return _decisionLoggerRequire('../audit/decision-logger.js');
}

async function logDecisionFireAndCodert(decision) {
  let logDecision;
  try {
    ({ logDecision } = getDecisionLogger());
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('[aware-coordinator] decision-logger unavailable, audit chain disabled:', err.message);
    return;
  }
  try {
    await logDecision(decision);
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('[aware-coordinator] logDecision failed (best-effort):', err.message);
  }
}

// ---------------------------------------------------------------------------
// ADR-094: the ACS intervention surface, hosted by the COORDINATOR.
//
// WHAT THIS IS
// ------------
// `src/api/routes/acs.js` is the SAME module the v1 API mounts at
// `/api/acs` — required, not forked, so there is one implementation and one
// behaviour. The coordinator hosts it because the coordinator OWNS the
// decision chain: the gateway mounts the audit volume READ-ONLY (C-step
// finding #16), so a route mounted on the gateway could not write the
// `tool_dispatch` record it reports, and the receipt it returned would
// resolve to nothing (ADR-094 sections 2.1 and 2.2).
//
// THE GATE IS THE COORDINATOR'S, NOT THE V1 API'S
// -----------------------------------------------
// The router carries NO authentication of its own — its own header says it
// inherits whatever the mount point provides ("mounted behind the existing
// `authenticateToken` middleware in src/api/index.js"). That inheritance is
// a property of the MOUNT POINT, not of the router, and ADR-094 moves the
// mount point to a host whose gate is not inherited automatically.
//
// ADR-094 section 2.8 MEASURED the three possible placements against one
// unauthenticated POST /api/acs/evaluate:
//   A. gate -> delegate (delegation INSIDE the gated branch)   -> 401  OK
//   B. delegate -> gate (the "copy mountAudit()" transplant)    -> 200  FAIL
//   C. separate listener (the handler never sees the request)  -> 200  FAIL
// B and C would leave an unauthenticated, write-capable intervention surface
// on a port published as 0.0.0.0:18081.
//
// So the delegation below happens INSIDE the gated branch of the raw handler,
// AFTER `isAuthorizedCoordinatorRequest(req)`. The gate that protects this
// route is the COORDINATOR'S bearer gate (`isAuthorizedCoordinatorRequest` +
// `PUBLIC_ROUTES`) — NOT the v1 API's `authenticateToken`.
//
// THE BRIDGE IS ONE LINE, PLUS A CONTRACT
// ---------------------------------------
// The delegation itself is `app(req, res)` — an express app reachable from a
// raw node:http server (ADR-094 section 2.5 measured it). Around it sit
// three normalisations, because the coordinator's contract is a JSON error
// envelope `{error, kind, request_id}` and express's defaults are NOT that:
//
//   1. express's default error handler renders an HTML page containing a
//      body-parser stack trace — including the container's absolute
//      node_modules paths. A malformed body would leak it.
//   2. express's default 404 is an HTML page.
//   3. The route answers a body-less request 200 with `observed: true` and a
//      receipt carrying a hardcoded `intervention_point: "agent_startup"` —
//      the shape a caller reads as a real observation.
//
// None of that is the route's fault: the route is the v1 API's route and
// the v1 API mounts it behind its own middleware. It is the HOST's job to
// give a delegated surface the host's contract.
const _acsRequire = createRequire(import.meta.url);

/**
 * The delegated express app, built on first use.
 *
 * Built lazily so a coordinator that never receives an ACS request does not
 * pay for it, and so a missing module surfaces as a request-scoped error
 * rather than a boot failure.
 *
 * @returns {Function} The express app.
 */
function getAcsBridgeApp() {
  if (_acsBridgeApp) return _acsBridgeApp;
  const express = _acsRequire('express');
  const acsRouter = _acsRequire('../api/routes/acs.js');

  const app = express();
  // The body parser is scoped to the ACS mount, and it is what turns a
  // malformed body into a thrown error — which the error handler below
  // turns into the coordinator's JSON envelope instead of express's HTML.
  app.use('/api/acs', express.json({ limit: '1mb' }));

  // The request-shape guard. It runs BEFORE the router, and only for the
  // evaluation endpoint (the router's other endpoints are GETs and carry no
  // body). A body-less or non-JSON-object body is a REQUEST error (4xx), not
  // a 200 with a deny verdict and `observed: true`.
  app.post('/api/acs/evaluate', (req, res, next) => {
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return sendJson(res, 400, {
        error: 'invalid request body',
        kind: 'request',
        request_id: bridgeRequestId(req),
      });
    }
    // Without an intervention point the engine's receipt carries a
    // hardcoded default (`agent_startup`), which reads as a real
    // observation of a point that was never named. Reject it instead.
    if (typeof body.intervention_point !== 'string' || body.intervention_point.length === 0) {
      return sendJson(res, 400, {
        error: 'intervention_point is required',
        kind: 'request',
        request_id: bridgeRequestId(req),
      });
    }
    return next();
  });

  app.use('/api/acs', acsRouter);

  // The coordinator's JSON 404 for anything under /api/acs the router does
  // not serve. express's default is an HTML page.
  app.use('/api/acs', (req, res) => sendJson(res, 404, {
    error: 'not found',
    kind: 'request',
    request_id: bridgeRequestId(req),
  }));

  // The coordinator's JSON error envelope. This is the error handler
  // (four arguments), so express routes body-parser failures here instead
  // of rendering its HTML error page. The message is the error's own
  // message; the STACK is never included, because the stack carries the
  // container's absolute paths.
  app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
    const status = err && err.status && Number.isInteger(err.status) ? err.status : 400;
    return sendJson(res, status, {
      error: (err && err.message) || 'failed to read request body',
      kind: 'request',
      request_id: bridgeRequestId(req),
    });
  });

  _acsBridgeApp = app;
  return app;
}

let _acsBridgeApp = null;

/**
 * The coordinator's request id, as seen by the delegated app.
 *
 * The raw handler owns the request id (it generates one, or accepts a
 * client-supplied UUID v4). The bridge reads it back off the request so
 * the delegated surface's envelopes carry the SAME id as the coordinator's
 * own — otherwise a client correlating a 400 from the bridge with the
 * coordinator's logs would find two different ids.
 *
 * @param {Object} req - The request.
 * @returns {string|null} The request id.
 */
function bridgeRequestId(req) {
  const header = req && req.headers ? req.headers['x-request-id'] : null;
  return typeof header === 'string' && header.length > 0 ? header : null;
}

/**
 * Delegate one request to the ACS express app.
 *
 * Called ONLY from inside the gated branch of the raw handler.
 *
 * @param {Object} req - The request.
 * @param {Object} res - The response.
 * @returns {Promise<void>} Resolves when the response has been sent.
 */
async function handleAcsRequest(req, res) {
  let app;
  try {
    app = getAcsBridgeApp();
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('[aware-coordinator] ACS bridge unavailable:', err.message);
    return sendJson(res, 500, {
      error: 'the ACS intervention surface is unavailable',
      kind: 'internal',
      request_id: bridgeRequestId(req),
    });
  }
  await new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    res.on('finish', finish);
    res.on('close', finish);
    try {
      app(req, res);
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('[aware-coordinator] ACS bridge fault:', err.message);
      if (!res.headersSent) {
        sendJson(res, 500, {
          error: 'the ACS intervention surface failed',
          kind: 'internal',
          request_id: bridgeRequestId(req),
        });
      }
      finish();
    }
  });
}

const MAX_BODY_BYTES = 1024 * 1024; // 1 MiB — coordinator inputs are prompts, not file uploads

// SEC-002: Bearer-token auth
// on /coordinate + /budget/status. The coordinator binds 127.0.0.1 by
// default but is reachable through the gateway (which binds 0.0.0.0).
// Without auth, anyone reaching the gateway could drive the primary LLM provider API
// costs + inject prompts + read budget status.
//
// Auth-disabled opt-out is for tests + development only. config.validate()
// already enforces the token in NODE_ENV=production. The runtime check
// here also short-circuits when AWARE_COORDINATOR_AUTH_DISABLED=*** is set.
//
// IMPORTANT: lazy getter (not const) because Node caches ESM module
// top-level — a const capture would be pinned to whatever the env was at
// first import. Tests need to flip this between calls without re-importing.
function isAuthDisabled() {
  return (process.env.AWARE_COORDINATOR_AUTH_DISABLED === '1');
}

// Public routes that don't need auth (liveness probes must work for
// orchestrators / load balancers).
const PUBLIC_ROUTES = new Set(['GET /health', 'GET /version']);

// Constant-time token compare. Returns true iff the request carries
// Authorization: Bearer <expected> matching config.coordinator.authToken.
// Returns false on every other shape (no header, wrong scheme, wrong token).
function isAuthorizedCoordinatorRequest(req) {
  if (isAuthDisabled()) return true;
  const expected = config.coordinator.authToken;
  if (!expected || typeof expected !== 'string') return false;
  const header = req.headers['authorization'];
  if (!header || typeof header !== 'string') return false;
  const m = /^Bearer\s+(.+)$/i.exec(header);
  if (!m) return false;
  const presented = m[1];
  // timingSafeEqual requires equal-length buffers; pad to expected.length
  // so a wrong-length token takes the same time as a right-length one.
  const a = Buffer.from(presented.padEnd(expected.length, '\0'), 'utf8');
  const b = Buffer.from(expected.padEnd(presented.length, '\0'), 'utf8');
  // Length-equalize by comparing against the expected-length form of `presented`
  // and the expected-length form of `expected`. If lengths differ, fall
  // through to a length check + still do a constant-time-ish compare.
  if (presented.length !== expected.length) {
    // Force the same number of compares either way to avoid leaking length
    // via early-return timing.
    const pad = Buffer.alloc(Math.max(presented.length, expected.length));
    timingSafeEqual(pad, pad);
    return false;
  }
  return timingSafeEqual(a, b);
}

// T0-T4 limits live in the centralized config module (src/config/index.js).
// Lazy getters re-read env on each access so toggling AWARE_KILL_SWITCH
// or AWARE_REQUEST_TIMEOUT_MS at runtime does not require a restart.
// Validate at boot so bad env values fail fast, not on first request.
config.validate();

// RLM configuration (config/rlm.yaml) is validated at boot too. This is
// what turns the verification-method guard into a BOOT-TIME check: a
// config naming a defaultMethod or allowedMethods entry that no
// implementation can service is rejected here, at startup, with a message
// naming the offending method and the set that does work — instead of
// surfacing later as an opaque verification failure on every RLM leaf.
//
// An ABSENT config/rlm.yaml is not a boot failure: it means the RLM is
// simply not configured on this deployment. rlmConfig.validate() returns
// false in that case. An INVALID one throws.
//
// See src/config/rlm.cjs and AWARE card t_0ff3a7b9.
if (rlmConfig.validate() !== false) {
  for (const warning of rlmConfig.warnings()) {
    // eslint-disable-next-line no-console
    console.warn(`[aware-coordinator] rlm config: ${warning}`);
  }
}

// ─── deployed judge-path integrity (AWARE card t_091892e3) ───────────────
// The coordinator's rl-pipeline used to be cloned from an external git
// server at a pinned tag, while the repo carried its own vendored copy.
// Nothing compared the two, so the deployed image could run a verify.js
// with no `llm-judge` while config/rlm.yaml named `llm-judge` as the
// default verification method — the declared default was inert for the
// entire life of the corpus (329,627 of 329,639 live pairs carry
// verification.method == 'none').
//
// The image now ships the reviewed tree, and this check proves at BOOT
// that the tree the coordinator is about to execute is byte-for-byte the
// tree that was reviewed. A mismatch FAILS THE BOOT: a drifted judge path
// must not run, because every preference pair it writes is training data.
const judgePathCheck = verifyDeployedJudgePath();
if (!judgePathCheck.ok) {
  throw new Error(
    `[aware-coordinator] the deployed rl-pipeline tree does not match the shipped manifest — ` +
    `${judgePathCheck.problems.join('; ')}. ` +
    `Tree: ${judgePathCheck.srcDir}. Manifest: ${judgePathCheck.manifestPath}. ` +
    'Refusing to boot with a judge path that differs from the reviewed tree.'
  );
}
if (judgePathCheck.source === 'manifest') {
  // eslint-disable-next-line no-console
  console.log(
    `[aware-coordinator] judge-path integrity: ${judgePathCheck.checked} source file(s) verified against ${judgePathCheck.manifestPath}`
  );
}

// Phase 2.1: run Postgres migrations on boot. Best-effort — if the DB is
// unreachable, log a warning to stderr and continue. The logger itself is
// a no-op when AWARE_DB_ENABLED=false.
if (config.db.enabled) {
  runMigrations().then((r) => {
    if (!r.ran && r.reason !== 'already-run') {
      // eslint-disable-next-line no-console
      console.warn(`[aware-coordinator] db migrations did not run: ${r.reason}${r.error ? ` (${r.error})` : ''}`);
    }
  }).catch((err) => {
    // eslint-disable-next-line no-console
    console.warn('[aware-coordinator] db migrations threw:', err.message);
  });
}

function isKilled() {
  return config.coordinator.killSwitch;
}

// UUID v4 canonical form: 8-4-4-4-12 hex chars, version nibble = 4,
// variant nibble = 8/9/a/b. Accepting only UUID v4 from client-supplied
// x-request-id headers means attackers cannot smuggle newlines, escape
// codes, or terminal-control bytes through the log-correlation channel.
const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function isValidUuidV4(s) {
  return typeof s === 'string' && UUID_V4_RE.test(s);
}

// SC-MOD-001 : per-principal
// sliding-window rate limiting on /coordinate. Keyed by the
// authenticated token (a SHA-256 hex of the token bytes, not the raw
// token, so logs stay safe) when auth is enabled; falls back to the
// client IP when auth is disabled (test/local-dev). In-memory store
// is bounded: at most MAX_BUCKETS principals tracked, oldest entries
// are evicted on overflow so an attacker can't blow up memory by
// spraying unique tokens.
const RATE_LIMIT_MAX_BUCKETS = 10_000;
const _rateLimitBuckets = new Map(); // key → array of timestamps (ms)

function _rateLimitPrune() {
  // Evict oldest entries if we're over the cap. O(N) walk but only
  // triggered on overflow, and 10k entries is cheap.
  if (_rateLimitBuckets.size <= RATE_LIMIT_MAX_BUCKETS) return;
  const overflow = _rateLimitBuckets.size - RATE_LIMIT_MAX_BUCKETS;
  const keys = _rateLimitBuckets.keys();
  for (let i = 0; i < overflow; i++) {
    const k = keys.next().value;
    if (k === undefined) break;
    _rateLimitBuckets.delete(k);
  }
}

function _rateLimitKey(req) {
  // Prefer token fingerprint when auth is enabled. We hash the raw
  // bearer token (if present and valid) to avoid storing the raw
  // secret in process memory any longer than necessary.
  const auth = req.headers['authorization'];
  if (typeof auth === 'string' && auth.toLowerCase().startsWith('bearer ')) {
    const tok = auth.slice(7).trim();
    if (tok.length > 0) {
      // Stable, collision-resistant key without exposing the raw token.
      // v2.5.4: use the imported createHash (ESM), not require() (CJS).
      // The previous require() worked under CJS-loaded http-server.js but
      // the runtime is ESM (package.json type=module), so require is
      // undefined and the call path crashed when auth was enabled.
      return 'tok:' + createHash('sha256').update(tok).digest('hex').slice(0, 16);
    }
  }
  // Fall back to client IP.
  const ip = (req.socket && req.socket.remoteAddress) || 'unknown';
  return 'ip:' + ip;
}

/**
 * SC-MOD-001 rate-limit check. Returns { allowed, remaining, resetMs }
 * where:
 *   - allowed: true if this request fits inside the window
 *   - remaining: number of requests left in the current window
 *   - resetMs: ms until the oldest timestamp in the window expires
 * The bucket is updated (oldest expiry shifted) on every call so the
 * sliding-window behavior is correct.
 */
function checkRateLimit(req) {
  if (config.coordinator.rateLimitDisabled) {
    return { allowed: true, remaining: Infinity, resetMs: 0 };
  }
  const max = config.coordinator.rateLimitMax;
  const windowMs = config.coordinator.rateLimitWindowMs;
  const key = _rateLimitKey(req);
  const now = Date.now();
  const cutoff = now - windowMs;
  let timestamps = _rateLimitBuckets.get(key) || [];
  // Drop expired entries from the front of the list. The list is
  // small (bounded by `max`) so this is O(max) worst case.
  let drop = 0;
  while (drop < timestamps.length && timestamps[drop] <= cutoff) drop++;
  if (drop > 0) timestamps = timestamps.slice(drop);
  if (timestamps.length >= max) {
    _rateLimitBuckets.set(key, timestamps);
    const oldest = timestamps[0];
    return {
      allowed: false,
      remaining: 0,
      resetMs: Math.max(0, oldest + windowMs - now),
    };
  }
  timestamps.push(now);
  _rateLimitBuckets.set(key, timestamps);
  _rateLimitPrune();
  const oldest = timestamps[0];
  return {
    allowed: true,
    remaining: max - timestamps.length,
    resetMs: Math.max(0, oldest + windowMs - now),
  };
}

// Test-only helper: reset the rate-limit store between tests. Not
// exported from the module's public surface.
function _resetRateLimitBucketsForTests() {
  _rateLimitBuckets.clear();
}

/**
 * Read the full request body as a UTF-8 string, up to MAX_BODY_BYTES.
 * Rejects with a 413 if the body exceeds the cap.
 */
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('Request body too large'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/**
 * Send a JSON response. `status` defaults to 200.
 */
function sendJson(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(payload),
  });
  res.end(payload);
}

/**
 * Send a plain-text response. Used for 404s.
 */
function sendText(res, status, text) {
  res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' });
  res.end(text);
}

/**
 * Run the HTTP server. Resolves with a `close()` function that gracefully
 * shuts the server down. The server is bound to `opts.host`:`opts.port`.
 *
 * @param {Object} [opts]
 * @param {number} [opts.port=8080]
 * @param {string} [opts.host='127.0.0.1']
 * @param {Object} [opts.router] — pre-built router (defaults to buildDefaultRouter())
 * @param {Object} [opts.judgeClient] — pre-built INDEPENDENT judge client
 *   (defaults to buildDefaultJudgeClient()). null = no judge configured, so
 *   the producer's client is the judge and the pair record says so.
 * @param {Function} [opts.coordinateFn] — override the coordinate function (used in tests)
 * @param {boolean} [opts.disableLoraReloader=false] — skip wiring the
 *   lora-reloader on startup. Used by tests so the reloader's poll
 *   interval doesn't keep the test process alive.
 * @returns {Promise<{server: http.Server, port: number, host: string, close: () => Promise<void>, loraReloader: object|null}>}
 */
export async function startServer(opts = {}) {
  const host = opts.host ?? config.coordinator.host;
  // `opts.port === 0` is a valid request (OS picks a free port) — use ??
  // not || so the fallback doesn't kick in for the zero value.
  const port = opts.port ?? config.coordinator.port;
  const router = opts.router || (await buildDefaultRouter(opts.routerOpts || {}));
  // The INDEPENDENT judge client (kanban t_89720a07). It is a DIRECT
  // client, never a router: a router could fall back to the producer's
  // backend, and a silent fallback to the candidate's family reintroduces
  // the defect this card exists to remove. When it is null the producer's
  // client is the judge, and the pair record records that fact.
  const judgeClient = opts.judgeClient !== undefined
    ? opts.judgeClient
    : await buildDefaultJudgeClient(opts.judgeClientOpts || {});
  const coordinateFn = opts.coordinateFn || coordinate;

  const server = http.createServer(async (req, res) => {
    // Per-request id for log correlation.
    // SC-HIGH-002 : accept client-supplied
    // x-request-id ONLY if it parses as a UUID v4 — otherwise generate
    // a fresh one. Prevents log poisoning via header injection (e.g.
    // '\n[FAKE] admin action' landing in aware_conversations.request_id
    // and structured log lines).
    const headerId = req.headers['x-request-id'];
    const requestId = isValidUuidV4(headerId) ? headerId : randomUUID();
    res.setHeader('x-request-id', requestId);
    try {
      // SEC-002: auth gate.
      // Public routes (/health, /version) skip the check so orchestrators
      // can probe liveness. /coordinate + /budget/status require
      // `Authorization: Bearer <AWARE_COORDINATOR_TOKEN>` matching
      // config.coordinator.authToken (constant-time compare).
      const routeKey = `${req.method} ${req.url}`;
      if (!PUBLIC_ROUTES.has(routeKey) && !isAuthorizedCoordinatorRequest(req)) {
        // Generic 401 — don't leak whether the token was malformed,
        // missing, or wrong. Body shape matches the existing
        // error envelope (request_id for log correlation).
        return sendJson(res, 401, {
          error: 'unauthorized',
          kind: 'auth',
          request_id: requestId,
        });
      }
      // ADR-094 section 3 item 1: the ACS intervention surface, delegated
      // INSIDE the gated branch -- after the coordinator's bearer check,
      // never before it and never on a separate listener. Section 2.8
      // MEASURED that delegating before the gate (or on its own listener)
      // answers an unauthenticated POST /api/acs/evaluate with 200 on a
      // port published as 0.0.0.0:18081.
      if (req.url.startsWith('/api/acs')) {
        // The delegated surface reports the coordinator's request id, so
        // hand it down rather than letting it mint a second one.
        req.headers['x-request-id'] = requestId;
        return await handleAcsRequest(req, res);
      }
      // SC-MOD-001: rate limit /coordinate only (skip /health,
      // /version, /budget/status — those are cheap liveness/introspection
      // probes that orchestrators may poll). Keyed by token-fingerprint
      // (auth on) or client IP (auth off, e.g. local-dev). Standard
      // X-RateLimit-* headers surface the budget for callers that care.
      if (req.method === 'POST' && req.url === '/coordinate') {
        const rl = checkRateLimit(req);
        res.setHeader('X-RateLimit-Limit', String(config.coordinator.rateLimitMax));
        res.setHeader('X-RateLimit-Remaining', String(rl.remaining));
        res.setHeader('X-RateLimit-Reset', String(Math.ceil(rl.resetMs / 1000)));
        if (!rl.allowed) {
          res.setHeader('Retry-After', String(Math.ceil(rl.resetMs / 1000)));
          return sendJson(res, 429, {
            error: 'rate limit exceeded',
            kind: 'rate_limited',
            limit: config.coordinator.rateLimitMax,
            window_ms: config.coordinator.rateLimitWindowMs,
            retry_after_ms: rl.resetMs,
            request_id: requestId,
          });
        }
      }
      // Routing
      if (req.method === 'GET' && req.url === '/health') {
        return handleHealth(req, res, router, requestId);
      }
      if (req.method === 'GET' && req.url === '/version') {
        return sendJson(res, 200, {
          version: COORDINATOR_VERSION,
          build_phase: COORDINATOR_BUILD_PHASE,
          kill_switch: isKilled(),
          request_id: requestId,
        });
      }
      if (req.method === 'GET' && req.url === '/budget/status') {
        return await handleBudgetStatus(req, res, requestId);
      }
      if (req.method === 'POST' && req.url === '/coordinate') {
        return await handleCoordinate(req, res, router, coordinateFn, requestId, judgeClient);
      }
      // 2026-11-10 (scribe): the audit-chain write endpoint. The gateway
      // mounts the audit volume READ-ONLY, so it cannot write to the
      // chain itself — POST /api/audit/log there failed with EROFS. The
      // coordinator mounts the same volume read-write, so the gateway
      // proxies the write here. This is the only place the chain is
      // written from an API path.
      if (req.method === 'POST' && req.url === '/api/audit/log') {
        return await handleAuditLog(req, res, requestId);
      }
      return sendJson(res, 404, { error: 'not found', kind: 'request', request_id: requestId });
    } catch (err) {
      // Internal error envelope
      const status = err.statusCode && Number.isInteger(err.statusCode) ? err.statusCode : 500;
      const body = {
        error: err.message || 'internal error',
        kind: status === 500 ? 'internal' : 'request',
        request_id: requestId,
      };
      return sendJson(res, status, body);
    }
  });

  // v2026-07-12 fix raised serverTimeout from 0 (Node default) to 35s. The
  // HTTP server previously had no socket-level timeout, so a request that
  // hung downstream (e.g. Ollama inference stuck at GPU) would keep the
  // socket open forever, exhausting the server's max-open-sockets and
  // producing `kind=unreachable` floods at the gateway plugin layer.
  //
  // 2026-07-13 bump (kanban t_588d8b89): 35s -> 60s. Default-mode (K=4,
  // standard) /coordinate calls measure ~29.4s end-to-end with tail
  // variance that occasionally crossed the 35s ceiling and was closed at
  // the socket, surfacing as `kind=unreachable`. 60s = outer hook
  // timeout (30000ms) + inner fetch budget (28000ms) + ~2s of socket-
  // idle tail, with comfortable headroom for the p99 of the slow path.
  // Anything beyond that is a genuinely hung request we want to abort at
  // the socket.
  //
  // 2026-11-09 fix (AWARE bring-up): the 60s socket timeout was SHORTER
  // than the request-level T0 timeout (config.coordinator.requestTimeoutMs,
  // default 120_000). A standard /coordinate call measures ~58s, so any
  // request that ran past 60s had its socket destroyed by Node before the
  // T0 race could fire. The client saw the connection close with NO
  // response at all (RemoteDisconnected) instead of the intended 504
  // timeout envelope - a request that was working, not a hung one.
  //
  // The socket timeout must therefore be LONGER than the request timeout,
  // so the T0 race gets the chance to return a proper 504. The request
  // timeout plus a small tail covers the socket-idle window between the
  // response being written and the connection being closed.
  //
  // Note: must be set as a property on the server instance, not via the
  // createServer options object — verified 2026-07-12 that the options
  // variant is silently ignored (server.timeout stays 0).
  server.timeout = config.coordinator.requestTimeoutMs + 10_000;

  // Listen on the requested port; resolve when ready.
  await new Promise((resolve, reject) => {
    const onError = (err) => reject(err);
    server.once('error', onError);
    server.listen(port, host, () => {
      server.off('error', onError);
      resolve();
    });
  });

  // Bug #15 (2026-06-13): the lora-reloader module was previously
  // exported from coordinator/index.js but never invoked from the
  // server's startup path. The reloader is the thing that watches
  // the trainer's active-weights symlink and tells Ollama to
  // /api/create with the new adapter. Without it, a successful
  // training run never produces an inference-usable LoRA on the
  // gateway.
  //
  // Wire it up here, gated on config.coordinator.loraReloaderEnabled
  // (default true). The reloader's start() begins polling on a
  // timer; the close() returned below stops it on shutdown.
  //
  // Tests can opt out via `opts.disableLoraReloader` (the
  // reloader would otherwise keep the test process alive on its
  // 5-second poll interval). The OLLAMA_URL-missing case below
  // is the dev-env fallback for when the reloader is wanted but
  // the env var isn't set.
  //
  // Note: this fix only wires the reloader into the coordinator
  // process. Bug #14 (the trainer's symlink swap targets a Modal
  // Volume path the host can't see) is a separate, architectural
  // issue and is documented in redacted-internal-doc. With bug #14 still open,
  // the reloader will poll forever and never see a target change —
  // which is the correct, safe behavior: the gateway stays on the
  // base model instead of serving a broken LoRA. Once #14 is
  // fixed, this wiring becomes the load-bearing piece that
  // actually delivers a trained LoRA to the gateway.
  const loraReloaderEnabled = config.coordinator.loraReloaderEnabled;
  let loraReloader = null;
  if (loraReloaderEnabled && !opts.disableLoraReloader) {
    // The actual opt-out is AWARE_LORA_RELOADER_ENABLED=false.
    // config.model.ollamaUrl always falls back to a default via
    // str() so we don't need a defensive empty-URL guard here.
    const ollamaUrl = config.model?.ollamaUrl;
    loraReloader = makeLoraReloader({
      weightsDir: config.trainer.weightsDir,
      ollamaUrl,
      modelName: config.coordinator.loraReloaderModelName,
      baseModel: config.trainer.baseModel,
      pollIntervalMs: config.coordinator.loraReloaderPollIntervalMs,
      reloadTimeoutMs: config.coordinator.loraReloaderTimeoutMs,
      logger: {
        info: (...a) => console.log('[aware-coordinator:lora]', ...a),
        warn: (...a) => console.warn('[aware-coordinator:lora]', ...a),
        error: (...a) => console.error('[aware-coordinator:lora]', ...a),
        debug: () => {},
      },
    });
    loraReloader.start();
  }

  const actualPort = server.address().port;

  const close = async () => {
    // F-003: stop the reloader BEFORE closing the server. The
    // previous version ran loraReloader.stop() fire-and-forget and
    // server.close() synchronously, which could leave a half-
    // completed Ollama POST in flight when the process tears down.
    if (loraReloader) {
      try {
        await loraReloader.stop();
      } catch (e) {
        // eslint-disable-next-line no-console
        console.warn(`[aware-coordinator] lora-reloader.stop() failed during close: ${e?.message || e}`);
      }
      loraReloader = null;
    }
    return await new Promise((resolve) => server.close(() => resolve()));
  };

  return { server, port: actualPort, host, close, loraReloader };
}

/**
 * GET /budget/status — read-only budget watchdog status.
 *
 * Returns the current rolling-window spend, the configured soft/hard
 * limits, the tier (ok | soft | hard), and the projected reset time.
 * Read-only; never mutates anything.
 */
async function handleBudgetStatus(req, res, requestId) {
  let status;
  try {
    status = await getBudgetStatus();
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('[aware-coordinator] getBudgetStatus threw:', err.message);
    return sendJson(res, 500, {
      error: 'budget status query failed',
      kind: 'internal',
      request_id: requestId,
    });
  }
  return sendJson(res, 200, { ...status, request_id: requestId });
}

/**
 * GET /health — router health snapshot.
 * - 200 if at least one backend is healthy (or if the router has no health probes)
 * - 503 if all backends are unhealthy
 * - 500 if the router itself throws (degraded but server stays up)
 */
async function handleHealth(req, res, router, requestId) {
  let snapshot;
  try {
    snapshot = await router.health();
  } catch (err) {
    return sendJson(res, 500, {
      status: 'degraded',
      error: err.message || 'router health() threw',
      kind: 'internal',
      request_id: requestId,
    });
  }
  // The router's health() returns { mode, ok, at, clients: { [name]: { ok, cached, at } } }.
  // The legacy `backends` field is also accepted for back-compat.
  const entries = snapshot.clients || snapshot.backends || {};
  const backends = Object.entries(entries).map(([name, info]) => ({
    name,
    healthy: !!info.ok,
    cached: !!info.cached,
    checked_at: info.at || snapshot.at || new Date().toISOString(),
  }));
  const allDown = backends.length > 0 && backends.every((b) => !b.healthy);
  const status = allDown ? 503 : 200;
  return sendJson(res, status, {
    status: allDown ? 'down' : 'ok',
    mode: snapshot.mode,
    backends,
    kill_switch: isKilled(),
    checked_at: snapshot.at || new Date().toISOString(),
    request_id: requestId,
  });
}

/**
 * POST /coordinate — run rl-pipeline on a problem.
 *
 * Request body: { problem: string, task_type?: string, K?: number, context?: object, sessionId?: string, agentId?: string, timeout_ms?: number, cost_cap_usd?: number }
 *
 * Response shape (success):  200 with the coordinate() result envelope
 * Response shape (failure):  400 / 402 / 503 / 504 / 500 with the error envelope
 *
 * The coordinator returns `{ok: false, error: {type, message}}` on failure (does not throw).
 * We map `error.type` to HTTP status:
 *   - 'invalid_input'         → 400
 *   - 'upstream_rate_limited' → 503 (NEW: 429 after retries exhausted — t_22a34f6d)
 *   - 'upstream_error'        → 503 (the upstream model API failed non-429)
 *   - 'internal_error'        → 500
 * A thrown error is treated as 500 unless the message matches a known pattern.
 *
 * T0-T4 enforcement:
 *   - T4 kill-switch: 503 immediately, no work done
 *   - T0 timeout:    Promise.race against REQUEST_TIMEOUT_MS (or body.timeout_ms); 504 on timeout
 *   - T2 cost-cap:   per-request USD ceiling (default REQUEST_COST_CAP_USD); 402 on overrun
 */
/**
 * POST /api/audit/log — append a decision record to the audit chain.
 *
 * The gateway proxies to this because it mounts the audit volume
 * read-only. Writes are best-effort: a failure here must not take the
 * coordinator down, and the response says so explicitly.
 */
/**
 * Record a FAILED /coordinate attempt on the audit chain.
 *
 * 2026-11-10 (scribe): the chain previously recorded only successes.
 * logDecisionFireAndCodert was reached only on the success path, so the
 * timeout, backend-error, cost-cap and ok=false branches all returned
 * before any audit write. The chain could prove what the system DID, but
 * not what the system REFUSED to do - and a chain that omits failures is
 * not evidence of completeness.
 *
 * This writes the same record shape as the success path, with
 * outcome.success = false and a populated errorMessage, so a verifier can
 * enumerate terminal outcomes (success AND failure).
 */
/**
 * Total the cost a coordinate call actually incurred.
 *
 * The coordinate envelope reports cost in several shapes depending on
 * which layers ran:
 *   - `cost`                -> {attempts_usd, refinement_usd, judge_usd}
 *   - `attempts[].prm_meta.cost_usd` -> per-attempt cost
 *   - `cost_usd`            -> a flat total, when present
 *
 * Returns null when the envelope reports no cost at all, so the caller
 * can distinguish "cost unknown" from "cost within cap".
 *
 * @param {Object} result - the coordinate result envelope
 * @returns {number|null}
 */
function resolveResultCostUsd(result) {
  if (!result || typeof result !== 'object') return null;

  // Prefer the `cost` object when present: it is the envelope's own
  // accounting (attempts_usd + refinement_usd + judge_usd). Do NOT also
  // sum attempts[].prm_meta.cost_usd in that case — those are the same
  // provider spend the object already totals, so adding both would
  // double-count and could trip a cap that was not actually exceeded.
  if (result.cost && typeof result.cost === 'object') {
    const parts = [];
    for (const v of Object.values(result.cost)) {
      const n = Number(v);
      if (Number.isFinite(n)) parts.push(n);
    }
    if (parts.length > 0) return parts.reduce((s, n) => s + n, 0);
  }

  // No cost object: fall back to the per-attempt costs.
  if (Array.isArray(result.attempts)) {
    const parts = [];
    for (const a of result.attempts) {
      const n = Number(a?.prm_meta?.cost_usd);
      if (Number.isFinite(n)) parts.push(n);
    }
    if (parts.length > 0) return parts.reduce((s, n) => s + n, 0);
  }

  // Finally, a flat total if the envelope carries one.
  const flat = Number(result.cost_usd);
  if (Number.isFinite(flat)) return flat;

  return null;
}

function logFailedDecision({ decisionId, failureKind, errorMessage, latencyMs, body, costUsd }) {
  logDecisionFireAndCodert({
    decisionId,
    parentDecisionId: null,
    timestamp: new Date().toISOString(),
    actor: { agentId: (body && body.agentId) || 'unknown', trustScore: 1.0 },
    action: {
      type: 'coordinate',
      target: 'aware-coordinator',
      reason: task_type_reason(body && body.task_type),
    },
    context: {
      taskType: (body && body.task_type) || 'standard',
      K: (body && body.K) || null,
      sessionId: (body && body.sessionId) || null,
    },
    outcome: {
      success: false,
      latencyMs,
      errorMessage: errorMessage || failureKind || 'coordinate failed',
      failureKind: failureKind || 'internal',
      costUsd: costUsd ?? null,
    },
  });
}

async function handleAuditLog(req, res, requestId) {
  try {
    const { logDecision } = getDecisionLogger();
    const decision = req.body || {};
    if (!decision.decisionId) {
      decision.decisionId = requestId;
    }
    const hash = await logDecision(decision);
    return sendJson(res, 201, { success: true, decisionId: decision.decisionId, hash });
  } catch (err) {
    console.error('[aware-coordinator] audit log write failed:', err.message);
    return sendJson(res, 500, {
      success: false,
      error: err.message,
      kind: 'audit',
      request_id: requestId,
    });
  }
}

async function handleCoordinate(req, res, router, coordinateFn, requestId, judgeClient) {
  const startMs = Date.now();
  const log = (extra) => logConversationFireAndCodert({
    requestId,
    problem: extra && extra.problem,
    taskType: extra && extra.taskType,
    k: extra && extra.k,
    sessionId: extra && extra.sessionId,
    agentId: extra && extra.agentId,
    result: extra && extra.result,
    durationMs: Date.now() - startMs,
    errorKind: extra && extra.errorKind,
    errorMessage: extra && extra.errorMessage,
  });

  if (isKilled()) {
    log({ errorKind: 'killed', errorMessage: 'kill-switch is engaged' });
    return sendJson(res, 503, {
      error: 'kill-switch is engaged (AWARE_KILL_SWITCH=1)',
      kind: 'killed',
      request_id: requestId,
    });
  }

  // Phase 2.3 — Budget watchdog: read rolling-window spend BEFORE
  // doing work. Hard tier → 402. Soft tier → proceed + warn header.
  // On watchdog failure: log + fail-open (tier=ok). Never break the path.
  let budget;
  try {
    budget = await checkBudget();
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('[aware-coordinator] checkBudget threw, failing open:', err.message);
    budget = { ok: true, tier: 'ok', spendUsd: 0 };
  }
  res.setHeader('x-budget-tier', budget.tier);
  if (budget.tier === 'hard') {
    log({ errorKind: 'budget_exhausted', errorMessage: `rolling-window spend $${budget.spendUsd} >= hard limit $${budget.hardLimitUsd}` });
    return sendJson(res, 402, {
      error: 'budget exhausted — rolling-window spend has reached the hard limit',
      kind: 'budget_exhausted',
      spend_usd: budget.spendUsd,
      soft_limit_usd: budget.softLimitUsd,
      hard_limit_usd: budget.hardLimitUsd,
      window_days: budget.windowDays,
      resets_at: budget.resetsAt,
      request_id: requestId,
    });
  }

  let raw;
  try {
    raw = await readBody(req);
  } catch (err) {
    log({ errorKind: 'request', errorMessage: err.message });
    return sendJson(res, err.statusCode || 400, { error: err.message, kind: 'request', request_id: requestId });
  }

  let body;
  try {
    body = raw.length === 0 ? {} : JSON.parse(raw);
  } catch (err) {
    log({ errorKind: 'request', errorMessage: 'invalid JSON in request body' });
    return sendJson(res, 400, { error: 'invalid JSON in request body', kind: 'request', request_id: requestId });
  }

  if (typeof body.problem !== 'string' || body.problem.length === 0) {
    log({ problem: body.problem, errorKind: 'request', errorMessage: '`problem` is required and must be a non-empty string' });
    return sendJson(res, 400, {
      error: '`problem` is required and must be a non-empty string',
      kind: 'request',
      request_id: requestId,
    });
  }
  if (body.problem.length > 100_000) {
    log({ problem: body.problem, errorKind: 'request', errorMessage: '`problem` exceeds 100,000 chars' });
    return sendJson(res, 413, { error: '`problem` exceeds 100,000 chars', kind: 'request', request_id: requestId });
  }

  // Per-request T0/T2 limits (defaults from env)
  const timeoutMs = clampMs(body.timeout_ms, config.coordinator.requestTimeoutMs, 100, 600_000);
  const costCapUsd = clampNumber(body.cost_cap_usd, config.coordinator.requestCostCapUsd, 0, 1000);

  // Phase 1 passthrough (ADR (internal)): `pluginConfig` is the per-call
  // plugin-local config from the OC shim. It's a free-form object
  // — the coordinator validates it in `coordinate()` and uses it
  // for K resolution. Unknown keys are silently dropped; bad
  // shapes are logged on the envelope but don't break the call.
  const pluginConfig = body.pluginConfig;

  // T0: race the work against a wall-clock deadline
  let result;
  try {
    result = await raceWithTimeout(
      coordinateFn({
        problem: body.problem,
        task_type: body.task_type,
        K: body.K,
        context: { ...(body.context || {}), cost_cap_usd: costCapUsd },
        sessionId: body.sessionId,
        agentId: body.agentId,
        // The HTTP layer is the wiring point: the router lives at the
        // service surface, and we pass the router itself as the
        // rl-pipeline-compatible client. rl-pipeline expects a client
        // *object* with a `generate(prompt, opts)` method, and that's
        // exactly what `router` is. By passing the router here we get
        // the 3-tier fallback (the provider → Ollama) for free, and tests
        // can still override `coordinateFn` to bypass the router.
        client: router,
        // The INDEPENDENT judge client (kanban t_89720a07). Passed
        // alongside the producer's router so every judge call is served
        // by the judge, never by the candidate's own client.
        judgeClient,
        // ADR (internal) pluginConfig passthrough. The coordinator validates
        // and uses this; we pass it through unchanged so the
        // validator is the single source of truth for the shape.
        pluginConfig,
      }),
      timeoutMs,
    );
  } catch (err) {
    if (isTimeoutError(err)) {
      log({ problem: body.problem, taskType: body.task_type, k: body.K, sessionId: body.sessionId, agentId: body.agentId, errorKind: 'timeout', errorMessage: `request exceeded ${timeoutMs}ms timeout` });
    logFailedDecision({
      decisionId: requestId,
      failureKind: 'timeout',
      errorMessage: `request exceeded ${timeoutMs}ms timeout`,
      latencyMs: Date.now() - startMs,
      body,
    });
      return sendJson(res, 504, {
        error: `request exceeded ${timeoutMs}ms timeout`,
        kind: 'timeout',
        request_id: requestId,
      });
    }
    const message = err && err.message ? err.message : 'coordinate failed';
    const isBackend = /all .* backends failed|no healthy backends|cannot generate/i.test(message);
    const kind = isBackend ? 'backend' : 'internal';
    log({ problem: body.problem, taskType: body.task_type, k: body.K, sessionId: body.sessionId, agentId: body.agentId, errorKind: kind, errorMessage: message });
    logFailedDecision({
      decisionId: requestId,
      failureKind: kind,
      errorMessage: message,
      latencyMs: Date.now() - startMs,
      body,
    });
    return sendJson(res, isBackend ? 503 : 500, { error: message, kind, request_id: requestId });
  }

  // T2: cost-cap check — coordinate() should have honored it via context.cost_cap_usd,
  // but if a backend doesn't report cost, the result envelope can't enforce it. We surface
  // a 402 if the result reports a cost_usd that exceeds the cap.
  //
  // 2026-11-10 (scribe): the check read `result.cost_usd`, but the
  // coordinate envelope does not carry that field. It carries `cost` as an
  // object — {attempts_usd, refinement_usd, judge_usd} — and the per-attempt
  // cost under attempts[].prm_meta.cost_usd. So `result.cost_usd` was
  // always undefined, the comparison was always false, and the cost-cap
  // branch was UNREACHABLE: a request with cost_cap_usd=0.000001 still
  // succeeded and spent ~$0.003. The cap was documented but not enforced.
  //
  // resolveResultCostUsd() totals every cost the envelope reports, so the
  // cap is checked against what the call actually cost.
  const resultCostUsd = resolveResultCostUsd(result);
  if (resultCostUsd != null && resultCostUsd > costCapUsd) {
    log({ problem: body.problem, taskType: body.task_type, k: body.K, sessionId: body.sessionId, agentId: body.agentId, result, errorKind: 'cost_cap', errorMessage: `cost_usd ${resultCostUsd} exceeded cap ${costCapUsd}` });
    logFailedDecision({
      decisionId: requestId,
      failureKind: 'cost_cap',
      errorMessage: `cost_usd ${resultCostUsd} exceeded cap ${costCapUsd}`,
      latencyMs: Date.now() - startMs,
      body,
      costUsd: resultCostUsd,
    });
    return sendJson(res, 402, {
      error: `cost_usd ${resultCostUsd} exceeded cap ${costCapUsd}`,
      kind: 'cost_cap',
      cost_usd: resultCostUsd,
      cost_cap_usd: costCapUsd,
      request_id: requestId,
    });
  }

  // Normal envelope path
  if (result && result.ok === false) {
    const errType = (result.error && result.error.type) || 'internal_error';
    const errMessage = (result.error && result.error.message) || 'coordinate failed';
    log({ problem: body.problem, taskType: body.task_type, k: body.K, sessionId: body.sessionId, agentId: body.agentId, result, errorKind: errType, errorMessage: errMessage });
    logFailedDecision({
      decisionId: requestId,
      failureKind: errType,
      errorMessage: errMessage,
      latencyMs: Date.now() - startMs,
      body,
      costUsd: result.cost_usd ?? null,
    });
    const status = errType === 'invalid_input' ? 400
                 : errType === 'upstream_rate_limited' ? 503
                 : errType === 'upstream_error' ? 503
                 : 500;
    return sendJson(res, status, { error: errMessage, kind: errType, request_id: requestId });
  }

  // Success path
  log({ problem: body.problem, taskType: body.task_type, k: body.K, sessionId: body.sessionId, agentId: body.agentId, result });

  // C-step finding #16: append to the hash-chained audit chain so the
  // gateway's audit HTTP API surfaces real decisions. Fire-and-forget
  // so the audit write never blocks the response. The chain record
  // captures the decision metadata (actor, action, outcome) but NOT the
  // full prompt text — the prompt is already in db/logger.js
  // (aware_conversations); the chain is the audit-trail summary.
  logDecisionFireAndCodert({
    decisionId: requestId,
    parentDecisionId: null,  // root of a chain per request; future cross-request linking is out of scope
    timestamp: new Date().toISOString(),
    actor: {
      agentId: body.agentId || 'unknown',
      trustScore: 1.0,
    },
    action: {
      type: 'coordinate',
      target: 'aware-coordinator',
      reason: task_type_reason(body.task_type),
    },
    context: {
      taskType: body.task_type || 'standard',
      K: body.K || null,
      sessionId: body.sessionId || null,
    },
    outcome: {
      success: !!(result && result.ok !== false),
      latencyMs: Date.now() - startMs,
      errorMessage: result && result.ok === false ? (result.error && result.error.message) || 'coordinate returned ok=false' : null,
      // Additive audit fields for upstream 429 retry visibility (t_22a34f6d).
      // The hash chain re-hashes the row so additive keys are safe; existing
      // readers ignore unknown keys. `retriesExhausted` only true when this
      // call surfaced a fresh `upstream_rate_limited` — earlier transient
      // 429s that recovered within the retry budget do NOT set it.
      retriedAttempts: (result && typeof result.retried_attempts_total === 'number') ? result.retried_attempts_total : 0,
      retriesExhausted: !!(result && result.ok === false && result.error && result.error.type === 'upstream_rate_limited'),
    },
  });

  return sendJson(res, 200, { ...(result || {}), request_id: requestId });
}

function task_type_reason(task_type) {
  switch (task_type) {
    case 'standard': return 'standard reasoning task';
    case 'compliance': return 'compliance reasoning task';
    case 'analysis': return 'analysis task';
    default: return `${task_type || 'standard'} reasoning task`;
  }
}

/**
 * Race a promise against a timeout. Rejects with a TimeoutError on expiry.
 * Does not cancel the underlying promise (Node fetch has its own AbortController,
 * but rl_pipeline doesn't expose one). The abandoned promise will still settle
 * and may emit a result — the caller is responsible for the resource lifetime.
 */
function raceWithTimeout(promise, ms) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(makeTimeoutError(ms)), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

function makeTimeoutError(ms) {
  const err = new Error(`timeout after ${ms}ms`);
  err.code = 'AWARE_TIMEOUT';
  return err;
}

function isTimeoutError(err) {
  return err && (err.code === 'AWARE_TIMEOUT' || /timeout/i.test(err.message || ''));
}

function clampMs(value, fallback, min, max) {
  if (value == null) return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function clampNumber(value, fallback, min, max) {
  if (value == null) return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

// Allow direct execution: `node src/coordinator/http-server.js`
const isMain = import.meta.url === `file://${process.argv[1]}`;
if (isMain) {
  startServer()
    .then(({ port, host }) => {
      // eslint-disable-next-line no-console
      console.log(`[aware-coordinator] listening on http://${host}:${port} (${COORDINATOR_VERSION})`);
    })
    .catch((err) => {
      // eslint-disable-next-line no-console
      console.error('[aware-coordinator] failed to start:', err);
      process.exit(1);
    });
}
