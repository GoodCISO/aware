// SPDX-License-Identifier: Apache-2.0
// test/unit/policies/tool-audit-logger-sink.test.js
//
// ADR-094 §2.7 / §3 item 6 — the tool-observation log sink.
//
// THE DEFECT
// ----------
// `src/policies/tool-audit-logger.js` hardcoded its sink to
// `/aware/logs/audit`. That path exists in NO deployed container and
// cannot be created there: the containers run as the non-root `aware`
// user and `/` is not writable. `ensureLogDir()` swallowed the failure
// and `flush()` swallowed the follow-on open failure, so the coordinator
// printed `[AUDIT] TOOL_OBSERVATION: {...}` to stdout for records that
// were NEVER written — a receipt for a record that did not exist.
//
// WHAT THESE TESTS PIN
// --------------------
//   (1) The sink is CONFIGURABLE: `AWARE_TOOL_LOG_DIR` wins over the
//       default, and `config.logDir` wins over the env var.
//   (2) The default is under a WRITABLE root (`/data/...`), not
//       `/aware/...`.
//   (3) A writable sink actually receives the observation record — the
//       POSITIVE probe (the file exists and is non-empty).
//   (4) An UNWRITABLE sink still emits "Failed to create audit log
//       directory" — the NEGATIVE CONTROL. Without it, the positive
//       probe could be a vacuous green that proves nothing.
//   (5) The negative control is not satisfied by the old bug: an
//       unwritable path must produce the message even when the
//       directory EXISTS but is not writable (the existsSync-only check
//       would have passed it silently).
//
// NOTE ON TEST 4/5 AND ROOT: a test running as root can write to a
// chmod-555 directory, which would make the negative control vacuous.
// The tests therefore skip the permission-based negative control when
// `process.getuid() === 0` and use an impossible path instead — a path
// whose parent is a FILE, so `mkdir` fails with ENOTDIR for every user
// including root.

'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  ToolAuditLogger,
  resolveLogDir,
  DEFAULT_LOG_DIR,
  LOG_DIR_ENV
} = require('../../../src/policies/tool-audit-logger');

function tempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

/**
 * Capture console.error while `fn` runs.
 *
 * The failure the negative control looks for is reported through
 * `console.error`, so the control has to read the SAME channel the
 * operator reads — otherwise it would be asserting against a channel
 * the operator never sees.
 */
function captureConsoleError(fn) {
  const original = console.error;
  const lines = [];
  console.error = (...args) => { lines.push(args.join(' ')); };
  try {
    fn();
  } finally {
    console.error = original;
  }
  return lines;
}

test('the default sink is under a writable root, not /aware', () => {
  assert.match(DEFAULT_LOG_DIR, /^\/data\//,
    'the default sink must live under /data, which every AWARE image creates and chowns to the `aware` user');
  assert.ok(!DEFAULT_LOG_DIR.startsWith('/aware/'),
    'the default sink must not be under /aware, which does not exist in the deployed containers');
});

test('AWARE_TOOL_LOG_DIR overrides the default sink', () => {
  const dir = tempDir('aware-tool-log-env-');
  const previous = process.env[LOG_DIR_ENV];
  process.env[LOG_DIR_ENV] = dir;
  try {
    assert.equal(resolveLogDir({}), dir);
    assert.equal(resolveLogDir({ logDir: undefined }), dir);
    const logger = new ToolAuditLogger({ enableConsole: false });
    try {
      assert.equal(logger.logDir, dir);
    } finally {
      logger.stop();
    }
  } finally {
    if (previous === undefined) delete process.env[LOG_DIR_ENV];
    else process.env[LOG_DIR_ENV] = previous;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('an explicit config.logDir wins over the env var', () => {
  const envDir = tempDir('aware-tool-log-env-');
  const cfgDir = tempDir('aware-tool-log-cfg-');
  const previous = process.env[LOG_DIR_ENV];
  process.env[LOG_DIR_ENV] = envDir;
  try {
    assert.equal(resolveLogDir({ logDir: cfgDir }), cfgDir);
  } finally {
    if (previous === undefined) delete process.env[LOG_DIR_ENV];
    else process.env[LOG_DIR_ENV] = previous;
    fs.rmSync(envDir, { recursive: true, force: true });
    fs.rmSync(cfgDir, { recursive: true, force: true });
  }
});

test('a blank env var falls back to the default (not the cwd)', () => {
  const previous = process.env[LOG_DIR_ENV];
  process.env[LOG_DIR_ENV] = '   ';
  try {
    assert.equal(resolveLogDir({}), DEFAULT_LOG_DIR);
  } finally {
    if (previous === undefined) delete process.env[LOG_DIR_ENV];
    else process.env[LOG_DIR_ENV] = previous;
  }
});

test('POSITIVE: a writable sink receives the observation record', async () => {
  const dir = tempDir('aware-tool-log-pos-');
  const logger = new ToolAuditLogger({ logDir: dir, enableConsole: false });
  try {
    await logger.logToolObservation({
      agentId: 'agent-1',
      sessionId: 'sess-1',
      toolId: 'read:workspace',
      parameters: { path: '/tmp/x' },
      role: 'coder',
      timestamp: Date.now()
    });
    await logger.flush();

    const file = logger.getLogFilePath('observations');
    assert.ok(fs.existsSync(file), 'the observation log file must exist');
    const content = fs.readFileSync(file, 'utf-8');
    assert.ok(content.trim().length > 0, 'the observation log file must not be empty');
    const entry = JSON.parse(content.trim().split('\n')[0]);
    assert.equal(entry.event, 'TOOL_OBSERVATION');
    assert.equal(entry.toolId, 'read:workspace');
  } finally {
    logger.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('NEGATIVE CONTROL: an unwritable sink still reports the failure', async () => {
  // A path whose parent is a FILE: mkdir fails with ENOTDIR for every
  // user, including root, so the control is not vacuous under sudo.
  const root = tempDir('aware-tool-log-neg-');
  const blocker = path.join(root, 'not-a-dir');
  fs.writeFileSync(blocker, 'x');
  const badDir = path.join(blocker, 'audit');

  const errors = captureConsoleError(() => {
    const logger = new ToolAuditLogger({ logDir: badDir, enableConsole: false });
    logger.stop();
  });

  assert.ok(
    errors.some(l => l.includes('Failed to create audit log directory')),
    `the unwritable sink must still be reported; got: ${JSON.stringify(errors)}`
  );
  fs.rmSync(root, { recursive: true, force: true });
});

test('NEGATIVE CONTROL (permissions): an existing but unwritable dir is reported', async (t) => {
  if (typeof process.getuid === 'function' && process.getuid() === 0) {
    t.skip('running as root: a chmod-555 directory is still writable by root');
    return;
  }
  const root = tempDir('aware-tool-log-perm-');
  const dir = path.join(root, 'audit');
  fs.mkdirSync(dir);
  fs.chmodSync(dir, 0o555);
  try {
    const errors = captureConsoleError(() => {
      const logger = new ToolAuditLogger({ logDir: dir, enableConsole: false });
      logger.stop();
    });
    assert.ok(
      errors.some(l => l.includes('Failed to create audit log directory')),
      `an existing-but-unwritable directory must be reported, not treated as healthy; got: ${JSON.stringify(errors)}`
    );
  } finally {
    fs.chmodSync(dir, 0o755);
    fs.rmSync(root, { recursive: true, force: true });
  }
});
