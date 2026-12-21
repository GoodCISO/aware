// src/api/services/producer-state.js
// Freshness of the framework-agnostic audit/alert producer
// (scripts/produce-audit-alerts.py). The producer writes a small state
// file each poll; the API surfaces it so "0 alerts" can be told apart
// from "no producer has ever run". The legacy Hermes-named state file
// is a read fallback until the renamed producer first runs.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

function producerStateFile() {
  return process.env.AWARE_PRODUCER_STATE_FILE
    || path.join(os.homedir(), '.aware', 'data', 'audit-producer-state.json');
}

function producerFreshness(file = producerStateFile()) {
  const candidates = process.env.AWARE_PRODUCER_STATE_FILE ? [file]
    : [file, path.join(os.homedir(), '.aware', 'data',
      'hermes-audit-producer-state.json')];
  for (const candidate of candidates) {
    try {
      const state = JSON.parse(fs.readFileSync(candidate, 'utf8'));
      return {
        producer: 'sr2am',
        frameworkAgnostic: true,
        frameworksSeen: state.frameworksSeen || null,
        cadence: 'every 5 minutes',
        lastRunAt: state.lastRunAt || null,
        lastObservationId: state.lastObservationId ?? null,
        lastEventAt: state.lastEventAt || null,
        label: state.lastRunAt
          ? `sr2am producer (all frameworks) last polled ${state.lastRunAt}`
          : 'sr2am producer state unreadable',
      };
    } catch { /* try legacy state file */ }
  }
  return {
    producer: 'sr2am',
    frameworkAgnostic: true,
    frameworksSeen: null,
    cadence: 'every 5 minutes',
    lastRunAt: null,
    lastObservationId: null,
    lastEventAt: null,
    label: 'sr2am producer has not run yet',
  };
}

module.exports = { producerStateFile, producerFreshness };
