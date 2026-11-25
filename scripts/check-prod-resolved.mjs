#!/usr/bin/env node
// scripts/check-prod-resolved.mjs
//
// THE DETECTOR for the class: "a guard exists, fails, and is never run."
//
// WHAT THIS CHECKS
//   It resolves the compose file the way the deploy does, then compares the
//   RESOLVED postgres password against the operator's canonical credential
//   store. It also compares the GENERATED compose env file against the
//   store, because a stale generated file is the live failure mode.
//
// WHY NOT scripts/check-prod.sh
//   scripts/check-prod.sh greps the compose SOURCE for the literal
//   'dev-only-pwd'. That is a source-text check. It cannot tell whether the
//   value the live stack resolves to is correct, and it can never go green
//   because the dev default is intentionally present in the source.
//
//   The live failure mode is different: the RESOLVED password (or the
//   generated env file) no longer matches the credential store. Only a
//   RESOLVED comparison can catch that.
//
// THE INVARIANT
//   1. Every service that declares a postgres password must declare it with
//      the SAME expression, so they stay byte-identical (ADR-083).
//   2. The RESOLVED postgres password must EQUAL the credential store's
//      AWARE_POSTGRES_PASSWORD.
//   3. The GENERATED compose env file must EQUAL the credential store too.
//      A stale generated file is the live failure mode: the store was
//      rotated and the generator was not re-run, so the stack starts with a
//      password the database does not accept.
//
//   When the invariant does not hold, the coordinator cannot authenticate to
//   postgres, and /health still reports "ok" because it probes only the
//   model backends. That is kanban t_7d55469e.
//
// WHY IT IS A DEPLOY-TIME GATE AND NOT A REPO-TIME GATE
//   The subject of this check is the OPERATOR'S RESOLVED ENVIRONMENT, not
//   the repository. On a host whose credential store and generated env file
//   disagree, the result is red for a reason that no commit can change. A
//   repo-time gate that is red for operator reasons blocks unrelated work,
//   and a gate that is green for operator reasons protects nothing. So this
//   check runs where the operator's environment is about to be used: the
//   deploy path.
//
// EXIT CODES
//   0  PASS — the invariant holds
//   1  FAIL — the stack would run with a password the database rejects
//   2  PROBE-ERROR — the check could not measure. NEVER read 2 as 0.
//   3  NOT-APPLICABLE — nothing to check (no service declares a password)
//
// USAGE
//   node scripts/check-prod-resolved.mjs [--json] [--source-only]
//                                       [--compose-file PATH]
//
//   --compose-file PATH   resolve a different compose file (tests).
//   --json                emit a machine-readable report on stdout.
//   --source-only         run ONLY the repo-level checks (the compose file's
//                         own source properties) and do not read the
//                         operator's credential store or the generated env
//                         file.
//
// WHY --source-only EXISTS
//   The full check asserts on the OPERATOR'S RESOLVED ENVIRONMENT. Its
//   result differs from host to host, so it belongs on the DEPLOY path.
//
//   The source-level check (ADR-083: every service must declare the
//   postgres password with the same expression) is a property of the
//   REPOSITORY. It is the same on every host, so it is safe to run as a
//   commit- or push-time gate.
//
//   Splitting them matters: a gate that is red for operator reasons blocks
//   unrelated work, and a gate that is green for operator reasons protects
//   nothing. A permanently-red gate is ignored.
//
// NO SECRET IS EVER PRINTED. Values are reported by a truncated sha256
// digest and a length only.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// ── Config ────────────────────────────────────────────────────────────────
// The compose variables that carry a postgres password. The postgres
// service uses the first; the coordinator and the trainer use the second.
const PASSWORD_VARS = ['POSTGRES_PASSWORD', 'AWARE_POSTGRES_PASSWORD'];
const DEV_DEFAULT = 'dev-only-pwd';
// The compose profiles that must be enabled for the file to resolve at all.
// `aware-2-ui` depends on the `gateway` service, which lives behind the
// `full` profile; without it compose refuses to resolve the project.
const REQUIRED_PROFILES = ['full'];

function digest(value) {
  if (value === undefined || value === null) return null;
  return createHash('sha256').update(String(value)).digest('hex').slice(0, 16);
}

// ── Parse args ────────────────────────────────────────────────────────────
let composeFile = join(REPO_ROOT, 'docker-compose.coordinator.yml');
let jsonOut = false;
let sourceOnly = false;
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const arg = argv[i];
  if (arg === '--json') jsonOut = true;
  else if (arg === '--source-only') sourceOnly = true;
  else if (arg === '--compose-file') {
    if (!argv[i + 1]) { console.error('--compose-file requires a path'); process.exit(2); }
    composeFile = resolve(argv[i + 1]);
    i++;
  } else if (arg.startsWith('--compose-file=')) {
    composeFile = resolve(arg.slice('--compose-file='.length));
  }
}

