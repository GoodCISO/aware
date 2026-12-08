// SPDX-License-Identifier: Apache-2.0
// src/policies/credential-classifier.js
//
// CREDENTIAL-CLASSIFIER PLACEHOLDER
// =================================
//
// This file is a placeholder that exists ONLY to unblock the coordinator
// shell (`src/coordinator/index.js`) which re-exports the credential
// classifier's public surface (`classify`, `redact`, `buildDecisionRecord`,
// `CLASSIFIER_VERSION`) per APTS-MR-019 / ADR-049 §5.
//
// Per the original coder run's commit message (ef4730e) and the
// coordinator `tool-observation-proxy.js` at line 525, the real
// implementation is owned by a separate kanban card and was not
// landed alongside the MCP adapter work. Until that card ships:
//
//   - The stub functions return identity-shaped values (no-op classify,
//     pass-through redact, no-op buildDecisionRecord, version
//     "0.0.0-stub"). The coordinator shell can be imported without
//     triggering `ERR_MODULE_NOT_FOUND` for downstream tooling (tests,
//     MCP adapter wiring, the rebrand + AST10 features that import
//     from src/coordinator/index.js).
//   - The stub is clearly marked (see CLASSIFIER_VERSION) so any tool
//     that ingests classifier output can detect the placeholder state.
//   - When the real credential-classifier lands, this file should be
//     REPLACED (not patched) — the public-API contract is fixed by
//     tool-observation-proxy.js line 525 (`require('./credential-classifier').CLASSIFIER_VERSION`).
//
// This stub is local to the MCP adapter wiring work; it does NOT
// belong in any production release. The companion comment on the MCP
// adapter card (t_cc0b54c2) surfaces this as a follow-up.

'use strict';

// NOTE: this module is consumed BOTH ways, and must satisfy both:
//
//   - the ESM coordinator at src/coordinator/index.js, which imports the
//     named exports `classify`, `redact`, `buildDecisionRecord` and
//     `CLASSIFIER_VERSION`;
//   - the CJS observation proxy at src/policies/tool-observation-proxy.js,
//     which does `require('./credential-classifier')`.
//
// It used to be written in ESM `export` syntax to serve the first path.
// That broke the second one once src/policies was scoped CommonJS (see
// src/policies/package.json): under a CommonJS scope, ESM syntax is a
// parse error, and under the coordinator image's `{"type":"module"}`
// runtime package.json, ESM syntax made the CJS `require()` return an
// EMPTY namespace.
//
// The dual-load form is CommonJS with named exports written so that Node's
// cjs-module-lexer can SEE them: `exports.NAME = ...` assignments (not only
// a `module.exports = {...}` object), because the lexer cannot statically
// read names out of an object literal. Measured: the ESM named import of
// this file resolves, and `require()` of it returns the same four names.

const CLASSIFIER_VERSION = '0.0.0-stub';

/**
 * Classify a tool-output payload for credential-bearing content.
 *
 * @param {*} _payload
 * @returns {{ classifications: Array<{ kind: string, span: [number, number] }>, version: string }}
 */
function classify(_payload) {
  return { classifications: [], version: CLASSIFIER_VERSION };
}

/**
 * Redact credential-bearing spans from a payload. Pass-through in the
 * stub.
 *
 * @param {*} payload
 * @returns {*}
 */
function redact(payload) {
  return payload;
}

/**
 * Build a DecisionRecord for a classifier finding. No-op in the stub.
 *
 * @param {Object} _finding
 * @param {Object} _actor
 * @returns {Object|null}
 */
function buildDecisionRecord(_finding, _actor) {
  return null;
}
// Named exports, written as `exports.NAME = ...` so Node's cjs-module-lexer
// can detect them. That is what lets the ESM coordinator import them by
// name from this CommonJS file.
//
// The `module.exports = { ... }` object form is NOT enough on its own: the
// lexer cannot statically read names out of an object literal, so the ESM
// named import (`import { classify } from './credential-classifier.js'` in
// src/coordinator/index.js) would not resolve. Measured: the
// `exports.NAME = ...` form yields the four names to BOTH load paths.
exports.CLASSIFIER_VERSION = CLASSIFIER_VERSION;
exports.classify = classify;
exports.redact = redact;
exports.buildDecisionRecord = buildDecisionRecord;
