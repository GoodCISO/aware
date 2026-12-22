// test/unit/scripts/seed-dev-overwrite-guard.test.js
//
// The dev seeders must refuse to overwrite a store that holds real
// (non-fixture) users/agents unless --force is passed. On 2026-12-21
// seed-dev-users.js overwrote src/data/users.json and wiped the real
// admin login. These tests run copies of the scripts against a temp
// tree so the real data files are never touched.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const REPO = path.join(__dirname, '..', '..', '..');

function sandbox(scriptName, dataRel, contents) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aware-seed-guard-'));
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'src', 'data'), { recursive: true });
  fs.copyFileSync(path.join(REPO, 'scripts', scriptName), path.join(dir, 'scripts', scriptName));
  const dataPath = path.join(dir, dataRel);
  fs.writeFileSync(dataPath, JSON.stringify(contents, null, 2) + '\n');
  return { dir, dataPath, script: path.join(dir, 'scripts', scriptName) };
}

function run(script, args = []) {
  return spawnSync(process.execPath, [script, ...args], {
    env: { ...process.env, NODE_ENV: 'development' },
    encoding: 'utf8',
    timeout: 30_000,
  });
}

test('seed-dev-users refuses to overwrite a real user without --force', () => {
  const real = { users: [{ id: 'real-1', username: 'realadmin', role: 'admin' }] };
  const { dataPath, script } = sandbox('seed-dev-users.js', 'src/data/users.json', real);
  const before = fs.readFileSync(dataPath, 'utf8');
  const res = run(script);
  assert.notEqual(res.status, 0);
  assert.match(res.stderr, /REFUSING to overwrite/);
  assert.equal(fs.readFileSync(dataPath, 'utf8'), before, 'real users untouched');
});

test('seed-dev-users overwrites a real user only with --force', () => {
  const real = { users: [{ id: 'real-1', username: 'realadmin', role: 'admin' }] };
  const { dataPath, script } = sandbox('seed-dev-users.js', 'src/data/users.json', real);
  const res = run(script, ['--force']);
  assert.equal(res.status, 0, res.stderr);
  const users = JSON.parse(fs.readFileSync(dataPath, 'utf8')).users;
  assert.deepEqual(users.map((u) => u.username), ['admin', 'user']);
});

test('seed-dev-users re-seeds fixture-only store without --force', () => {
  const { dataPath, script } = sandbox('seed-dev-users.js', 'src/data/users.json', { users: [] });
  assert.equal(run(script).status, 0);
  // Second run: store now holds only fixtures, still allowed.
  const res = run(script);
  assert.equal(res.status, 0, res.stderr);
  assert.equal(JSON.parse(fs.readFileSync(dataPath, 'utf8')).users.length, 2);
});

test('seed-dev-agents refuses to overwrite a real registry without --force', () => {
  const real = { agents: [{ id: 'real-1', agentId: 'agent:hermes:coder' }] };
  const { dataPath, script } = sandbox('seed-dev-agents.js', 'src/data/agents.json', real);
  const before = fs.readFileSync(dataPath, 'utf8');
  const res = run(script);
  assert.notEqual(res.status, 0);
  assert.match(res.stderr, /REFUSING to overwrite/);
  assert.equal(fs.readFileSync(dataPath, 'utf8'), before, 'real registry untouched');
  assert.equal(run(script, ['--force']).status, 0);
});
