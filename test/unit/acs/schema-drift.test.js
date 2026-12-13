// test/unit/acs/schema-drift.test.js
// The vendored schemas must match the pinned upstream bytes.
//
// WHAT THIS GUARDS
// -----------------
// The adapter validates against the VENDORED schemas, not against the
// network. That is what makes the conformance claim reproducible, and it is
// also what makes it stale the moment upstream changes. This test fails when
// a vendored file no longer matches the pinned SHA-256, so a spec bump is a
// DELIBERATE act: the pin in docs/acs/VERSION is updated, the schemas are
// re-vendored, and this table is updated with them.
//
// The hash table is the authority. It is NOT read from docs/acs/VERSION,
// because a test that reads its expectation from the same file it is
// checking proves nothing.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const SCHEMA_DIR = path.join(__dirname, '..', '..', '..', 'docs', 'acs', 'schemas');

/**
 * The pinned SHA-256 of every vendored schema.
 *
 * Upstream: https://github.com/responsibleai/agent-control-spec
 * Tag:      v0.4.0-beta.2
 * Commit:   b11ae38b1bd53d299789c1724f4f94f80a0c6540
 *
 * The receipt schema comes from Agent Hooks, because ACS defines the receipt
 * by reference to AGENT-HOOKS-0.1 section 10.3 rather than shipping its own
 * copy. Commit: 7e13a74b34af30f2049d902cc656c247c81d2f95
 */
