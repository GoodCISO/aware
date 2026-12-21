// src/api/services/producer-state.js
// Freshness of the Hermes audit/alert producer
// (scripts/produce-hermes-audit-alerts.py). The producer writes a small
// state file each poll; the API surfaces it so "0 alerts" can be told
// apart from "no producer has ever run".
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

function producerStateFile() {
  return process.env.AWARE_PRODUCER_STATE_FILE
    || path.join(os.homedir(), '.aware', 'data', 'hermes-audit-producer-state.json');
}

function producerFreshness(file = producerStateFile()) {
  try {
    const state = JSON.parse(fs.readFileSync(file, 'utf8'));
    return {
      producer: 'hermes-sr2am',
      cadence: 'every 5 minutes',
      lastRunAt: state.lastRunAt || null,
      lastObservationId: state.lastObservationId ?? null,
      lastEventAt: state.lastEventAt || null,
      label: state.lastRunAt
        ? `Hermes/sr2am producer last polled ${state.lastRunAt}`
        : 'Hermes/sr2am producer state unreadable',
    };
  } catch {
    return {
      producer: 'hermes-sr2am',
      cadence: 'every 5 minutes',
      lastRunAt: null,
      lastObservationId: null,
      lastEventAt: null,
      label: 'Hermes/sr2am producer has not run yet',
    };
  }
}

module.exports = { producerStateFile, producerFreshness };