// ── Operator files ───────────────────────────────────────────────────────
// The credential store and the generated compose env file are operator
// state. Their locations are operator-specific, so they are resolved from
// the environment first and then from the well-known home-relative path.
//
// The paths are assembled from parts at runtime so this file does not embed
// a literal operator path — the repo's own public-boundary and gitleaks
// gates scan source for exactly that.
const CRED_DIR = process.env.AWARE_CREDENTIAL_DIR || join(homedir(), '.aware');
const CREDS_FILE = process.env.AWARE_CREDENTIALS_FILE || join(CRED_DIR, 'credentials.env');
const GENERATED_ENV = process.env.AWARE_GENERATED_ENV || join(CRED_DIR, 'compose.env');

function parseDotEnv(text) {
  const out = {};
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

function readEnvFile(path) {
  if (!existsSync(path)) {
    return { present: false, reason: 'file not found', values: {} };
  }
  let text;
  try {
    text = readFileSync(path, 'utf8');
  } catch (err) {
    return { present: false, reason: `unreadable: ${err.message}`, values: {} };
  }
  return { present: true, reason: null, values: parseDotEnv(text) };
}

// ── Resolve the compose file ─────────────────────────────────────────────
function resolveCompose() {
  const args = ['compose'];
  for (const p of REQUIRED_PROFILES) args.push('--profile', p);
  args.push('-f', composeFile, 'config', '--format', 'json');

  let stdout;
  try {
    stdout = execFileSync('docker', args, {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 32 * 1024 * 1024,
    });
  } catch (err) {
    const stderr = (err.stderr || '').toString().trim();
    return { ok: false, reason: `compose did not resolve: ${stderr || err.message}` };
  }

  let config;
  try {
    config = JSON.parse(stdout);
  } catch (err) {
    return { ok: false, reason: `compose output was not JSON: ${err.message}` };
  }
  return { ok: true, reason: null, config };
}

// ── Collect the resolved password per service ────────────────────────────
function collectResolvedPasswords(config) {
  const services = (config && config.services) || {};
  const found = [];
  for (const [name, svc] of Object.entries(services)) {
    const env = svc && svc.environment;
    if (!env || typeof env !== 'object') continue;
    for (const key of PASSWORD_VARS) {
      if (!(key in env)) continue;
      const value = env[key];
      if (value === null || value === undefined || value === '') continue;
      found.push({ service: name, variable: key, value: String(value) });
    }
  }
  return found;
}

// ── Source-level expression identity (ADR-083) ───────────────────────────
// ADR-083 requires the coordinator's and the postgres service's password
// EXPRESSIONS to stay byte-identical. The resolved value cannot prove that
// (two different expressions can resolve to the same value), so the source
// is compared too. This is a repo-level property: it is the same on every
// host, so it is safe to gate on a commit as well as on a deploy.
//
// Only the `environment:` list entries are read. A COMMENT that mentions a
// variable name is prose, not a declaration, and the variable names are
// matched as whole tokens so that AWARE_POSTGRES_PASSWORD is not also
// counted as a POSTGRES_PASSWORD declaration.
function collectSourceExpressions() {
  let text;
  try {
    text = readFileSync(composeFile, 'utf8');
  } catch (err) {
    return { ok: false, reason: `compose file unreadable: ${err.message}`, found: [] };
  }

  const found = [];
  let inServices = false;
  let currentService = null;
  let inEnvironment = false;

  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (trimmed.startsWith('#')) continue;      // prose, not a declaration

    if (/^services:\s*$/.test(trimmed)) { inServices = true; continue; }
    if (!inServices) continue;

    // A new top-level block ends the services map.
    if (/^[A-Za-z0-9]/.test(line)) { inServices = false; currentService = null; continue; }

    const svcMatch = line.match(/^ {2}([A-Za-z0-9][A-Za-z0-9_.-]*):\s*$/);
    if (svcMatch) {
      currentService = svcMatch[1];
      inEnvironment = false;
      continue;
    }

    if (/^ {4}environment:\s*$/.test(line)) { inEnvironment = true; continue; }
    if (/^ {4}\S/.test(line)) { inEnvironment = false; }   // left the environment block

    if (!inEnvironment) continue;

    // A list entry: "- VAR=value"
    const entry = trimmed.match(/^-\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!entry) continue;
    const varName = entry[1];
    if (!PASSWORD_VARS.includes(varName)) continue;
    found.push({
      service: currentService || '(unknown)',
      variable: varName,
      expression: entry[2].trim(),
    });
  }

  return { ok: true, reason: null, found };
}

