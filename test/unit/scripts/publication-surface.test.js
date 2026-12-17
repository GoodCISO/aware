/**
 * test/unit/scripts/publication-surface.test.js
 *
 * Regression tests for the publication-surface gates added for work item
 * t_8af1dea6 (audit finding t_62a46886).
 *
 * THE BUG CLASS THIS FILE EXISTS TO KILL
 * ───────────────────────────────────────
 * `docs/investor/` (the pitch deck, the seed-fund pitch and the conference
 * submission) was blocked by NO gate:
 *
 *   - the pre-push hook had three content rules (docs/audits host paths,
 *     STATUS.md, src/data/*.json) and none of them matched the tree;
 *   - `.npmignore` had no investor entry, and `npm pack` shipped all six
 *     files;
 *   - the npm channel had no gate at all, so it shipped 26 tarball
 *     entries that git did not track — other cards' WIP included.
 *
 * The audit REPRODUCED the push-gate hole: a push of a host-path-free
 * investor document passed with exit code 0.
 *
 * These tests drive the REAL gate scripts through REAL git repositories and
 * a REAL npm pack, so they exercise the actual behaviour rather than a
 * re-implementation of it.
 *
 * The npm behaviours this file depends on were MEASURED on npm 11.20.0 /
 * node 26.13.0 before the gates were written, not assumed:
 *
 *   - npm packs the WORKING TREE, not git;
 *   - a `files` entry that is a directory glob ships UNTRACKED files, and
 *     `.npmignore` / `.gitignore` do NOT apply to them;
 *   - `files` NEGATIONS (`"!docs/investor/"`) are honoured;
 *   - `prepack` runs BEFORE npm computes the file list;
 *   - `--ignore-scripts` is required for a pack from inside `prepack`;
 *   - a `prepack` that exits non-zero aborts the pack entirely.
 */

'use strict';

const { test, before, after, describe } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const REPO_ROOT = path.resolve(__dirname, '../../..');
const SURFACE_SRC = path.join(REPO_ROOT, 'scripts/publication-surface.mjs');
const PREPACK_SRC = path.join(REPO_ROOT, 'scripts/prepack-guard.mjs');
const CI_SRC = path.join(REPO_ROOT, 'scripts/check-publication-surface.mjs');

let TMP = null;

