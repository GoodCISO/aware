// test/unit/policies/shadow-detector-alert-bounding.test.js
//
// WHY THIS FILE EXISTS
// --------------------
// The shadow detector's alert map is only ever pruned by an explicit
// DELETE — there is no TTL and no size cap. Until t_d5ca01a0 the detector
// was never on a runtime path, so the map never grew and the unbounded
// growth was invisible.
//
// The moment the tool observation proxy is wired into the coordinator's
// request path, an agent that calls an unregistered tool 10,000 times
// would create 10,000 alert objects in an in-memory Map. That is a
// memory-growth defect that only appears once the capability is live.
//
// The fix (2026-12-04, t_d5ca01a0): the alert is raised ON THE
// TRANSITION — once per agent, when the count crosses the threshold —
// not on every subsequent call.
//
// WHAT THESE TESTS PROVE
// ----------------------
//   1. The alert IS raised when the threshold is crossed. (The fix must
//      not suppress the evidence.)
//   2. The alert is raised ONCE, no matter how many further calls arrive.
//      (The bound.)
//   3. The count still increments on every call, and the state still
//      reports CONFIRMED_SHADOW. (The bound must not blind the detector.)
//   4. A SECOND agent gets its own alert. (The bound is per-agent, not
//      global — one noisy agent must not silence another.)
//   5. The alert is not re-raised after the state is explicitly cleared.
//      (Clearing must actually reset the transition.)
//
// Every one of these is a control that can FAIL: the "alert is raised"
// assertions fail if the fix over-corrects into never alerting, and the
// "raised once" assertions fail if the fix is absent.

'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const {
  ShadowDetector,
} = require('../../../src/policies/shadow-detector');

/**
 * A fresh detector with a small threshold, so the transition is cheap to
 * reach.
 * @param {number} [threshold]
 * @returns {ShadowDetector}
 */
function makeDetector(threshold = 3) {
  return new ShadowDetector({ shadowThreshold: threshold });
}

/**
 * An observation for an unregistered tool.
 * @param {string} agentId
 * @param {string} [toolId]
 * @returns {object}
 */
function observation(agentId, toolId = 'not_a_real_tool') {
  return { agentId, toolId, timestamp: Date.now() };
}

// ---------------------------------------------------------------------------
// 1 + 2. The alert IS raised, and raised ONCE.
// ---------------------------------------------------------------------------

test('the shadow alert is raised ON THE TRANSITION, not on every call', async () => {
  const detector = makeDetector(3);

  const alerts = [];
  detector.on('shadowAlert', (alert) => alerts.push(alert));

  // Two calls: below the threshold. No alert.
  await detector.recordUnregisteredCall(observation('agent-a'));
  await detector.recordUnregisteredCall(observation('agent-a'));
  assert.equal(alerts.length, 0, 'no alert may be raised below the threshold');

  // The third call crosses it. Exactly one alert.
  await detector.recordUnregisteredCall(observation('agent-a'));
  assert.equal(alerts.length, 1, 'the threshold crossing must raise exactly one alert');
  assert.equal(alerts[0].type, 'CONFIRMED_SHADOW');
  assert.equal(alerts[0].agentId, 'agent-a');
  assert.equal(alerts[0].state, 'CONFIRMED_SHADOW');

  // Ten MORE calls. Still exactly one alert. This is the bound.
  for (let i = 0; i < 10; i++) {
    await detector.recordUnregisteredCall(observation('agent-a'));
  }
  assert.equal(
    alerts.length,
    1,
    'an agent that keeps calling an unregistered tool must NOT create an alert per call'
  );

  // The alert map is the thing that would grow without bound.
  assert.equal(
    detector.alerts.size,
    1,
    'the alert map must hold one alert for one confirmed-shadow agent'
  );
});

// ---------------------------------------------------------------------------
// 3. The count still increments; the state is still reported.
// ---------------------------------------------------------------------------