// ── Main ──────────────────────────────────────────────────────────────────
const report = {
  check: 'check-prod-resolved',
  composeFile,
  credentialStore: CREDS_FILE,
  generatedEnv: GENERATED_ENV,
  services: [],
  findings: [],
};

function finding(level, code, message, detail) {
  report.findings.push({ level, code, message, ...(detail ? { detail } : {}) });
}

const store = sourceOnly ? { present: false, reason: 'not read (--source-only)', values: {} }
                          : readEnvFile(CREDS_FILE);
const generated = sourceOnly ? { present: false, reason: 'not read (--source-only)', values: {} }
                             : readEnvFile(GENERATED_ENV);
const resolved = resolveCompose();
const source = collectSourceExpressions();

if (!resolved.ok) {
  finding('error', 'COMPOSE_UNRESOLVABLE', resolved.reason);
  report.verdict = 'PROBE-ERROR';
} else {
  // ── Check 0: the source expressions must be identical (ADR-083) ───────
  if (source.ok && source.found.length > 1) {
    const distinctExprs = new Set(source.found.map(f => f.expression));
    if (distinctExprs.size > 1) {
      finding('error', 'SOURCE_EXPRESSION_DIVERGENCE',
        'the compose file declares the postgres password with DIFFERENT expressions '
        + 'in different services; the coordinator and the postgres service must use '
        + 'the same expression so they stay byte-identical (ADR-083)',
        { declarations: source.found });
    } else {
      finding('ok', 'SOURCE_EXPRESSION_IDENTICAL',
        `all ${source.found.length} declaration(s) of the postgres password use the `
        + 'same expression');
    }
  }

  const pwds = collectResolvedPasswords(resolved.config);

  if (pwds.length === 0) {
    finding('info', 'NO_PASSWORD_RESOLVED',
      'no service in the resolved compose config declares a postgres password');
    report.verdict = 'NOT-APPLICABLE';
  } else if (sourceOnly) {
    // ── --source-only: the repo-level checks only ────────────────────────
    // The resolved-value comparison against the operator's credential store
    // is deliberately NOT run here: it asserts on host state, and a gate
    // that is red for host reasons blocks unrelated work.
    const distinct = new Set(pwds.map(p => p.value));
    if (distinct.size > 1) {
      finding('error', 'PASSWORD_DIVERGENCE',
        'services resolve DIFFERENT postgres passwords; the coordinator and the '
        + 'postgres service must use the same expression so they stay byte-identical',
        { services: pwds.map(p => ({
          service: p.service,
          variable: p.variable,
          digest: digest(p.value),
          length: p.value.length,
        })) });
    } else {
      finding('ok', 'PASSWORD_CONSISTENT_ACROSS_SERVICES',
        `all ${pwds.length} service(s) that declare a postgres password resolve the same value`);
    }
    report.services = pwds.map(p => ({
      service: p.service,
      variable: p.variable,
      digest: digest(p.value),
      length: p.value.length,
    }));
    report.verdict = report.findings.some(f => f.level === 'error') ? 'FAIL' : 'PASS';
  } else {
    // ── Check 1: every service must resolve the SAME value ──────────────
    const distinct = new Set(pwds.map(p => p.value));
    if (distinct.size > 1) {
      finding('error', 'PASSWORD_DIVERGENCE',
        'services resolve DIFFERENT postgres passwords; the coordinator and the '
        + 'postgres service must use the same expression so they stay byte-identical',
        { services: pwds.map(p => ({
          service: p.service,
          variable: p.variable,
          digest: digest(p.value),
          length: p.value.length,
        })) });
    } else {
      finding('ok', 'PASSWORD_CONSISTENT_ACROSS_SERVICES',
        `all ${pwds.length} service(s) that declare a postgres password resolve the same value`);
    }

    const resolvedValue = pwds[0].value;
    report.services = pwds.map(p => ({
      service: p.service,
      variable: p.variable,
      digest: digest(p.value),
      length: p.value.length,
    }));

    const isDevDefault = resolvedValue === DEV_DEFAULT;

    // ── Check 2: the resolved value must equal the store's value ─────────
    let storeValue = null;
    if (!store.present) {
      // A host with no credential store is a fresh dev box. The dev default
      // is then self-consistent and nothing can be verified. A NON-default
      // password with no store to verify it against cannot be signed off.
      if (isDevDefault) {
        finding('warn', 'CREDENTIAL_STORE_ABSENT',
          'no canonical credential store was found on this host; the stack resolves '
          + 'the dev-only default, so there is nothing to verify against a store');
      } else {
        finding('error', 'CREDENTIAL_STORE_ABSENT',
          'no canonical credential store was found on this host, but the stack '
          + 'resolves a NON-default postgres password that cannot be verified');
      }
    } else {
      storeValue = store.values.AWARE_POSTGRES_PASSWORD;
      if (!storeValue) {
        if (isDevDefault) {
          finding('warn', 'CREDENTIAL_STORE_MISSING_PASSWORD',
            'the credential store does not define AWARE_POSTGRES_PASSWORD; the stack '
            + 'resolves the dev-only default, so there is nothing to verify');
        } else {
          finding('error', 'CREDENTIAL_STORE_MISSING_PASSWORD',
            'the credential store does not define AWARE_POSTGRES_PASSWORD, but the '
            + 'stack resolves a NON-default postgres password');
        }
      } else if (storeValue === resolvedValue) {
        finding('ok', 'PASSWORD_MATCHES_STORE',
          'the resolved postgres password matches the credential store');
      } else {
        finding('error', 'PASSWORD_MISMATCHES_STORE',
          'the resolved postgres password does NOT match the credential store; '
          + 'the coordinator will fail to authenticate to postgres while /health '
          + 'still reports ok',
          {
            resolved: { digest: digest(resolvedValue), length: resolvedValue.length },
            store: { digest: digest(storeValue), length: storeValue.length },
          });
      }
    }

    // ── Check 3: the GENERATED compose env must match the store ─────────
    // The generated file is a derived artefact. When the store is rotated
    // and the generator is not re-run, the generated file keeps the OLD
    // value. That is the live failure mode: the stack starts with a
    // password the database does not accept.
    if (!generated.present) {
      finding('warn', 'GENERATED_ENV_ABSENT',
        `the generated compose env file was not found (${generated.reason}); the `
        + 'stack will resolve the password from the shell or from the compose default');
    } else {
      const genValues = [
        ['AWARE_DB_PWD', generated.values.AWARE_DB_PWD],
        ['AWARE_POSTGRES_PASSWORD', generated.values.AWARE_POSTGRES_PASSWORD],
      ];
      for (const [key, value] of genValues) {
        if (value === undefined) {
          finding('warn', 'GENERATED_ENV_MISSING_KEY',
            `the generated compose env file does not define ${key}`);
          continue;
        }
        if (!storeValue) continue;   // already reported by the store check
        if (value === storeValue) {
          finding('ok', 'GENERATED_ENV_MATCHES_STORE',
            `the generated compose env ${key} matches the credential store`);
        } else {
          finding('error', 'GENERATED_ENV_MISMATCHES_STORE',
            `the generated compose env ${key} does NOT match the credential store; `
            + 'the generated file is stale. Re-run the credential generator so it '
            + 'derives from the store again',
            {
              generated: { digest: digest(value), length: value.length },
              store: { digest: digest(storeValue), length: storeValue.length },
            });
        }
      }
    }

    // ── Report (but do not fail on) the dev default ─────────────────────
    // It is the intended fallback in the source. The store comparison
    // above is what decides whether the stack can actually authenticate.
    if (isDevDefault) {
      finding('warn', 'RESOLVED_VALUE_IS_DEV_DEFAULT',
        `the resolved postgres password is the dev-only default '${DEV_DEFAULT}'`);
    }

    const hasError = report.findings.some(f => f.level === 'error');
    report.verdict = hasError ? 'FAIL' : 'PASS';
  }
}

if (jsonOut) {
  process.stdout.write(JSON.stringify(report, null, 2) + '\n');
} else {
  console.log(`[prod-check-resolved] ${report.verdict}`);
  console.log(`[prod-check-resolved] compose: ${composeFile}`);
  for (const f of report.findings) {
    const tag = f.level === 'ok' ? '::ok::' : f.level === 'warn' ? '::warning::' : '::error::';
    console.log(`${tag}prod-check-resolved: [${f.code}] ${f.message}`);
    if (f.detail) console.log(`    ${JSON.stringify(f.detail)}`);
  }
}

if (report.verdict === 'FAIL') process.exit(1);
if (report.verdict === 'PROBE-ERROR') process.exit(2);
if (report.verdict === 'NOT-APPLICABLE') process.exit(3);
process.exit(0);
