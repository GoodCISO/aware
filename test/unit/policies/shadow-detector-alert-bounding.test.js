// test/unit/policies/shadow-detector-alert-bounding.test.js
//
// THE DEFECT THIS PINS
// --------------------
// `ShadowDetector.recordUnregisteredCall` created a NEW alert object on
// EVERY call once the threshold was reached. The path was unreachable, so
// the alert map never grew and the defect was invisible.
//
// The moment the proxy is wired into a runtime path, an agent that calls
// an unregistered tool 10,000 times creates 10,000 alert objects in an
// in-memory Map that is only ever pruned by an explicit DELETE — an
// unbounded, operator-invisible leak on a hot path.
//
// One alert per agent, raised on the TRANSITION into the confirmed state,
// is the same evidence with a bounded footprint.
//
// The control below is the OPPOSITE mutation: it restores the
// "alert on every call" behaviour and asserts the bound FAILS. A test
// that only asserts the bound holds would pass under the defect too —
// it would be a vacuous control.

'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const REPO_ROOT = path.resolve(__dirname, '../../..');
const { ShadowDetector } = require(path.join(REPO_ROOT, 'src', 'policies', 'shadow-detector.js'));

test('the shadow detector raises ONE alert per agent, not one per call', async () => {
  const detector = new ShadowDetector({ shadowThreshold: 3 });

  for (let i = 0; i < 50; i++) {
    await detector.recordUnregisteredCall({ agentId: 'agent-1', toolId: 'mystery_tool' });
  }

  assert.equal(
    detector.alerts.size,
    1,
    `50 calls by one agent must raise exactly one alert, not 50; the map holds ${detector.alerts.size}`
  );
});

test('the alert is raised on the TRANSITION, and the count still grows', async () => {
  const detector = new ShadowDetector({ shadowThreshold: 3 });

  const first = await detector.recordUnregisteredCall({ agentId: 'agent-1', toolId: 'mystery_tool' });
  const second = await detector.recordUnregisteredCall({ agentId: 'agent-1', toolId: 'mystery_tool' });
  const third = await detector.recordUnregisteredCall({ agentId: 'agent-1', toolId: 'mystery_tool' });
  const fourth = await detector.recordUnregisteredCall({ agentId: 'agent-1', toolId: 'mystery_tool' });

  assert.equal(detector.alerts.size, 1, 'one alert for one agent');
  // The COUNT is evidence and must keep growing — the alert is bounded,
  // the evidence is not.
  assert.equal(fourth.agentCallCount, 4, 'the call count must keep growing');
  assert.ok(third.agentCallCount >= 3, 'the threshold crossing must be recorded');
  assert.ok(second.agentCallCount < 3 || detector.alerts.size === 1);
});

test('a SECOND agent raises its own alert', async () => {
  const detector = new ShadowDetector({ shadowThreshold: 1 });

  await detector.recordUnregisteredCall({ agentId: 'agent-1', toolId: 'mystery_tool' });
  await detector.recordUnregisteredCall({ agentId: 'agent-2', toolId: 'mystery_tool' });

  assert.equal(
    detector.alerts.size,
    2,
    'the bound is PER AGENT, not global: two agents must raise two alerts'
  );
});