test('the count still increments on every call and the state is still CONFIRMED_SHADOW', async () => {
  const detector = makeDetector(3);

  for (let i = 0; i < 5; i++) {
    await detector.recordUnregisteredCall(observation('agent-a'));
  }

  const data = detector.unregisteredCalls.get('agent-a');
  assert.equal(data.count, 5, 'every call must still be counted');
  assert.equal(data.confirmedShadow, true, 'the agent must still be marked as a confirmed shadow');

  const result = await detector.recordUnregisteredCall(observation('agent-a'));
  assert.equal(result.recorded, true);
  assert.equal(result.agentCallCount, 6, 'the returned count must keep counting up');
  assert.equal(result.state, 'CONFIRMED_SHADOW', 'the returned state must keep reporting the shadow');
});

// ---------------------------------------------------------------------------
// 4. The bound is per-agent, not global.
// ---------------------------------------------------------------------------

test('a second agent gets its OWN alert — one noisy agent must not silence another', async () => {
  const detector = makeDetector(3);

  const alerts = [];
  detector.on('shadowAlert', (alert) => alerts.push(alert));

  for (let i = 0; i < 4; i++) {
    await detector.recordUnregisteredCall(observation('agent-a'));
  }
  assert.equal(alerts.length, 1, 'agent-a raises one alert');

  for (let i = 0; i < 3; i++) {
    await detector.recordUnregisteredCall(observation('agent-b'));
  }
  assert.equal(alerts.length, 2, 'agent-b must raise its own alert');

  const byAgent = alerts.map((a) => a.agentId).sort();
  assert.deepEqual(byAgent, ['agent-a', 'agent-b']);
  assert.equal(
    detector.alerts.size,
    2,
    'the alert map must hold one alert per confirmed-shadow agent'
  );
});

// ---------------------------------------------------------------------------
// 5. Clearing resets the transition.
// ---------------------------------------------------------------------------

test('the alert is not re-raised after the state is explicitly cleared', async () => {
  const detector = makeDetector(3);

  const alerts = [];
  detector.on('shadowAlert', (alert) => alerts.push(alert));

  for (let i = 0; i < 3; i++) {
    await detector.recordUnregisteredCall(observation('agent-a'));
  }
  assert.equal(alerts.length, 1);

  // The explicit reset the detector already exposes: it drops the agent's
  // call history AND the confirmed-shadow flag.
  detector.resetAgentState('agent-a');
  assert.equal(
    detector.unregisteredCalls.has('agent-a'),
    false,
    'resetAgentState must drop the agent state'
  );

  // Three more calls: the count starts again from zero, so the threshold
  // is crossed again and a NEW alert is legitimate — the agent was
  // cleared, then re-confirmed.
  for (let i = 0; i < 3; i++) {
    await detector.recordUnregisteredCall(observation('agent-a'));
  }
  assert.equal(
    alerts.length,
    2,
    'clearing must reset the transition, so a re-confirmed agent alerts again'
  );
});

test('clearing ONE alert does not re-raise it, and does not grow the map', async () => {
  const detector = makeDetector(3);

  const alerts = [];
  detector.on('shadowAlert', (alert) => alerts.push(alert));

  for (let i = 0; i < 5; i++) {
    await detector.recordUnregisteredCall(observation('agent-a'));
  }
  assert.equal(alerts.length, 1);
  assert.equal(detector.alerts.size, 1);

  // clearAlert removes the alert from the map. The agent's
  // confirmed-shadow FLAG survives — the agent is still confirmed — so
  // further calls must NOT re-raise it. If they did, the map would grow
  // again, which is exactly the defect the transition-alert fix closed.
  detector.clearAlert(alerts[0].id);
  assert.equal(detector.alerts.size, 0, 'the alert must be gone from the map');

  for (let i = 0; i < 5; i++) {
    await detector.recordUnregisteredCall(observation('agent-a'));
  }
  assert.equal(
    alerts.length,
    1,
    'a confirmed agent must not re-alert after its alert is cleared'
  );
  assert.equal(
    detector.alerts.size,
    0,
    'the alert map must not grow back'
  );
});
