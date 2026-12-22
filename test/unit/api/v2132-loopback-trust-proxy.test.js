// test/unit/api/v2132-loopback-trust-proxy.test.js
// v2.13.2: the API binds loopback only by default and trusts
// X-Forwarded-* only from loopback proxies (frontend/Tailscale serve),
// so express-rate-limit no longer throws
// ERR_ERL_UNEXPECTED_X_FORWARDED_FOR on proxied requests.
process.env.SECRET_KEY = process.env.SECRET_KEY || 'test-secret-key-at-least-32-chars-long!!';

const { test, after } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const APIGateway = require('../../../src/api/index');

// The gateway module graph starts a metrics-collector flush timer that
// would keep this test process alive forever; stop it in teardown
// (same pattern as mandates-mount.test.js).
after(() => {
  try {
    const { getCollector } = require('../../../src/monitoring/metrics-collector.js');
    const collector = typeof getCollector === 'function' ? getCollector() : null;
    if (collector && typeof collector.stop === 'function') collector.stop();
  } catch { /* teardown must never mask a failure */ }
});

test('gateway binds 127.0.0.1 and accepts X-Forwarded-For from loopback', async () => {
  const gateway = new APIGateway({ port: 0, secretKey: process.env.SECRET_KEY });
  assert.equal(gateway.host, '127.0.0.1');
  await gateway.start();
  try {
    const addr = gateway.server.address();
    assert.equal(addr.address, '127.0.0.1');
    const res = await new Promise((resolve, reject) => {
      const req = http.request(
        {
          host: '127.0.0.1', port: addr.port, path: '/health',
          headers: { 'X-Forwarded-For': '100.64.0.1', 'X-Forwarded-Proto': 'https' },
        },
        (r) => { r.resume(); r.on('end', () => resolve(r)); }
      );
      req.on('error', reject);
      req.end();
    });
    assert.equal(res.statusCode, 200);
  } finally {
    gateway.server.closeAllConnections?.();
    await new Promise((resolve) => gateway.server.close(resolve));
  }
});
