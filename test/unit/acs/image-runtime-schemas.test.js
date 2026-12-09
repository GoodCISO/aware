// test/unit/acs/image-runtime-schemas.test.js
// An image must ship every path its runtime READS.
//
// WHAT THIS GUARDS
// -----------------
// src/acs/schemas.js loads the PINNED ACS JSON Schema documents from
// SCHEMA_DIR at runtime and THROWS when one is unreadable. The throw is
// caught by the fail-closed seam and turned into
// runtime_error:policy_output_invalid — so a missing schema directory
// does not crash the service, it makes POST /api/acs/evaluate deny
// EVERY request, identically to a correct deny. The surface is dead and
// indistinguishable from a healthy one.
//
// That happened twice in the same class:
//
//   - Dockerfile.gateway shipped src/acs but not docs/acs  (kanban
//     t_8dd6d748; /app/docs did not exist in the built image)
//   - the default Dockerfile copied src and scripts but not docs/acs
//     (the same fail-closed death on the `npm start` path)
//
// The lesson is not "add a COPY line"; it is that a Dockerfile's COPY set
// is a CONTRACT with the runtime, and nothing checked it. This test IS
// that check: for every Dockerfile, if the image ships the module that
// READS a path, the image must ship the path that is READ.
//
// STAGE-AWARE, IN ABSOLUTE PATHS
// ------------------------------
// The question is a RUNTIME question: does the image's filesystem
// contain the absolute path the running process will open? So the model
// is built in absolute paths:
//
//   - a context COPY (`COPY . .`) puts repo files at WORKDIR/<dst>/<path>
//   - a cross-stage COPY (`COPY --from=build /build/src ./src`) takes an
//     absolute path from the named stage and lands it at WORKDIR/<dst>
//
// The coordinator is why this matters: its runtime stage does
// `COPY --from=build /build/src ./src`, but its BUILD stage copies
// src/coordinator, src/config, src/policies … and NOT src/acs. A parser
// that read the runtime stage alone would conclude the coordinator ships
// src/acs and would then demand docs/acs of it too.
//
// WHAT IT DOES NOT DO
// -------------------
// It does not build an image. It models the COPY set and compares it
// against the runtime read paths. The docker build probe is a separate,
// manual receipt (the card's AC2).
//
// NON-VACUITY
// ----------
// The rule is conditional ("if the module ships, the data ships"), so a
// Dockerfile that ships neither must not fail the suite. The
// vacuity-guard test below asserts that the rule actually has TEETH:
// it mutates the parsed COPY set to remove the schema COPY and asserts
// the check then FAILS for the images it is supposed to cover.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');

/**
 * Every Dockerfile in the repo that builds a runtime image.
 */
const DOCKERFILES = ['Dockerfile', 'Dockerfile.gateway', 'Dockerfile.coordinator'];

// ─── Dockerfile model ───────────────────────────────────────────────

/**
 * Parse a Dockerfile into stages, each with its WORKDIR and its COPY
 * instructions.
 */