const PINNED_SHA256 = Object.freeze({
  'approval.schema.json': '780e4dd570b405f95a565a7080d0018808a26a698dbf76cd4988ac956b04ab43',
  'interception-record.schema.json': '82a08006a2e9b4b85277435c40c9a81d878c0456f8259b7a137ead7cadeaf3e5',
  'manifest.schema.json': '6a897f5930d500b470ba30369f530bdccd378aac080d8505d1ac4aca2007c570',
  'policy-input.schema.json': 'e0ee81de0f3f9fc2a98e3ef52966d888cc49c4eabe136cfe29b64bd71da38e38',
  'request.schema.json': 'bbbfe0893f11cd197133f9bd53602cdd4b702b19777de7fd1d99d4ae5c37c190',
  'reserved-reasons.json': 'd54b1de88c0d32bbc18244c10d1525ba4d7862f09ca522c0436fd81f91c66cdb',
  'result.schema.json': '9c7ba788ab8d2788bed5cfb805700db1446b717639fc6b858688efde4094fd72',
  'snapshot.schema.json': '4bb8dff18b67e3d10c8340e68548dbfea69a3dc6e96e8f1fcb869a16560b37b8',
  'verdict.schema.json': '57971b0178826bcb15e8e58d0c70f5137053e7420d37ef99c1ddf3623ffdefe8',

  // —— Agent Hooks 0.8 generated schemas (AH §10.2 pin) ——
  // Byte-identical to upstream spec/0.8/schema/generated/ at commit
  // b8f4440 (verified 2026-12-12). The golden identity file is upstream
  // conformance/golden/identity.json verbatim.
  'agent-hooks-0.8/AgentContext.json': '0ecb4ff684214ca0ce185e3199c4937f0d061250e220c1f16df357357022738c',
  'agent-hooks-0.8/AgentShutdownHookResponse.json': 'd231eebf2b0b8e6f52c232d4cbfb44524c7ccf97a07a0e6c3b3fc37a03ab0141',
  'agent-hooks-0.8/AgentShutdownRequest.json': '116e7afbc4f592876e9feb6a4fb2270505b13ca77db14b4a7e66aa5980b68ecf',
  'agent-hooks-0.8/AgentStartupHookResponse.json': '7d3ffbdf6732e0af4c997b9e861f4a99441656d62f0628712097b3a2384e0830',
  'agent-hooks-0.8/AgentStartupRequest.json': 'fd9037619e449dcb78feaf872d5cca2e60dbffeed533cdcb99260fc350fcb361',
  'agent-hooks-0.8/ApprovalRequest.json': '4d98f5cbb8377a2837e8348995369dcc0ae13ea692de9bd6cf0f6804312fe6f7',
  'agent-hooks-0.8/ApprovalResolution.json': 'f5758270045e543193e0e94fd1a39729cc23f4dd5f0f6405ef1130082827b959',
  'agent-hooks-0.8/DeclarationErrorCode.json': '902b49e2fcf8fe0be0a1973c268671ad128c721dda4a891b9a190e1fb23751bc',
  'agent-hooks-0.8/HostDeclaration.json': 'ffb67d6c8388d4c6aac1a661173199d10269a8774f59f75a9883d5c01e55b0b6',
  'agent-hooks-0.8/HostErrorReason.json': '849175524c1b9d20f19ba290a95cb6342257ff1e0b1ddb1eaf511cff0c22e98e',
  'agent-hooks-0.8/HostWarningReason.json': '4c6ce75e348f74f45e5812a86d358bb7ec6970170274025059d098417b4c2342',
  'agent-hooks-0.8/InputHookResponse.json': '34956b01f24c8bc640ad1a5a45e339532c1bf594f7182e69f59c4bd2cbc9c7f4',
  'agent-hooks-0.8/InputRequest.json': '4bf0af81f4b6bdeef7c039c06985c77decb2d01aa1985655a1281e71a0555bdf',
  'agent-hooks-0.8/InterceptionPoint.json': 'ec8c6a2e44a43cba5ca34c6ce0cd7d03f1a7ddf2f060fbc26f98b55d50f93018',
  'agent-hooks-0.8/InterceptionRecord.json': 'c6a7a8020614f890dd61afca56af87089beebe526a054012c4c3c6f7b7359da9',
  'agent-hooks-0.8/OutputHookResponse.json': 'ae37d0d794ec52a9fc822173dc211d923c1aad9b436a9bc5ef7732cb7739e38b',
  'agent-hooks-0.8/OutputRequest.json': '2e4ec49a820cb322a14c33520f3821379a8b6a19c26447173f744d58008a94f6',
  'agent-hooks-0.8/PostModelCallRequest.json': 'c72411ea2a6a6f17fcf7481d1e6cac760fa87714b74a0d3355192e0722b4cfb0',
  'agent-hooks-0.8/PostModelHookResponse.json': 'dc1c1e004c23a839859def83b5bcc11211fd3a16602db2162ec42b9fb21c92b3',
  'agent-hooks-0.8/PostToolCallRequest.json': '85a3536c453510ab8864ba1ce5beabd7dd772274ac64f868117d413016cc84ff',
  'agent-hooks-0.8/PostToolHookResponse.json': '4719b26642b7fbef8072f7495ce4428c98546a6b0b92b16b951e60b7c522d2d1',
  'agent-hooks-0.8/PreModelCallRequest.json': 'ec84604955aa66ff421c71d41a8590950d71da40333dd4d2302a56c35495a254',
  'agent-hooks-0.8/PreModelHookResponse.json': '23188791a0c981f43760a14cd742061cc8e651ddbc0f1b28db55185b378dd994',
  'agent-hooks-0.8/PreToolCallRequest.json': 'a80bb69bff60adfb7f050fc9a85c2139f684d6cf08d61469cd51b49b697fa46c',
  'agent-hooks-0.8/PreToolHookResponse.json': '00edc2a90ff945eefa31ad548cbc8c8472be2724703d3eadb778a8e2dfff6940',
  'agent-hooks-0.8/golden/identity.json': '160eb2f2886472e56bad59caa09b2431748c5b65c41fa99ef7930d7776255072',
});

/**
 * The pinned upstream versions, read from docs/acs/VERSION.
 *
 * The version file is a RECORD, not the authority for the hashes. It is
 * checked here so a version bump that forgets to update the hashes is
 * caught.
 */