function sh(cmd, args, cwd) {
  return execFileSync(cmd, args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function git(args, cwd) {
  return sh('git', args, cwd).trim();
}

function hasNpm() {
  try {
    execFileSync('npm', ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

/**
 * Build a throwaway repo that looks enough like AWARE for the gates:
 * a package.json with a `files` glob over docs/, a git history, and the
 * gate scripts copied in.
 */
function makeRepo() {
  const root = fs.mkdtempSync(path.join(TMP, 'repo-'));
  const repo = path.join(root, 'repo');
  fs.mkdirSync(path.join(repo, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(repo, 'docs/adr'), { recursive: true });
  fs.mkdirSync(path.join(repo, 'docs/investor'), { recursive: true });

  fs.writeFileSync(
    path.join(repo, 'package.json'),
    JSON.stringify(
      {
        name: 'aware-fixture',
        version: '1.0.0',
        files: ['docs/', 'src/', 'LICENSE', 'README.md', 'package.json'],
      },
      null,
      2
    )
  );
  fs.writeFileSync(path.join(repo, 'README.md'), '# fixture\n');
  fs.writeFileSync(path.join(repo, 'LICENSE'), 'Apache-2.0\n');
  fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'src/index.js'), 'module.exports = {};\n');

  // The gate scripts and their shared module.
  fs.copyFileSync(SURFACE_SRC, path.join(repo, 'scripts/publication-surface.mjs'));
  fs.copyFileSync(PREPACK_SRC, path.join(repo, 'scripts/prepack-guard.mjs'));
  fs.copyFileSync(CI_SRC, path.join(repo, 'scripts/check-publication-surface.mjs'));
  fs.writeFileSync(
    path.join(repo, 'scripts/public-publish-allowlist.txt'),
    '# fixture allowlist\n'
  );

  git(['init', '-q', '-b', 'main'], repo);
  git(['config', 'user.email', 'test@example.invalid'], repo);
  git(['config', 'user.name', 'Surface Test'], repo);
  git(['add', '-A'], repo);
  git(['commit', '-qm', 'initial'], repo);
  return repo;
}

/**
 * Run the prepack gate as npm would, from inside the repo.
 *
 * The gate writes its report to STDERR on purpose: npm's `--json` output
 * is parsed from stdout, and a stray stdout line corrupts it. So both
 * streams are captured here, and the assertions look at the combined
 * text.
 */
function runPrepack(repo, args = []) {
  const res = require('node:child_process').spawnSync(
    'node',
    [path.join(repo, 'scripts/prepack-guard.mjs'), ...args],
    { cwd: repo, encoding: 'utf8' }
  );
  return {
    code: res.status === null ? -1 : res.status,
    out: `${res.stdout || ''}${res.stderr || ''}`,
  };
}

/** What npm would pack, from the repo's own configuration. */
function packedPaths(repo) {
  const raw = sh('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], repo);
  const start = raw.search(/[[{]/);
  const parsed = JSON.parse(raw.slice(start));
  const entry = Array.isArray(parsed) ? parsed[0] : parsed;
  return (entry.files || []).map((f) => f.path);
}

before(() => {
  TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'aware-surface-'));
});

after(() => {
  if (TMP) fs.rmSync(TMP, { recursive: true, force: true });
});

// ─────────────────────────────────────────────────────────────────────────
// The shared module
// ─────────────────────────────────────────────────────────────────────────

describe('publication-surface module', () => {
  test('the blocked trees are exactly the local-only document trees', () => {
    const out = sh('node', ['-e', `
      import('${SURFACE_SRC}').then(m => {
        console.log(JSON.stringify(m.BLOCKED_PREFIXES));
      });
    `], REPO_ROOT).trim();
    const prefixes = JSON.parse(out);
    assert.ok(prefixes.includes('docs/investor/'),
      'docs/investor/ must be a blocked tree');
    assert.ok(prefixes.includes('docs/research/'));
    assert.ok(prefixes.includes('docs/design/'));
    assert.ok(prefixes.includes('docs/private/'));
  });

  test('the allowlist file and the module agree on one path', () => {
    const out = sh('node', ['-e', `
      import('${SURFACE_SRC}').then(m => {
        console.log(m.ALLOWLIST_PATH);
      });
    `], REPO_ROOT).trim();
    assert.strictEqual(out, 'scripts/public-publish-allowlist.txt');
    assert.ok(fs.existsSync(path.join(REPO_ROOT, 'scripts/public-publish-allowlist.txt')),
      'the allowlist file must exist at the path the module names');
  });

  test('an empty allowlist blocks everything (fail closed)', () => {
    const out = sh('node', ['-e', `
      import('${SURFACE_SRC}').then(m => {
        const allow = m.readAllowlistFile('/nonexistent/allowlist.txt');
        const v = m.findBlockedPaths(['docs/investor/a.md'], allow);
        console.log(JSON.stringify({ size: allow.size, violations: v.length }));
      });
    `], REPO_ROOT).trim();
    const r = JSON.parse(out);
    assert.strictEqual(r.size, 0, 'a missing allowlist must mean an empty allowlist');
    assert.strictEqual(r.violations, 1, 'with an empty allowlist the path must be a violation');
  });

  test('an exact allowlist entry permits that path and nothing else', () => {
    const out = sh('node', ['-e', `
      import('${SURFACE_SRC}').then(m => {
        const allow = m.parseAllowlist(
          '# comment\\n\\ndocs/investor/allowed.md\\n'
        );
        const v = m.findBlockedPaths(
          ['docs/investor/allowed.md', 'docs/investor/other.md'],
          allow
        );
        console.log(JSON.stringify(v.map(x => x.path)));
      });
    `], REPO_ROOT).trim();
    const violations = JSON.parse(out);
    assert.deepStrictEqual(violations, ['docs/investor/other.md'],
      'only the exact allowlisted path may pass; a sibling must not');
  });

  test('an allowlist entry for one file does not permit its directory', () => {
    const out = sh('node', ['-e', `
      import('${SURFACE_SRC}').then(m => {
        const allow = m.parseAllowlist('docs/investor/one.md\\n');
        const v = m.findBlockedPaths(['docs/investor/two.md'], allow);
        console.log(JSON.stringify(v.length));
      });
    `], REPO_ROOT).trim();
    assert.strictEqual(JSON.parse(out), 1,
      'listing one file must not open the whole directory');
  });
});

// ─────────────────────────────────────────────────────────────────────────
// The npm channel (Hole 2)
// ─────────────────────────────────────────────────────────────────────────

describe('npm prepack gate', { skip: !hasNpm() && 'npm not installed' }, () => {
  test('an untracked file in the publishable surface is excluded from the tarball', () => {
    const repo = makeRepo();
    // Untracked WIP — exactly what the audit found shipping.
    fs.writeFileSync(path.join(repo, 'docs/adr/ADR-999-wip.md'), 'untracked wip\n');

    const before = packedPaths(repo);
    assert.ok(before.includes('docs/adr/ADR-999-wip.md'),
      'npm must ship the untracked file WITHOUT the gate — that is the bug');

    const { code, out } = runPrepack(repo);
    assert.strictEqual(code, 0, `prepack gate must pass after narrowing:\n${out}`);
    assert.match(out, /not tracked by git/,
      'the gate must report why it excluded the file');

    const after = packedPaths(repo);
    assert.ok(!after.includes('docs/adr/ADR-999-wip.md'),
      'the untracked file must not be in the tarball after the gate runs');
    assert.ok(after.includes('package.json'));
  });

  test('a local-only document tree is excluded from the tarball', () => {
    const repo = makeRepo();
    fs.mkdirSync(path.join(repo, 'docs/investor'), { recursive: true });
    fs.writeFileSync(path.join(repo, 'docs/investor/probe.md'), 'hello\n');

    const before = packedPaths(repo);
    assert.ok(before.includes('docs/investor/probe.md'),
      'npm must ship the investor file WITHOUT the gate — that is the bug');

    const { code, out } = runPrepack(repo);
    assert.strictEqual(code, 0, out);
    assert.match(out, /local-only tree/);

    const after = packedPaths(repo);
    assert.ok(!after.some((p) => p.startsWith('docs/investor/')),
      `no investor path may remain in the tarball, got: ${after.filter((p) => p.includes('investor'))}`);
  });

  test('a BINARY investor file is also excluded (a path rule, not a content rule)', () => {
    const repo = makeRepo();
    fs.mkdirSync(path.join(repo, 'docs/investor'), { recursive: true });
    // Binary content with no host path and no readable text — the case a
    // gitleaks content rule cannot see.
    fs.writeFileSync(path.join(repo, 'docs/investor/deck.pptx'), Buffer.from([0, 1, 2, 3, 0, 255]));

    runPrepack(repo);
    const after = packedPaths(repo);
    assert.ok(!after.some((p) => p.includes('deck.pptx')),
      'a binary investor file must not ship');
  });

  test('the gate narrows package.json, and --restore puts it back', () => {
    const repo = makeRepo();
    fs.writeFileSync(path.join(repo, 'docs/adr/ADR-999-wip.md'), 'untracked wip\n');
    const original = JSON.parse(fs.readFileSync(path.join(repo, 'package.json'), 'utf8'));

    runPrepack(repo);
    const narrowed = JSON.parse(fs.readFileSync(path.join(repo, 'package.json'), 'utf8'));
    assert.notDeepStrictEqual(narrowed.files, original.files,
      'the gate must narrow the "files" array while the pack is being computed');

    // npm runs `postpack` after the tarball is built; that is what
    // restores the original array.
    runPrepack(repo, ['--restore']);
    const restored = JSON.parse(fs.readFileSync(path.join(repo, 'package.json'), 'utf8'));
    assert.deepStrictEqual(restored.files, original.files,
      'package.json "files" must be restored to its original value');
  });

  test('a full npm pack leaves package.json unchanged (prepack + postpack)', () => {
    const repo = makeRepo();
    fs.writeFileSync(path.join(repo, 'docs/adr/ADR-999-wip.md'), 'untracked wip\n');
    const pkg = JSON.parse(fs.readFileSync(path.join(repo, 'package.json'), 'utf8'));
    pkg.scripts = {
      prepack: 'node scripts/prepack-guard.mjs',
      postpack: 'node scripts/prepack-guard.mjs --restore',
    };
    fs.writeFileSync(path.join(repo, 'package.json'), JSON.stringify(pkg, null, 2));
    git(['add', '-A'], repo);
    git(['commit', '-qm', 'wire prepack'], repo);
    const original = JSON.parse(fs.readFileSync(path.join(repo, 'package.json'), 'utf8'));

    sh('npm', ['pack', '--dry-run'], repo);
    const after = JSON.parse(fs.readFileSync(path.join(repo, 'package.json'), 'utf8'));
    assert.deepStrictEqual(after.files, original.files,
      'a completed npm pack must leave package.json exactly as it was');
  });

  test('a tracked file in the publishable surface still ships (no over-blocking)', () => {
    const repo = makeRepo();
    fs.writeFileSync(path.join(repo, 'docs/adr/ADR-001-tracked.md'), 'tracked\n');
    git(['add', '-A'], repo);
    git(['commit', '-qm', 'add tracked adr'], repo);

    const { code, out } = runPrepack(repo);
    assert.strictEqual(code, 0, out);
    const after = packedPaths(repo);
    assert.ok(after.includes('docs/adr/ADR-001-tracked.md'),
      'a git-tracked document must still ship — the gate must not block the repo');
  });

  test('npm pack itself runs the gate and refuses a leaking tarball', () => {
    const repo = makeRepo();
    // Wire the gate into the fixture's package.json the way the real
    // repo does.
    const pkg = JSON.parse(fs.readFileSync(path.join(repo, 'package.json'), 'utf8'));
    pkg.scripts = { prepack: 'node scripts/prepack-guard.mjs' };
    fs.writeFileSync(path.join(repo, 'package.json'), JSON.stringify(pkg, null, 2));
    git(['add', '-A'], repo);
    git(['commit', '-qm', 'wire prepack'], repo);

    fs.writeFileSync(path.join(repo, 'docs/investor/probe.md'), 'hello\n');
    const out = sh('npm', ['pack', '--dry-run', '--json'], repo);
    const start = out.search(/[[{]/);
    const parsed = JSON.parse(out.slice(start));
    const entry = Array.isArray(parsed) ? parsed[0] : parsed;
    const paths = (entry.files || []).map((f) => f.path);
    assert.ok(!paths.some((p) => p.startsWith('docs/investor/')),
      `npm pack must not ship the investor file, got ${paths.filter((p) => p.includes('investor'))}`);
  });

  test('the gate writes to stderr only — npm --json must stay parseable', () => {
    const repo = makeRepo();
    fs.writeFileSync(path.join(repo, 'docs/adr/ADR-999-wip.md'), 'untracked wip\n');
    const pkg = JSON.parse(fs.readFileSync(path.join(repo, 'package.json'), 'utf8'));
    pkg.scripts = { prepack: 'node scripts/prepack-guard.mjs' };
    fs.writeFileSync(path.join(repo, 'package.json'), JSON.stringify(pkg, null, 2));
    git(['add', '-A'], repo);
    git(['commit', '-qm', 'wire prepack'], repo);

    const out = sh('npm', ['pack', '--dry-run', '--json'], repo);
    // The gate's own output must not precede the JSON array.
    assert.ok(out.trimStart().startsWith('['),
      `npm pack --json must start with '[', got: ${out.slice(0, 120)}`);
  });
});

// ─────────────────────────────────────────────────────────────────────────
// The CI gate (Hole 3)
// ─────────────────────────────────────────────────────────────────────────

describe('CI publication-surface gate', () => {
  test('it blocks a local-only document tree in the ref under review', () => {
    const repo = makeRepo();
    fs.mkdirSync(path.join(repo, 'docs/investor'), { recursive: true });
    fs.writeFileSync(path.join(repo, 'docs/investor/probe.md'), 'hello\n');
    git(['add', '-A'], repo);
    git(['commit', '-qm', 'add investor file'], repo);

    let code = 0;
    let out = '';
    try {
      out = sh('node', [path.join(repo, 'scripts/check-publication-surface.mjs'), '--ref', 'HEAD'], repo);
    } catch (e) {
      code = e.status === undefined ? -1 : e.status;
      out = `${e.stdout || ''}${e.stderr || ''}`;
    }
    assert.notStrictEqual(code, 0, `the CI gate must fail, got:\n${out}`);
    assert.match(out, /docs\/investor\/probe\.md/,
      'the gate must name the offending path');
  });

  test('it passes a clean tree', () => {
    const repo = makeRepo();
    fs.writeFileSync(path.join(repo, 'docs/adr/ADR-001-tracked.md'), 'tracked\n');
    git(['add', '-A'], repo);
    git(['commit', '-qm', 'clean'], repo);

    const out = sh('node', [path.join(repo, 'scripts/check-publication-surface.mjs'), '--ref', 'HEAD'], repo);
    assert.match(out, /publication surface is clean/, out);
  });

  test('it permits a path named by the allowlist IN THE REF', () => {
    const repo = makeRepo();
    fs.mkdirSync(path.join(repo, 'docs/investor'), { recursive: true });
    fs.writeFileSync(path.join(repo, 'docs/investor/published.md'), 'deliberate\n');
    fs.writeFileSync(
      path.join(repo, 'scripts/public-publish-allowlist.txt'),
      '# fixture allowlist\ndocs/investor/published.md\n'
    );
    git(['add', '-A'], repo);
    git(['commit', '-qm', 'allowlist one path'], repo);

    const out = sh('node', [path.join(repo, 'scripts/check-publication-surface.mjs'), '--ref', 'HEAD'], repo);
    assert.match(out, /publication surface is clean/, out);
  });

  test('the allowlist in the REF governs — an uncommitted allowlist does not', () => {
    const repo = makeRepo();
    fs.mkdirSync(path.join(repo, 'docs/investor'), { recursive: true });
    fs.writeFileSync(path.join(repo, 'docs/investor/probe.md'), 'hello\n');
    git(['add', '-A'], repo);
    git(['commit', '-qm', 'add investor file'], repo);

    // Allowlist written to the working tree but NOT committed.
    fs.writeFileSync(
      path.join(repo, 'scripts/public-publish-allowlist.txt'),
      'docs/investor/probe.md\n'
    );

    let code = 0;
    let out = '';
    try {
      out = sh('node', [path.join(repo, 'scripts/check-publication-surface.mjs'), '--ref', 'HEAD'], repo);
    } catch (e) {
      code = e.status === undefined ? -1 : e.status;
      out = `${e.stdout || ''}${e.stderr || ''}`;
    }
    assert.notStrictEqual(code, 0,
      `an uncommitted allowlist entry must not permit the path:\n${out}`);
  });
});

describe('escapeGlob (CodeQL js/incomplete-sanitization, alert 25)', () => {
  // The backslash is the glob language's OWN escape character. A path
  // containing one produced a pattern that did NOT match its own literal
  // path, so the negation failed to exclude the file it was written to
  // exclude and the local-only file SHIPPED in the npm tarball.
  test('a path containing a backslash produces a pattern that matches ITSELF', () => {
    const { Minimatch } = require('minimatch');
    const { escapeGlob } = require('../../../scripts/publication-surface.mjs');
    const literal = 'docs/we\\ird.md';
    const pattern = escapeGlob(literal);
    const mm = new Minimatch(pattern);
    assert.strictEqual(mm.match(literal), true,
      `the escaped pattern must match its own literal path: ${pattern}`);
  });

  test('a path containing a backslash does NOT match a different path', () => {
    const { Minimatch } = require('minimatch');
    const { escapeGlob } = require('../../../scripts/publication-surface.mjs');
    const pattern = escapeGlob('docs/we\\ird.md');
    const mm = new Minimatch(pattern);
    assert.strictEqual(mm.match('docs/weXird.md'), false,
      'the pattern must not match a path the backslash would otherwise swallow');
  });

  test('the other glob metacharacters are still escaped', () => {
    const { escapeGlob } = require('../../../scripts/publication-surface.mjs');
    assert.strictEqual(escapeGlob('docs/a*b.md'), 'docs/a\\*b.md');
    assert.strictEqual(escapeGlob('docs/a(b).md'), 'docs/a\\(b\\).md');
    assert.strictEqual(escapeGlob('docs/a[1].md'), 'docs/a\\[1\\].md');
  });
});
