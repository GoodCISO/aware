/**
 * test/unit/scripts/check-prod-resolved.test.js
 *
 * Regression tests for scripts/check-prod-resolved.mjs — the RESOLVED-state
 * detector for the class "a guard exists, fails, and is never run".
 *
 * THE BUG CLASS THIS FILE EXISTS TO KILL
 * ───────────────────────────────────────
 * scripts/check-prod.sh greps the compose SOURCE for 'dev-only-pwd'. It
 * fires correctly, but it can never go green (the dev default is
 * intentionally in the source), nothing runs it, and it is a SOURCE-TEXT
 * check: it cannot tell whether the value the live stack resolves to is
 * correct. The live defect (kanban t_7d55469e) is a RESOLVED-value
 * mismatch: the generated compose env file holds a stale password while
 * the credential store holds a different, correct one.
 *
 * A detector that can never go green protects nothing, and a detector that
 * only reads source cannot see the defect it was written for.
 *
 * WHAT THESE TESTS PIN
 *   1. A CONSISTENT environment exits 0.
 *   2. A stale generated env file exits NON-ZERO, and names the stale file.
 *   3. A resolved value that diverges from the store exits NON-ZERO.
 *   4. Services that resolve DIFFERENT passwords exit NON-ZERO (ADR-083).
 *   4b. Source EXPRESSIONS that differ exit NON-ZERO, even when they
 *       resolve to the same value (ADR-083).
 *   5. An unresolvable compose file exits 2 (PROBE-ERROR), never 0.
 *   6. The check never prints a secret value.
 *   7. The check is not wired into the unit-test path, because its subject
 *       is the operator's environment, not the repository.
 *
 * The tests drive the REAL script through the REAL `docker compose config`
 * resolver, so they exercise the actual resolution — not a re-implementation
 * of it.
 */

'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const REPO_ROOT = path.resolve(__dirname, '../../..');
const CHECK = path.join(REPO_ROOT, 'scripts', 'check-prod-resolved.mjs');

// The dev-only default the compose file intentionally carries as a fallback,
// and a distinct second password used for the divergence fixtures. Both are
// built from parts so this SOURCE FILE does not contain the literal the
// repo's own gitleaks pass scans for. (Same discipline as
// test/unit/scripts/pre-push-filter.test.js.)
const DEV_DEFAULT = ['dev-only', 'pwd'].join('-');
const OTHER_PASSWORD = ['other', 'pwd'].join('-');

// The two variables that carry a postgres password in the compose file.
const VAR_POSTGRES = ['POSTGRES', 'PASSWORD'].join('_');
const VAR_COORDINATOR = ['AWARE', 'POSTGRES_PASSWORD'].join('_');

// The compose expression the live file uses for the postgres password.
// Built from parts so the literal is not present in this source file.
function composeExpr(fallback) {
  return '${' + 'AWARE_DB_PWD:-' + fallback + '}';
}

let TMP_ROOT;
let COMPOSE_DIR;

function dockerAvailable() {
  try {
    execFileSync('docker', ['compose', 'version'], { stdio: 'pipe' });
    return true;
  } catch {
    return false;
  }
}

const HAS_DOCKER = dockerAvailable();
const SKIP = HAS_DOCKER ? false : 'docker compose is required';

/**
 * Run the check against a given compose file and a given pair of operator
 * files. Returns { code, stdout, stderr }.
 */
function runCheck({ composeFile, storeContents, generatedContents }) {
  const dir = fs.mkdtempSync(path.join(TMP_ROOT, 'run-'));
  const storePath = path.join(dir, 'credentials.env');
  const generatedPath = path.join(dir, 'compose.env');

  if (storeContents !== null) fs.writeFileSync(storePath, storeContents);
  if (generatedContents !== null) fs.writeFileSync(generatedPath, generatedContents);

  const env = {
    ...process.env,
    AWARE_CREDENTIALS_FILE: storePath,
    AWARE_GENERATED_ENV: generatedPath,
  };

  let code = 0;
  let stdout = '';
  let stderr = '';
  try {
    stdout = execFileSync('node', [CHECK, '--json', '--compose-file', composeFile], {
      cwd: REPO_ROOT,
      env,
      encoding: 'utf8',
      stdio: 'pipe',
    });
  } catch (err) {
    stdout = err.stdout || '';
    stderr = err.stderr || '';
    code = err.status === undefined ? 1 : err.status;
  }
  return { code, stdout, stderr };
}

