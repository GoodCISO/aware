// src/api/routes/diary.js
// Diary entries produced from real sr2am observations by
// scripts/produce-diary.py (aggregates + recent observations, no raw
// params/prompts). This route only reads the produced file; if the
// producer has not run, it says so instead of inventing entries.
'use strict';

const express = require('express');
const fs = require('fs');
const os = require('os');
const path = require('path');

const router = express.Router();

function diaryFile() {
  return process.env.AWARE_DIARY_FILE
    || path.join(os.homedir(), '.aware', 'data', 'diary.jsonl');
}

function entries() {
  try {
    return fs.readFileSync(diaryFile(), 'utf8')
      .split('\n')
      .filter(Boolean)
      .flatMap((line) => {
        try { return [JSON.parse(line)]; } catch { return []; }
      });
  } catch {
    return [];
  }
}

function payloadOf(entry) {
  if (entry && typeof entry.content === 'string') {
    try { return JSON.parse(entry.content); } catch { return {}; }
  }
  return (entry && entry.content) || {};
}

router.get('/entries', (req, res) => {
  const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 200));
  const offset = Math.max(0, parseInt(req.query.offset, 10) || 0);
  let all = entries();
  if (req.query.agent) {
    all = all.filter((e) => payloadOf(e).agent_id === req.query.agent);
  }
  if (req.query.entity_kind) {
    all = all.filter((e) => payloadOf(e).entity_kind === req.query.entity_kind);
  }
  const newestFirst = [...all].reverse();
  let generatedAt = null;
  try { generatedAt = fs.statSync(diaryFile()).mtime.toISOString(); } catch { /* absent */ }
  res.json({
    freshness: {
      generatedAt,
      cadence: 'hourly',
      label: generatedAt
        ? `sr2am hourly aggregate, diary file written ${generatedAt}`
        : 'diary producer has not run yet',
    },
    entries: newestFirst.slice(offset, offset + limit),
    total: all.length,
    limit,
    offset,
    source: all.length ? 'diary.jsonl (sr2am producer)' : 'no diary producer records yet',
  });
});

router.get('/entries/:id', (req, res) => {
  const entry = entries().find((x) => String(x.id) === req.params.id);
  if (!entry) return res.status(404).json({ error: 'not found' });
  return res.json(entry);
});

module.exports = router;
