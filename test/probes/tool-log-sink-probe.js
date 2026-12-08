// test/probes/tool-log-sink-probe.js
//
// ADR-094 §3 item 6 — the deployed-stack probe for the tool-observation
// log sink.
//
// WHAT IT PROVES
// --------------
// Run INSIDE a container built from the coordinator image, as the
// container's own runtime user (uid 100, `aware`):
//
//   POSITIVE      The default sink resolves to a WRITABLE path, the
//                 observation record is written to a file, the file is
//                 non-empty, and NO "Failed to create audit log
//                 directory" / "Failed to flush audit log" line appears.
//   NEGATIVE      Pointing AWARE_TOOL_LOG_DIR at an unwritable location
//                 DOES emit "Failed to create audit log directory" —
//                 i.e. the probe can still SEE the failure it claims to
//                 have fixed.
//
// The negative control is not optional. Without it the positive probe
// would be measuring nothing: a logger that never wrote anything and
// never complained would pass it.
//
// USAGE
//   node test/probes/tool-log-sink-probe.js
//
// EXIT CODES
//   0  both the positive and the negative probe behaved as required
//   1  at least one did not

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const {
  ToolAuditLogger,
  resolveLogDir,
  DEFAULT_LOG_DIR,
  LOG_DIR_ENV
} = require(process.env.AWARE_TOOL_LOGGER_PATH || '../../src/policies/tool-audit-logger');

const failures = [];
const notes = [];

function record(ok, message) {
  if (ok) {
    notes.push(`  PASS  ${message}`);
  } else {
    failures.push(message);
    notes.push(`  FAIL  ${message}`);
  }
}

/**
 * Run `fn` with console.error captured.
 *
 * @param {Function} fn - The function to run.
 * @returns {string[]} The captured lines.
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

async function main() {
  const uid = typeof process.getuid === 'function' ? process.getuid() : -1;
  notes.push(`running as uid=${uid}`);

  // ─── POSITIVE: the default sink ───────────────────────────────────
  const defaultDir = resolveLogDir({});
  record(
    defaultDir === DEFAULT_LOG_DIR,
    `the default sink resolves to ${DEFAULT_LOG_DIR} (got ${defaultDir})`
  );
  record(
    defaultDir.startsWith('/data/'),
    `the default sink is under a writable root (got ${defaultDir})`
  );

  const positiveErrors = [];
  const originalError = console.error;
  console.error = (...args) => { positiveErrors.push(args.join(' ')); originalError(...args); };

  const logger = new ToolAuditLogger({ enableConsole: false });
  await logger.logToolObservation({
    agentId: 'probe-agent',
    sessionId: 'probe-session',
    toolId: 'exec:bash',
    parameters: { command: 'true' },
    role: 'coder',
    timestamp: Date.now()
  });
  await logger.flush();
  logger.stop();
  console.error = originalError;

  const observationFile = logger.getLogFilePath('observations');
  record(
    fs.existsSync(observationFile),
    `the observation log file exists (${observationFile})`
  );
  if (fs.existsSync(observationFile)) {
    const content = fs.readFileSync(observationFile, 'utf-8');
    record(content.trim().length > 0, 'the observation log file is not empty');
    record(
      content.includes('TOOL_OBSERVATION'),
      'the observation log file contains the observation record'
    );
  }
  record(
    !positiveErrors.some(l => l.includes('Failed to create audit log directory')),
    `no "Failed to create audit log directory" line (got ${JSON.stringify(positiveErrors)})`
  );
  record(
    !positiveErrors.some(l => l.includes('Failed to flush audit log')),
    `no "Failed to flush audit log" line (got ${JSON.stringify(positiveErrors)})`
  );

  // ─── NEGATIVE CONTROL: the failure is still detectable ────────────
  // The parent of the sink is a FILE, so mkdir fails with ENOTDIR for
  // every user, including root — the control cannot be vacuous.
  const blocker = path.join(os.tmpdir(), `tool-log-probe-blocker-${process.pid}`);
  fs.writeFileSync(blocker, 'x');
  const badDir = path.join(blocker, 'audit');

  const negativeErrors = captureConsoleError(() => {
    const badLogger = new ToolAuditLogger({ logDir: badDir, enableConsole: false });
    badLogger.stop();
  });
  record(
    negativeErrors.some(l => l.includes('Failed to create audit log directory')),
    `the negative control still emits "Failed to create audit log directory" (got ${JSON.stringify(negativeErrors)})`
  );
  fs.rmSync(blocker, { force: true });

  // ─── NEGATIVE CONTROL: the env var is honoured ─────────────────────
  // Point the env var at the impossible path and prove the logger PICKS
  // IT UP — otherwise a probe that only ever used the default would
  // pass even if the env var were ignored entirely.
  const envBlocker = path.join(os.tmpdir(), `tool-log-probe-env-${process.pid}`);
  fs.writeFileSync(envBlocker, 'x');
  const previous = process.env[LOG_DIR_ENV];
  process.env[LOG_DIR_ENV] = path.join(envBlocker, 'audit');
  const envErrors = captureConsoleError(() => {
    const envLogger = new ToolAuditLogger({ enableConsole: false });
    envLogger.stop();
  });
  record(
    envErrors.some(l => l.includes('Failed to create audit log directory')),
    `AWARE_TOOL_LOG_DIR is honoured by the logger (got ${JSON.stringify(envErrors)})`
  );
  if (previous === undefined) delete process.env[LOG_DIR_ENV];
  else process.env[LOG_DIR_ENV] = previous;
  fs.rmSync(envBlocker, { force: true });

  process.stdout.write(notes.join('\n') + '\n');
  if (failures.length > 0) {
    process.stdout.write(`\nFAILED (${failures.length}):\n`);
    for (const f of failures) process.stdout.write(`  - ${f}\n`);
    process.exit(1);
  }
  process.stdout.write('\nOK — the tool-observation log sink is writable and the failure is still detectable.\n');
}

main().catch((err) => {
  process.stderr.write(`probe crashed: ${err && err.stack ? err.stack : err}\n`);
  process.exit(1);
});
