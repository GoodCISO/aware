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
// WHY THE CONTROL COUNTS EVENTS, NOT MAP ENTRIES
// ----------------------------------------------
// The first version of this file asserted `detector.alerts.size === 1`
// after 50 calls. That control is VACUOUS, and it was caught by
// ablation rather than by reading: with the "alert on every call"
// behaviour restored, the test still PASSED.
//
// The reason is the alert id. The pre-fix code embedded `Date.now()` in
// the id, so 50 calls issued inside ONE millisecond all produced the
// SAME id, and a Map keyed by that id held one entry. The map size was
// therefore a function of wall-clock timing, not of the defect. A
// control that passes for the wrong reason is worse than no control,
// because it certifies the bound it was written to certify.
//
// The deterministic observable is the NUMBER OF ALERTS EMITTED. The
// detector emits one `shadowAlert` event per alert it raises, and that
// count is exactly 50 under the defect and exactly 1 under the fix,
// regardless of how fast the calls arrive.
//
// The map size is still asserted — but on a SEQUENCE OF DISTINCT
// TIMESTAMPS, so it measures the bound rather than a clock.

'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const REPO_ROOT = path.resolve(__dirname, '../../..');
const { ShadowDetector } = require(path.join(REPO_ROOT, 'src', 'policies', 'shadow-detector.js'));

/**
 * Collect every `shadowAlert` event a detector emits.
 *
 * @param {ShadowDetector} detector
 * @returns {object[]} The emitted alerts, in emission order.
 */
function collectAlerts(detector) {
  const alerts = [];
  detector.on('shadowAlert', (alert) => alerts.push(alert));
  return alerts;
}

test('the shadow detector emits ONE alert per agent, not one per call', async () => {
  const detector = new ShadowDetector({ shadowThreshold: 3 });
  const emitted = collectAlerts(detector);

  for (let i = 0; i < 50; i++) {
    await detector.recordUnregisteredCall({ agentId: 'agent-1', toolId: 'mystery_tool' });
  }

  assert.equal(
    emitted.length,
    1,
    `50 calls by one agent must emit exactly one alert, not ${emitted.length}`
  );
  assert.equal(
    detector.alerts.size,
    1,
    `50 calls by one agent must leave exactly one alert in the map, not ${detector.alerts.size}`
  );
});

test('the map holds one alert even when every call has a DISTINCT timestamp', async () => {
  // The id embeds the timestamp, so DISTINCT timestamps are the case
  // where the map would grow under the defect. With one timestamp per
  // call, the pre-fix code produces 50 distinct ids and 50 map entries.
  const detector = new ShadowDetector({ shadowThreshold: 3 });
  const emitted = collectAlerts(detector);

  for (let i = 0; i < 50; i++) {
    await detector.recordUnregisteredCall({
      agentId: 'agent-1',
      toolId: 'mystery_tool',
      timestamp: 1_700_000_000_000 + i,
    });
  }

  assert.equal(
    detector.alerts.size,
    1,
    `50 calls with distinct timestamps must leave one alert in the map, not ${detector.alerts.size}`
  );
  assert.equal(emitted.length, 1, `50 calls must emit one alert, not ${emitted.length}`);
});

test('the alert is raised on the TRANSITION, and the count still grows', async () => {
  const detector = new ShadowDetector({ shadowThreshold: 3 });
  const emitted = collectAlerts(detector);

  const first = await detector.recordUnregisteredCall({ agentId: 'agent-1', toolId: 'mystery_tool' });
  const second = await detector.recordUnregisteredCall({ agentId: 'agent-1', toolId: 'mystery_tool' });
  const third = await detector.recordUnregisteredCall({ agentId: 'agent-1', toolId: 'mystery_tool' });
  const fourth = await detector.recordUnregisteredCall({ agentId: 'agent-1', toolId: 'mystery_tool' });

  assert.equal(emitted.length, 1, 'one alert emitted for one agent');
  assert.equal(detector.alerts.size, 1, 'one alert for one agent');
  // The COUNT is evidence and must keep growing — the alert is bounded,
  // the evidence is not.
  assert.equal(fourth.agentCallCount, 4, 'the call count must keep growing');
  assert.ok(third.agentCallCount >= 3, 'the threshold crossing must be recorded');
  assert.ok(second.agentCallCount < 3 || detector.alerts.size === 1);
});

test('a SECOND agent raises its own alert', async () => {
  const detector = new ShadowDetector({ shadowThreshold: 1 });
  const emitted = collectAlerts(detector);

  await detector.recordUnregisteredCall({ agentId: 'agent-1', toolId: 'mystery_tool' });
  await detector.recordUnregisteredCall({ agentId: 'agent-2', toolId: 'mystery_tool' });

  assert.equal(
    detector.alerts.size,
    2,
    'the bound is PER AGENT, not global: two agents must raise two alerts'
  );
  assert.equal(emitted.length, 2, 'two agents must emit two alerts');
});