function parseDockerfile(text) {
  const stages = [];
  let current = null;
  let pending = null;

  const flush = () => {
    if (!pending) return;
    const instruction = pending.join(' ').replace(/\\\s*/g, ' ').trim();
    pending = null;
    if (!instruction) return;
    if (/^FROM\s/i.test(instruction)) {
      const m = instruction.match(/^FROM\s+(?:--platform=\S+\s+)?(\S+)(?:\s+AS\s+(\S+))?/i);
      if (m) {
        current = {
          base: m[1],
          name: m[2] ? m[2].toLowerCase() : `stage${stages.length}`,
          workdir: '/',
          copies: [],
        };
        stages.push(current);
      }
      return;
    }
    if (!current) return;
    if (/^WORKDIR\s/i.test(instruction)) {
      const wd = instruction.replace(/^WORKDIR\s+/i, '').trim();
      current.workdir = wd.startsWith('/') ? wd : path.posix.join(current.workdir, wd);
      return;
    }
    if (/^COPY\s/i.test(instruction)) {
      const tokens = instruction
        .replace(/^COPY\s+/i, '')
        .split(/\s+/)
        .filter(Boolean);
      let fromStage = null;
      const rest = [];
      for (const t of tokens) {
        const m = t.match(/^--from=(\S+)$/);
        if (m) fromStage = m[1].toLowerCase();
        // Every other `--flag` (--chown, --chmod, --link, ...) is an
        // OPTION, not a path. Leaving one in the path list makes the
        // source list nonsense.
        else if (!t.startsWith('--')) rest.push(t);
      }
      if (rest.length < 2) return;
      const src = rest.slice(0, -1);
      const dst = rest[rest.length - 1];
      current.copies.push({ fromStage, src, dst });
    }
  };

  for (const rawLine of text.split('\n')) {
    const line = rawLine.replace(/\r$/, '');
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      if (!pending) continue;
      flush();
      continue;
    }
    if (pending) {
      pending.push(trimmed);
      if (trimmed.endsWith('\\')) continue;
      flush();
      continue;
    }
    if (trimmed.endsWith('\\')) {
      pending = [trimmed];
      continue;
    }
    pending = [trimmed];
    flush();
  }
  flush();

  return stages;
}

/**
 * The absolute destination of a COPY in a stage.
 */
function dstAbs(stage, dst) {
  if (dst.startsWith('/')) return path.posix.normalize(dst);
  return path.posix.normalize(path.posix.join(stage.workdir, dst));
}

/**
 * Is `abs` under `prefix`? A prefix of '/' is the root and matches all.
 */
function under(abs, prefix) {
  if (prefix === '/' || prefix === '') return true;
  return abs === prefix || abs.startsWith(prefix + '/');
}

/**
 * Every repo file under `relDir`, as repo-relative POSIX paths.
 */
function repoFilesUnder(relDir) {
  // `.` and `./` mean the whole repo root.
  const norm = relDir === '' || relDir === '.' ? '' : relDir;
  const abs = path.join(REPO_ROOT, norm);
  const out = [];
  const walk = (dir, rel) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const childRel = rel === '' ? e.name : `${rel}/${e.name}`;
      if (e.isDirectory()) walk(path.join(dir, e.name), childRel);
      else if (e.isFile()) out.push(childRel);
    }
  };
  walk(abs, norm);
  return out;
}

/**
 * The FILESYSTEM of a stage: a map from absolute path in the stage to
 * the repo-relative path it came from (null when it did not come from
 * the repo context — e.g. an installed dependency).
 *
 * `memo` caches a completed stage's filesystem. `stack` is the set of
 * stages currently being resolved, and is what stops a stage that copies
 * from ITSELF from recursing forever.
 */
