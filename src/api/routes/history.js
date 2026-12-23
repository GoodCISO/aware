// src/api/routes/history.js
// History summary produced by scripts/produce-diary.py from real sr2am
// aggregates (merged with any other recorded sources). Absence is
// reported as absence.
'use strict';

const express = require('express');
const fs = require('fs');
const os = require('os');
const path = require('path');

const router = express.Router();

router.get('/', (req, res) => {
  const file = process.env.AWARE_HISTORY_FILE
    || path.join(os.homedir(), '.aware', 'data', 'history-summary.json');
  try {
    const summary = JSON.parse(fs.readFileSync(file, 'utf8'));
    res.json({
      available: true,
      ...summary,
      freshness: {
        generatedAt: summary.generated || null,
        cadence: 'hourly',
        label: summary.generated
          ? `sr2am hourly aggregate, generated ${summary.generated}`
          : 'history summary has no generation timestamp',
      },
    });
  } catch {
    res.json({
      available: false,
      note: 'history summary not generated',
      freshness: { generatedAt: null, cadence: 'hourly', label: 'history producer has not run yet' },
    });
  }
});

module.exports = router;