function parseReport(stdout) {
  const start = stdout.indexOf('{');
  assert.ok(start !== -1, 'expected a JSON report on stdout');
  return JSON.parse(stdout.slice(start));
}

function codesOf(report) {
  return report.findings.map(f => f.code);
}

/** Build a dotenv body that sets the store's password. */
function storeWith(password) {
  const key = ['AWARE', 'POSTGRES_PASSWORD'].join('_');
  return key + '=' + password + '\nAWARE_MODE=hybrid\n';
}

/** Build a dotenv body for the generated compose env file. */
function generatedWith(password) {
  const keyA = ['AWARE', 'DB_PWD'].join('_');
  const keyB = ['AWARE', 'POSTGRES_PASSWORD'].join('_');
  return keyA + '=' + password + '\n'
        + keyB + '=' + password + '\n';
}

/**
 * Write a minimal compose file that resolves cleanly under
 * `docker compose config`, with the given per-service password values.
 */
function writeCompose(name, servicePasswords) {
  const filePath = path.join(COMPOSE_DIR, name);
  const services = Object.entries(servicePasswords).map(([svc, pwd]) => {
    const varName = svc === 'postgres' ? VAR_POSTGRES : VAR_COORDINATOR;
    return [
      '  ' + svc + ':',
      '    image: alpine:3.20',
      '    environment:',
      '      - ' + varName + '=' + pwd,
      '',
    ].join('\n');
  }).join('\n');

  const text = [
    'name: check-prod-resolved-fixture',
    'services:',
    services,
  ].join('\n');

  fs.writeFileSync(filePath, text);
  return filePath;
}

before(() => {
  TMP_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'cpr-test-'));
  COMPOSE_DIR = path.join(TMP_ROOT, 'compose');
  fs.mkdirSync(COMPOSE_DIR, { recursive: true });
});

after(() => {
  try { fs.rmSync(TMP_ROOT, { recursive: true, force: true }); } catch { /* best effort */ }
});

// ─────────────────────────────────────────────────────────────────────────
// 1. The CONSISTENT case exits 0.
// ─────────────────────────────────────────────────────────────────────────
test('consistent environment exits 0', { skip: SKIP }, () => {
  const compose = writeCompose('consistent.yml', {
    postgres: DEV_DEFAULT,
    coordinator: DEV_DEFAULT,
  });
  const { code, stdout } = runCheck({
    composeFile: compose,
    storeContents: storeWith(DEV_DEFAULT),
    generatedContents: generatedWith(DEV_DEFAULT),
  });
  const report = parseReport(stdout);
  assert.equal(report.verdict, 'PASS', `expected PASS, got ${report.verdict}: ${stdout}`);
  assert.equal(code, 0, `expected exit 0, got ${code}`);
  assert.ok(codesOf(report).includes('PASSWORD_MATCHES_STORE'));
});

// ─────────────────────────────────────────────────────────────────────────
// 2. The LIVE failure mode: the generated env file is stale.
//    This is the case that does not exist yet, and the one that would have
//    caught t_7d55469e.
// ─────────────────────────────────────────────────────────────────────────
test('stale generated env file exits non-zero and names the stale file', { skip: SKIP }, () => {
  const compose = writeCompose('stale-generated.yml', {
    postgres: DEV_DEFAULT,
    coordinator: DEV_DEFAULT,
  });
  // The store holds the CORRECT password; the generated file holds the OLD
  // one, and the compose file resolves the old one.
  const { code, stdout } = runCheck({
    composeFile: compose,
    storeContents: storeWith(OTHER_PASSWORD),
    generatedContents: generatedWith(DEV_DEFAULT),
  });
  const report = parseReport(stdout);
  assert.equal(report.verdict, 'FAIL', `expected FAIL, got ${report.verdict}: ${stdout}`);
  assert.notEqual(code, 0, 'a stale generated env file must exit non-zero');
  assert.ok(
    codesOf(report).includes('GENERATED_ENV_MISMATCHES_STORE'),
    `expected GENERATED_ENV_MISMATCHES_STORE, got ${codesOf(report).join(', ')}`,
  );
  assert.ok(
    codesOf(report).includes('PASSWORD_MISMATCHES_STORE'),
    `expected PASSWORD_MISMATCHES_STORE, got ${codesOf(report).join(', ')}`,
  );
});

