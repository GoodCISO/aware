#!/usr/bin/env node
/**
 * scripts/seed-dev-users.js
 * 
 * Generates dev-only user fixtures at install/setup time.
 * These are NOT real users — they're test data for local development.
 * 
 * Usage: node scripts/seed-dev-users.js [--force]
 * Output: src/data/users.json (gitignored)
 *
 * Overwrite guard: if users.json already holds any non-fixture user
 * (e.g. a real admin provisioned on this machine), this script REFUSES
 * to overwrite it and exits non-zero. Re-seeding fixtures over a real
 * user store silently destroys real logins -- that happened on
 * 2026-12-21. Pass --force only if destroying the existing users is
 * really intended.
 * 
 * Security: This file is committed because it's the seeder SOURCE.
 * The OUTPUT (src/data/users.json) is gitignored and generated at install.
 * 
 * The hash values are SHA-512 of the literal strings "admin" and "user"
 * with a salt that defaults to a random UUID on first run. They are NOT
 * secrets — they're reproducible fixtures: setting SEED_DEV_SALT gives you
 * a known hash for reproducible dev environments; leaving it unset (the
 * default) generates a fresh random salt per `npm run seed:dev` run.
 *
 * The "random salt by default" choice is intentional (C309 / SEC-005):
 * a fixed committed salt + predictable passwords is a known anti-pattern
 * even for dev fixtures — anyone with repo access could rainbow-table it.
 * Random per-run salt preserves the install-time seeder pattern from A1
 * without baking a known salt into the public repo.
 * 
 * See: docs/security/history-rewrites.md for context on why this is the
 * install-time pattern (post-[date-redacted] privacy filter rollout).
 * See: RESULT-[date-redacted]-private-data-scrub-private-data-scrub.md for the C309 scrub.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// C309: salt now defaults to a random UUID per-run instead of a fixed
// committed value. Set SEED_DEV_SALT explicitly to get reproducible hashes
// across runs (useful for CI snapshot tests); leave unset for fresh salt
// every `npm run seed:dev` invocation.
const FIXTURE_SALT = process.env.SEED_DEV_SALT
  || crypto.randomUUID().replace(/-/g, '');

// SEC-005: refuse to run in
// production. The seed hashes are dev-only fixtures with predictable
// passwords (admin/user) — anyone reading the repo can compute them.
// Running this in production would create a real account with a known
// password. Fail-fast before any file write.
if (process.env.NODE_ENV === 'production') {
  // SEC-005: the seed hashes
  // are committed in source with predictable passwords (admin/user).
  // Running this in production would create real accounts with known
  // passwords. Refuse before any file write.
  console.error('FATAL: seed-dev-users.js cannot run in NODE_ENV=production. (SEC-005)');
  console.error('The seed users have predictable passwords (admin/user) committed in source.');
  console.error('Use a real provisioning flow in production (see docs/adr/ADR (internal)).');
  process.exit(1);
}

function hashPassword(password, salt) {
  return crypto.createHash('sha512')
    .update(password + ':' + salt)
    .digest('hex');
}

const users = [
  {
    id: '3496839d-a1a2-4fde-80f7-e3bc2facb7a8',
    username: 'admin',
    email: 'admin@example.com',
    passwordHash: hashPassword('admin', FIXTURE_SALT),
    salt: FIXTURE_SALT,
    role: 'admin',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    isActive: true,
  },
  {
    id: '0ea28946-3d11-4d8b-9eef-0ed699595cb9',
    username: 'user',
    email: 'user@example.com',
    passwordHash: hashPassword('user', FIXTURE_SALT),
    salt: FIXTURE_SALT,
    role: 'user',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    isActive: true,
  },
];

const outputPath = path.join(__dirname, '..', 'src', 'data', 'users.json');

// Overwrite guard (see header): refuse to clobber a user store that
// holds anyone other than the two dev fixtures, unless --force.
if (!process.argv.includes('--force') && fs.existsSync(outputPath)) {
  let existing = null;
  try {
    existing = JSON.parse(fs.readFileSync(outputPath, 'utf8')).users;
  } catch {
    existing = null; // unparseable: treat as unknown contents, do not clobber
  }
  const fixtureIds = new Set(users.map((u) => u.id));
  const fixtureNames = new Set(users.map((u) => u.username));
  const nonFixture = Array.isArray(existing)
    ? existing.filter((u) => !(fixtureIds.has(u.id) && fixtureNames.has(u.username)))
    : [{}];
  if (nonFixture.length > 0) {
    console.error(
      `REFUSING to overwrite ${outputPath}: it already contains ` +
      `${Array.isArray(existing) ? existing.length : 'unparseable'} user(s), ` +
      'including non-fixture accounts. Seeding dev fixtures would destroy ' +
      'real logins. Re-run with --force only if that is intended.'
    );
    process.exit(1);
  }
}
fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, JSON.stringify({ users }, null, 2) + '\n');
console.log(`✅ Wrote ${users.length} dev users to ${outputPath}`);
console.log('   These are TEST FIXTURES — never use for production.');