const VERSION_FILE = path.join(__dirname, '..', '..', '..', 'docs', 'acs', 'VERSION');

test('acs drift: every vendored schema matches its pinned SHA-256', () => {
  const files = fs.readdirSync(SCHEMA_DIR).filter((f) => f.endsWith('.json'));
  const dir08 = path.join(SCHEMA_DIR, 'agent-hooks-0.8');
  const sub08 = fs.readdirSync(dir08).filter((f) => f.endsWith('.json'));
  const golden08 = fs.readdirSync(path.join(dir08, 'golden')).filter((f) => f.endsWith('.json'));
  const allFiles = files.concat(sub08.map((f) => `agent-hooks-0.8/${f}`))
    .concat(golden08.map((f) => `agent-hooks-0.8/golden/${f}`));
  assert.ok(allFiles.length > 0, 'no vendored schemas found');

  for (const file of allFiles) {
    const expected = PINNED_SHA256[file];
    assert.ok(
      expected,
      `${file} is vendored but has no pinned SHA-256. Either pin it or remove it.`,
    );
    const actual = crypto
      .createHash('sha256')
      .update(fs.readFileSync(path.join(SCHEMA_DIR, file)))
      .digest('hex');
    assert.equal(
      actual,
      expected,
      `${file} does not match the pinned upstream bytes. The spec pin moved; ` +
      're-vendor the schema and update PINNED_SHA256 deliberately.',
    );
  }
});

test('acs drift: every pinned schema is present on disk', () => {
  for (const file of Object.keys(PINNED_SHA256)) {
    assert.ok(
      fs.existsSync(path.join(SCHEMA_DIR, file)),
      `${file} is pinned but not vendored`,
    );
  }
});

test('acs drift: the VERSION file records the pinned release and commit', () => {
  const version = fs.readFileSync(VERSION_FILE, 'utf8');
  assert.match(version, /^SPEC_RELEASE_TAG=v0\.4\.0-beta\.2$/m);
  assert.match(
    version,
    /^SPEC_COMMIT=b11ae38b1bd53d299789c1724f4f94f80a0c6540$/m,
    'the pinned commit must match the one the schemas were taken from',
  );
  assert.match(version, /^SPEC_VERSION=0\.5\.0-alpha\.1$/m);
  assert.match(version, /^SPEC_VERSION_COMPAT=0\.4\.0-alpha\.1$/m);
  assert.match(
    version,
    /^AGENT_HOOKS_COMMIT=7e13a74b34af30f2049d902cc656c247c81d2f95$/m,
    'the receipt schema comes from Agent Hooks, so its commit must be pinned',
  );
});

test('acs drift: the vendored schemas parse as JSON', () => {
  for (const file of Object.keys(PINNED_SHA256)) {
    const parsed = JSON.parse(fs.readFileSync(path.join(SCHEMA_DIR, file), 'utf8'));
    assert.ok(parsed, `${file} must parse to an object`);
  }
});

test('acs drift: the MIT licence notice is present for the vendored material', () => {
  const acsDir = path.join(__dirname, '..', '..', '..', 'docs', 'acs');
  assert.ok(fs.existsSync(path.join(acsDir, 'LICENSE.acs')), 'the MIT notice must ship');
  const notice = fs.readFileSync(path.join(acsDir, 'LICENSE.acs'), 'utf8');
  assert.match(notice, /^MIT License/);
  assert.match(notice, /Copyright \(c\) Microsoft Corporation/);
  assert.ok(
    fs.existsSync(path.join(acsDir, 'VENDORED.md')),
    'the provenance file must ship',
  );
  const vendored = fs.readFileSync(path.join(acsDir, 'VENDORED.md'), 'utf8');
  for (const file of Object.keys(PINNED_SHA256)) {
    assert.ok(
      vendored.includes(file),
      `VENDORED.md must record the provenance of ${file}`,
    );
  }
});
