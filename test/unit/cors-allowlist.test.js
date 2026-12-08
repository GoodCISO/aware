// test/unit/cors-allowlist.test.js
//
// Advisory from AWARE v2.11.1 security review (C-step finding equivalent
// for the demo dashboard backend at src/server.js): the v1 API
// (src/api/index.js:91) and v2 gateway (src/gateway/server.js:144) had
// already moved off wildcard CORS, but src/server.js still used
// `cors()` with no options, defaulting to `Access-Control-Allow-Origin: *`.
// Wildcard CORS on a service that fronts authenticated endpoints
// removed the browser-side defense for users logged in to a malicious
// site.
//
// This test verifies the new explicit allowlist behavior on the demo
// dashboard backend. Pattern follows test/unit/gateway/cors-allowlist.test.js:
// spin up the server in-process on a random port, hit it with real
// fetch calls, verify response headers.

const test = require('node:test');
const assert = require('node:assert/strict');

// Force the test server to pick a random port (don't honor PORT from env).
delete process.env.PORT;

function loadServer() {
  // Require fresh so env changes between tests take effect.
  delete require.cache[require.resolve('../../src/server.js')];
  return require('../../src/server.js');
}

function startServer() {
  return new Promise((resolve, reject) => {
    const { app } = loadServer();
    const server = app.listen(0, '127.0.0.1', (err) => {
      if (err) return reject(err);
      const { port } = server.address();
      resolve({ server, port, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

function closeServer(server) {
  return new Promise((resolve) => server.close(() => resolve()));
}

// ─── Allowlist source-of-truth tests ───────────────────────────────────

test('cors: defaults to localhost:3001 when no env vars set', async (t) => {
  delete process.env.ALLOWED_ORIGINS;
  delete process.env.FRONTEND_URL;
  const { server, baseUrl } = await startServer();
  t.after(() => closeServer(server));

  // Preflight OPTIONS request from the default allowlist origin.
  // The server explicitly sets optionsSuccessStatus: 200 (matches v1
  // API + v2 gateway posture). Either 200 or 204 is valid per the CORS
  // spec — what matters is that Access-Control-Allow-Origin echoes
  // the allowed origin (NOT *).
  const res = await fetch(`${baseUrl}/api/agents`, {
    method: 'OPTIONS',
    headers: {
      'Origin': 'http://localhost:3001',
      'Access-Control-Request-Method': 'GET',
    },
  });
  assert.ok([200, 204].includes(res.status), `unexpected status ${res.status}`);
  assert.equal(res.headers.get('access-control-allow-origin'), 'http://localhost:3001');
  assert.equal(res.headers.get('access-control-allow-credentials'), 'true');
});

test('cors: rejects origins not in allowlist', async (t) => {
  delete process.env.ALLOWED_ORIGINS;
  delete process.env.FRONTEND_URL;
  const { server, baseUrl } = await startServer();
  t.after(() => closeServer(server));

  const res = await fetch(`${baseUrl}/api/agents`, {
    method: 'OPTIONS',
    headers: {
      'Origin': 'https://evil.example',
      'Access-Control-Request-Method': 'GET',
    },
  });
  // Either 204 without allow-origin header, or 403 — the contract is
  // that the response does NOT echo the disallowed origin.
  const allowed = res.headers.get('access-control-allow-origin');
  assert.ok(
    allowed !== 'https://evil.example' && allowed !== '*',
    `expected disallowed origin to NOT be echoed in Access-Control-Allow-Origin (got ${allowed})`,
  );
});

test('cors: ALLOWED_ORIGINS (comma-separated) is honored', async (t) => {
  process.env.ALLOWED_ORIGINS = 'https://app.example.com,https://admin.example.com';
  delete process.env.FRONTEND_URL;
  const { server, baseUrl } = await startServer();
  t.after(() => closeServer(server));

  const res = await fetch(`${baseUrl}/api/agents`, {
    method: 'OPTIONS',
    headers: {
      'Origin': 'https://app.example.com',
      'Access-Control-Request-Method': 'GET',
    },
  });
  assert.ok([200, 204].includes(res.status));
  assert.equal(res.headers.get('access-control-allow-origin'), 'https://app.example.com');
});

test('cors: FRONTEND_URL fallback (single origin) is honored when no list', async (t) => {
  delete process.env.ALLOWED_ORIGINS;
  process.env.FRONTEND_URL = 'https://frontend.example.com';
  const { server, baseUrl } = await startServer();
  t.after(() => closeServer(server));

  const res = await fetch(`${baseUrl}/api/agents`, {
    method: 'OPTIONS',
    headers: {
      'Origin': 'https://frontend.example.com',
      'Access-Control-Request-Method': 'GET',
    },
  });
  assert.ok([200, 204].includes(res.status));
  assert.equal(res.headers.get('access-control-allow-origin'), 'https://frontend.example.com');
});

test('cors: never emits wildcard Access-Control-Allow-Origin', async (t) => {
  // Belt-and-suspenders: regardless of env, the response must never
  // echo "*" because wildcard + credentials is forbidden by the CORS
  // spec and would re-introduce the regression.
  delete process.env.ALLOWED_ORIGINS;
  delete process.env.FRONTEND_URL;
  const { server, baseUrl } = await startServer();
  t.after(() => closeServer(server));

  for (const origin of ['http://localhost:3001', 'http://localhost:9999', 'https://attacker.tld']) {
    const res = await fetch(`${baseUrl}/api/agents`, {
      method: 'OPTIONS',
      headers: {
        'Origin': origin,
        'Access-Control-Request-Method': 'GET',
      },
    });
    const allowOrigin = res.headers.get('access-control-allow-origin');
    assert.notEqual(allowOrigin, '*', `wildcard CORS detected for origin ${origin}`);
  }
});

test('cors: empty ALLOWED_ORIGINS falls back to FRONTEND_URL or localhost:3001', async (t) => {
  // Defensive: empty env var (e.g., `ALLOWED_ORIGINS=`) should not
  // silently allow wildcard. The middleware falls through to FRONTEND_URL
  // or the dev-default localhost:3001.
  process.env.ALLOWED_ORIGINS = '';
  delete process.env.FRONTEND_URL;
  const { server, baseUrl } = await startServer();
  t.after(() => closeServer(server));

  const res = await fetch(`${baseUrl}/api/agents`, {
    method: 'OPTIONS',
    headers: {
      'Origin': 'http://localhost:3001',
      'Access-Control-Request-Method': 'GET',
    },
  });
  assert.equal(res.headers.get('access-control-allow-origin'), 'http://localhost:3001');
});

test('cors: getAllowedOrigins unit test — source-of-truth helper', async (t) => {
  // Unit-level coverage on the helper itself, independent of HTTP.
  // Each subtest snapshots the env so the global getAllowedOrigins
  // closure re-reads it.
  const cases = [
    {
      name: 'ALLOWED_ORIGINS wins over FRONTEND_URL',
      env: { ALLOWED_ORIGINS: 'https://a.example,https://b.example', FRONTEND_URL: 'https://frontend.example' },
      expected: ['https://a.example', 'https://b.example'],
    },
    {
      name: 'trims whitespace and drops empty entries',
      env: { ALLOWED_ORIGINS: ' https://a.example , , https://b.example ' },
      expected: ['https://a.example', 'https://b.example'],
    },
    {
      name: 'FRONTEND_URL fallback when no list',
      env: { FRONTEND_URL: 'https://frontend.example' },
      expected: ['https://frontend.example'],
    },
    {
      name: 'localhost:3001 default when no env vars set',
      env: {},
      expected: ['http://localhost:3001'],
    },
    {
      name: 'empty ALLOWED_ORIGINS falls through to FRONTEND_URL',
      env: { ALLOWED_ORIGINS: '', FRONTEND_URL: 'https://frontend.example' },
      expected: ['https://frontend.example'],
    },
    {
      name: 'empty ALLOWED_ORIGINS with no FRONTEND_URL uses default',
      env: { ALLOWED_ORIGINS: '' },
      expected: ['http://localhost:3001'],
    },
  ];

  for (const c of cases) {
    await t.test(c.name, () => {
      // Save/restore env around each case.
      const saved = { ...process.env };
      try {
        delete process.env.ALLOWED_ORIGINS;
        delete process.env.FRONTEND_URL;
        for (const [k, v] of Object.entries(c.env)) process.env[k] = v;

        // The function lives inside the module closure; load fresh.
        const { getAllowedOrigins } = loadServer();
        assert.deepEqual(getAllowedOrigins(), c.expected);
      } finally {
        process.env = saved;
      }
    });
  }
});