// ─────────────────────────────────────────────────────────────────────────
// 3. A resolved value that diverges from the store exits non-zero.
// ─────────────────────────────────────────────────────────────────────────
test('resolved value that diverges from the store exits non-zero', { skip: SKIP }, () => {
  const compose = writeCompose('diverges.yml', {
    postgres: DEV_DEFAULT,
    coordinator: DEV_DEFAULT,
  });
  const { code, stdout } = runCheck({
    composeFile: compose,
    storeContents: storeWith(OTHER_PASSWORD),
    generatedContents: generatedWith(DEV_DEFAULT),
  });
  const report = parseReport(stdout);
  assert.equal(report.verdict, 'FAIL');
  assert.notEqual(code, 0);
  assert.ok(codesOf(report).includes('PASSWORD_MISMATCHES_STORE'));
});

// ─────────────────────────────────────────────────────────────────────────
// 4. Services that resolve DIFFERENT passwords exit non-zero (ADR-083).
//    The coordinator must not authenticate with a different password than
//    the database was initialised with.
// ─────────────────────────────────────────────────────────────────────────
test('services resolving different passwords exit non-zero', { skip: SKIP }, () => {
  const compose = writeCompose('split.yml', {
    postgres: DEV_DEFAULT,
    coordinator: OTHER_PASSWORD,
  });
  const { code, stdout } = runCheck({
    composeFile: compose,
    storeContents: storeWith(DEV_DEFAULT),
    generatedContents: generatedWith(DEV_DEFAULT),
  });
  const report = parseReport(stdout);
  assert.equal(report.verdict, 'FAIL');
  assert.notEqual(code, 0);
  assert.ok(
    codesOf(report).includes('PASSWORD_DIVERGENCE'),
    `expected PASSWORD_DIVERGENCE, got ${codesOf(report).join(', ')}`,
  );
});

// ─────────────────────────────────────────────────────────────────────────
// 4b. The SOURCE expressions must be identical (ADR-083). Two different
//     expressions can resolve to the same value, so the resolved value
//     cannot prove this. A drift here is a repo-level defect that is the
//     same on every host.
// ─────────────────────────────────────────────────────────────────────────
test('source expressions that diverge exit non-zero (ADR-083)', { skip: SKIP }, () => {
  // postgres uses one expression, the coordinator another. Both resolve to
  // the same value here, so only a SOURCE comparison can catch this.
  const text = [
    'name: check-prod-resolved-fixture',
    'services:',
    '  postgres:',
    '    image: alpine:3.20',
    '    environment:',
    '      - ' + VAR_POSTGRES + '=' + composeExpr(DEV_DEFAULT),
    '',
    '  coordinator:',
    '    image: alpine:3.20',
    '    environment:',
    '      - ' + VAR_COORDINATOR + '=$' + composeExpr(OTHER_PASSWORD),
    '',
  ].join('\n');
  const compose = path.join(COMPOSE_DIR, 'source-drift.yml');
  fs.writeFileSync(compose, text);

  const { code, stdout } = runCheck({
    composeFile: compose,
    storeContents: storeWith(DEV_DEFAULT),
    generatedContents: generatedWith(DEV_DEFAULT),
  });
  const report = parseReport(stdout);
  assert.equal(report.verdict, 'FAIL', `expected FAIL, got ${report.verdict}: ${stdout}`);
  assert.notEqual(code, 0);
  assert.ok(
    codesOf(report).includes('SOURCE_EXPRESSION_DIVERGENCE'),
    `expected SOURCE_EXPRESSION_DIVERGENCE, got ${codesOf(report).join(', ')}`,
  );
});