function stageFiles(stages, stage, memo = new Map(), stack = new Set()) {
  if (memo.has(stage.name)) return memo.get(stage.name);
  if (stack.has(stage.name)) return new Map();
  stack.add(stage.name);

  const files = new Map();

  for (const copy of stage.copies) {
    const dst = dstAbs(stage, copy.dst);

    if (copy.fromStage) {
      const srcStage = stages.find((s) => s.name === copy.fromStage);
      if (!srcStage) continue;
      const srcAbs = copy.src[0].startsWith('/')
        ? path.posix.normalize(copy.src[0])
        : path.posix.normalize(path.posix.join(srcStage.workdir, copy.src[0]));
      const srcFiles = stageFiles(stages, srcStage, memo, stack);
      for (const [abs, repoPath] of srcFiles) {
        if (!under(abs, srcAbs)) continue;
        const suffix = abs.slice(srcAbs.length).replace(/^\//, '');
        const landed = suffix ? path.posix.join(dst, suffix) : dst;
        files.set(landed, repoPath);
      }
      continue;
    }

    // From the build context. The source is a repo path.
    for (const src of copy.src) {
      const srcRel = src.replace(/^\.\//, '').replace(/\/$/, '');
      const relFiles = repoFilesUnder(srcRel);
      // When the source is the repo root, the copied file's path IS its
      // suffix under the destination.
      const suffixOf = (rel) => {
        if (srcRel === '' || srcRel === '.') return rel;
        return rel.slice(srcRel.length + 1);
      };
      for (const rel of relFiles) {
        const suffix = suffixOf(rel);
        files.set(suffix ? path.posix.join(dst, suffix) : dst, rel);
      }
    }
  }

  stack.delete(stage.name);
  memo.set(stage.name, files);
  return files;
}

/**
 * The final image of a Dockerfile: its filesystem.
 */
function imageFiles(dockerfileText) {
  const stages = parseDockerfile(dockerfileText);
  if (stages.length === 0) return { workdir: '/', files: new Map() };
  const finalStage = stages[stages.length - 1];
  return { workdir: finalStage.workdir, files: stageFiles(stages, finalStage) };
}

// ─── The runtime read paths ─────────────────────────────────────────

/**
 * The runtime READ path, derived from the module that reads it.
 *
 * SCHEMA_DIR is read from src/acs/schemas.js itself rather than
 * hard-coded here: a test that hard-codes the expectation it is
 * checking proves less than one that reads the authority. The module
 * EXPORTS SCHEMA_DIR precisely so a consumer can find out where the
 * runtime looks.
 */
function runtimeReadPaths() {
  const schemasFile = path.join(REPO_ROOT, 'src', 'acs', 'schemas.js');
  const schemasModule = require(schemasFile);
  assert.ok(
    typeof schemasModule.SCHEMA_DIR === 'string' && schemasModule.SCHEMA_DIR.length > 0,
    'src/acs/schemas.js must export the SCHEMA_DIR it reads'
  );
  const dir = path.resolve(REPO_ROOT, schemasModule.SCHEMA_DIR);
  assert.ok(
    fs.existsSync(dir),
    `the schema directory the runtime reads (${dir}) must exist in the repo`
  );
  return {
    dir,
    // The repo-relative path of the module that READS.
    modulePath: 'src/acs/schemas.js',
    // The schema dir RELATIVE to the reader module's directory — this is
    // what makes the check independent of the image's WORKDIR.
    dirRelToModule: path
      .relative(path.dirname(schemasFile), dir)
      .split(path.sep)
      .join('/'),
    // A concrete file under the directory, used for the membership probes.
    dirFileRel: path
      .relative(REPO_ROOT, path.join(dir, 'policy-input.schema.json'))
      .split(path.sep)
      .join('/'),
  };
}

/**
 * Where the reader module lands in the image, as an absolute path.
 */
function readerAbsIn(image, reads) {
  for (const [abs, repoPath] of image.files) {
    if (repoPath === reads.modulePath) return abs;
  }
  return null;
}

/**
 * The absolute path the runtime will OPEN for the schema directory,
 * derived from where the reader module landed.
 */
function schemaDirAbsIn(image, reads) {
  const readerAbs = readerAbsIn(image, reads);
  if (!readerAbs) return null;
  const readerDir = path.posix.dirname(readerAbs);
  return path.posix.normalize(path.posix.join(readerDir, reads.dirRelToModule));
}

/**
 * Does the image ship the module which READS the schema directory?
 */
function imageShipsReader(image, reads) {
  return readerAbsIn(image, reads) !== null;
}

/**
 * Does the image ship the schema directory the runtime reads?
 */
function imageShipsSchemas(image, reads) {
  const dirAbs = schemaDirAbsIn(image, reads);
  if (!dirAbs) return false;
  for (const abs of image.files.keys()) {
    if (abs === dirAbs || abs.startsWith(dirAbs + '/')) return true;
  }
  return false;
}

// ─── The rule ────────────────────────────────────────────────────────

test('acs image: every Dockerfile that ships the ACS schema READER also ships the schemas it reads', () => {
  const reads = runtimeReadPaths();

  let checked = 0;
  for (const name of DOCKERFILES) {
    const file = path.join(REPO_ROOT, name);
    if (!fs.existsSync(file)) continue;
    const image = imageFiles(fs.readFileSync(file, 'utf8'));

    if (!imageShipsReader(image, reads)) continue;
    checked += 1;

    assert.ok(
      imageShipsSchemas(image, reads),
      `${name} ships ${reads.modulePath}, which READS ${reads.dirRelToModule} at ` +
        `runtime, but ${name} does not ship that directory. Every ACS evaluation ` +
        'in that image fails closed with runtime_error:policy_output_invalid — the ' +
        'surface is dead and indistinguishable from a correct deny.'
    );
  }

  // The rule must have been applied to at least one image, or this test
  // asserts nothing. If this ever trips, a Dockerfile was renamed or the
  // COPY set changed shape and the parser needs revisiting.
  assert.ok(
    checked > 0,
    'no Dockerfile ships the ACS schema reader — the rule found nothing to check'
  );
});

test('acs image: the rule has TEETH (removing the schema COPY makes it fail)', () => {
  const reads = runtimeReadPaths();
  const file = path.join(REPO_ROOT, 'Dockerfile.gateway');
  const text = fs.readFileSync(file, 'utf8');

  // The positive case: the real file satisfies the rule.
  const image = imageFiles(text);
  assert.ok(
    imageShipsReader(image, reads),
    'Dockerfile.gateway must ship the ACS schema reader'
  );
  assert.ok(
    imageShipsSchemas(image, reads),
    'Dockerfile.gateway must ship the schema directory the runtime reads'
  );

  // The negative case: strip the schema COPY and the rule MUST fail.
  const stripped = text
    .split('\n')
    .filter((l) => !/^COPY\b.*\s\.\/docs\/acs\s*$/.test(l.trim()))
    .join('\n');
  assert.notEqual(
    stripped,
    text,
    'the mutation removed nothing — the COPY line was not found, so the rule is untested'
  );
  const strippedImage = imageFiles(stripped);
  assert.ok(
    imageShipsReader(strippedImage, reads),
    'the mutation must not remove the schema READER, or the rule would not apply'
  );
  assert.equal(
    imageShipsSchemas(strippedImage, reads),
    false,
    'the rule must FAIL once the schema COPY is removed — otherwise it is vacuous'
  );
});

test('acs image: the default Dockerfile ships the schemas its npm start path reads', () => {
  // The default image runs `npm start` = node src/api/index.js, which
  // mounts the ACS router (src/api/index.js:13, :335). It is the image
  // whose runtime reads the schemas on EVERY ACS request, and it was the
  // second image in this defect class.
  const reads = runtimeReadPaths();
  const image = imageFiles(fs.readFileSync(path.join(REPO_ROOT, 'Dockerfile'), 'utf8'));
  assert.ok(
    imageShipsReader(image, reads),
    'the default Dockerfile must ship src/acs (its CMD is npm start = node src/api/index.js)'
  );
  assert.ok(
    imageShipsSchemas(image, reads),
    'the default Dockerfile must ship the ACS schema directory the runtime reads'
  );
});

test('acs image: the coordinator image does not ship the ACS reader, so the rule does not fire on it', () => {
  // The coordinator's runtime stage does `COPY --from=build /build/src ./src`,
  // and its BUILD stage copies src/coordinator, src/config, src/policies etc
  // — but NOT src/acs. So the coordinator does not read the schemas, and the
  // rule must NOT demand docs/acs of it. This is the negative case that
  // keeps the rule from being a blunt "every image must ship docs".
  //
  // It is also the check that the stage model is real: a parser that read
  // the runtime stage alone would see `COPY --from=build /build/src ./src`
  // and wrongly conclude the coordinator ships src/acs.
  const reads = runtimeReadPaths();
  const image = imageFiles(
    fs.readFileSync(path.join(REPO_ROOT, 'Dockerfile.coordinator'), 'utf8')
  );
  assert.equal(
    imageShipsReader(image, reads),
    false,
    'the coordinator must not ship the ACS schema reader — if it now does, the ' +
      'rule SHOULD fire on it and this expectation must be revisited'
  );
  assert.equal(
    imageShipsSchemas(image, reads),
    false,
    'the coordinator must not ship the ACS schemas — nothing in it reads them'
  );
});
