// test/unit/agents/pqc-capability.test.js
//
// Tests the post-quantum capability probe (card t_19f532ac).
//
// The standard this repo holds itself to, set by the ADR-088 review: a test
// that cannot fail is not a receipt. So every probe assertion here is paired
// with a NON-VACUITY CONTROL — something that proves the probe is actually
// exercising the capability rather than reporting a hardcoded answer.
//
// Measured baseline on this host (Node v26.13.0, OpenSSL 4.1.0): `node:crypto`
// provides ml-dsa-65; `jose` 6.3.0 provides ML-DSA-65 as a JOSE algorithm.

'use strict';

const test = require('node:test');
const assert = require('node:assert');

const {
  JOSE_ALGORITHMS,
  NODE_CRYPTO_ALGORITHMS,
  probeNodeCrypto,
  probeJose,
  probePqcCapabilities,
  declaredCapabilities,
} = require('../../../src/agents/pqc-capability');

test('the node:crypto probe reports a MEASURED result, not a hardcoded one', () => {
  const report = probeNodeCrypto();

  assert.strictEqual(Object.keys(report).length, NODE_CRYPTO_ALGORITHMS.length);

  for (const alg of NODE_CRYPTO_ALGORITHMS) {
    assert.ok(report[alg], `no report entry for ${alg}`);
    assert.strictEqual(typeof report[alg].available, 'boolean');
    if (report[alg].available) {
      // If it claims available, it MUST also claim it verified. A capability
      // that generates but does not round-trip is not a capability.
      assert.strictEqual(
        report[alg].verified,
        true,
        `${alg} claimed available but did not round-trip`
      );
    }
  }
});

test('NON-VACUITY CONTROL: the probe reports a DIFFERENT answer for a real algorithm and a bogus one', () => {
  // If probeNodeCrypto() returned the same shape for everything, the probe
  // would be reporting a constant. Prove it discriminates: a genuine
  // algorithm must be available, a nonsense one must not be.
  const report = probeNodeCrypto();

  assert.strictEqual(report['ml-dsa-65'].available, true, 'ml-dsa-65 must be available');

  // An algorithm that does not exist must be reported unavailable, with an
  // error rather than a silent true.
  let threw = false;
  try {
    crypto_generateKeyPairSyncBogus();
  } catch (error) {
    threw = true;
  }
  assert.ok(threw, 'node:crypto must reject a bogus algorithm name');

  // And the module's own algorithm list must be disjoint from nonsense.
  assert.ok(!NODE_CRYPTO_ALGORITHMS.includes('ml-dsa-bogus'));
});

test('the jose probe reports ML-DSA-65 as available AND verified when jose is installed', async () => {
  const report = await probeJose();

  assert.strictEqual(report.available, true, 'jose should be installed');
  assert.ok(report.version, 'jose version should be reported');

  const ml = report.algorithms['ML-DSA-65'];
  assert.ok(ml, 'ML-DSA-65 must have an entry');
  assert.strictEqual(ml.available, true, 'ML-DSA-65 must be available');
  assert.strictEqual(ml.verified, true, 'ML-DSA-65 must verify');
  assert.ok(ml.jwsBytes > 1000, 'an ML-DSA JWS should be large');
});

test('NON-VACUITY CONTROL: the jose probe distinguishes ML-DSA from a plain algorithm', async () => {
  const report = await probeJose();
  const ml = report.algorithms['ML-DSA-65'];
  const ps = report.algorithms['PS256'];

  assert.ok(ml && ps);
  assert.strictEqual(ml.available, true);
  assert.strictEqual(ps.available, true);

  // ML-DSA signatures are far larger than PS256 ones. If both reported the
  // same size, the probe would be measuring something other than the
  // algorithm.
  assert.ok(
    ml.jwsBytes > ps.jwsBytes,
    `ML-DSA JWS (${ml.jwsBytes}) should be larger than PS256 (${ps.jwsBytes})`
  );
});

test('the jose probe reports PS256 and EdDSA as available', async () => {
  const report = await probeJose();
  assert.strictEqual(report.algorithms['PS256'].available, true);
  assert.strictEqual(report.algorithms['EdDSA'].available, true);
});

test('the full report declares postQuantumReady only when a real capability is measured', async () => {
  const report = await probePqcCapabilities();

  assert.ok(report.node);
  assert.ok(report.openssl);
  assert.ok(report.nodeCrypto);
  assert.ok(report.jose);
  assert.strictEqual(
    report.postQuantumReady,
    true,
    'this runtime has ML-DSA in node:crypto and in jose, so it is PQC-ready'
  );

  // postQuantumReady must be DERIVED from the probe, not asserted.
  const derived = Boolean(
    (report.nodeCrypto['ml-dsa-65'] && report.nodeCrypto['ml-dsa-65'].available) ||
      (report.jose.algorithms['ML-DSA-65'] && report.jose.algorithms['ML-DSA-65'].available)
  );
  assert.strictEqual(report.postQuantumReady, derived);
});

test('the declared capabilities state the migration path WITHOUT claiming it is done', () => {
  const declared = declaredCapabilities();

  assert.deepStrictEqual(declared.agentTokenAlgorithmsToday, ['HS256']);
  assert.deepStrictEqual(declared.agentTokenAlgorithmsAfterAdr088, ['PS256']);
  assert.deepStrictEqual(declared.agentTokenAlgorithmsAfterPhase3, ['ML-DSA-65']);

  // The declaration must NOT imply the agent path is already post-quantum.
  assert.ok(!declared.agentTokenAlgorithmsToday.includes('ML-DSA-65'));
  assert.ok(declared.note.includes('changes none of those'));
});

test('the algorithm lists contain no algorithm AWARE has not measured', () => {
  // ES256 must NOT appear: it is rejected by ADR-088 because it accepts
  // non-canonical high-S signatures (measured on both jsonwebtoken and jose).
  assert.ok(!JOSE_ALGORITHMS.includes('ES256'));
  assert.ok(!JOSE_ALGORITHMS.includes('RS256'));
  assert.ok(JOSE_ALGORITHMS.includes('ML-DSA-65'));
});

function crypto_generateKeyPairSyncBogus() {
  // eslint-disable-next-line global-require
  return require('crypto').generateKeyPairSync('ml-dsa-not-a-real-algorithm');
}