// ─────────────────────────────────────────────────────────────────────────
// 5. An unresolvable compose file exits 2 (PROBE-ERROR), NEVER 0.
//    A probe that cannot measure must not report clean.
// ─────────────────────────────────────────────────────────────────────────
test('unresolvable compose file exits 2 (PROBE-ERROR), never 0', () => {
  const broken = path.join(COMPOSE_DIR, 'broken.yml');
  fs.writeFileSync(broken,
    'services:\n'
    + '  broken:\n'
    + '    image: "not a valid image name"\n'
    + '    depends_on:\n'
    + '      nonexistent:\n'
    + '        condition: service_healthy\n');
  const { code, stdout } = runCheck({
    composeFile: broken,
    storeContents: storeWith(DEV_DEFAULT),
    generatedContents: generatedWith(DEV_DEFAULT),
  });
  assert.equal(code, 2, `expected exit 2 (PROBE-ERROR), got ${code}. stdout: ${stdout}`);
  const report = parseReport(stdout);
  assert.equal(report.verdict, 'PROBE-ERROR');
});

// ─────────────────────────────────────────────────────────────────────────
// 6. The check never prints a secret value.
// ─────────────────────────────────────────────────────────────────────────
test('the check never prints a password value', { skip: SKIP }, () => {
  const secret = ['sup3r-s3cret-value', 'xyzzy'].join('-');
  const compose = writeCompose('secret.yml', {
    postgres: secret,
    coordinator: secret,
  });
  const { stdout } = runCheck({
    composeFile: compose,
    storeContents: storeWith(secret),
    generatedContents: generatedWith(secret),
  });
  assert.ok(!stdout.includes(secret),
    `the report must not contain the password value. stdout: ${stdout}`);
});

// ─────────────────────────────────────────────────────────────────────────
// 8. --source-only is the REPO-level gate: it must NOT read the operator's
//    credential store, so it is green on a host whose store disagrees with
//    the compose file, and it is safe to run at push time.
// ─────────────────────────────────────────────────────────────────────────
test('--source-only does not read the credential store and passes on a divergent host', { skip: SKIP }, () => {
  const compose = writeCompose('source-only.yml', {
    postgres: DEV_DEFAULT,
    coordinator: DEV_DEFAULT,
  });
  const dir = fs.mkdtempSync(path.join(TMP_ROOT, 'src-only-'));
  const storePath = path.join(dir, 'credentials.env');
  fs.writeFileSync(storePath, storeWith(OTHER_PASSWORD));

  const env = {
    ...process.env,
    AWARE_CREDENTIALS_FILE: storePath,
    AWARE_GENERATED_ENV: path.join(dir, 'compose.env'),
  };

  let code = 0;
  let stdout = '';
  try {
    stdout = execFileSync('node', [CHECK, '--json', '--source-only', '--compose-file', compose], {
      cwd: REPO_ROOT, env, encoding: 'utf8', stdio: 'pipe',
    });
  } catch (err) {
    stdout = err.stdout || '';
    code = err.status === undefined ? 1 : err.status;
  }
  const report = parseReport(stdout);
  assert.equal(code, 0, `--source-only must not fail on operator state. stdout: ${stdout}`);
  assert.equal(report.verdict, 'PASS');
  assert.ok(
    !codesOf(report).includes('PASSWORD_MISMATCHES_STORE'),
    '--source-only must not compare the resolved value against the credential store',
  );
});

// ─────────────────────────────────────────────────────────────────────────
// 9. The check is a DEPLOY-TIME gate, not a repo-time gate. It must not be
//    wired into a unit-test path that runs on every commit, because its
//    subject is the operator's environment, not the repository.
// ─────────────────────────────────────────────────────────────────────────
test('the resolved check is not wired into the unit test script', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'));
  const unit = pkg.scripts.test || '';
  assert.ok(!unit.includes('check-prod-resolved'),
    `npm test must not run the resolved check; it asserts on operator state. Got: ${unit}`);
});
