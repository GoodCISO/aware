// src/api/routes/alerts.js
// Alerts are file-backed (alerts.jsonl in the AWARE data directory) so
// they survive backend restarts and so the framework-agnostic
// audit/alert producer (scripts/produce-audit-alerts.py) can write real alerts without
// holding an API credential. POST remains for trusted internal emitters
// and appends to the same file. No mock seed data: an empty file is an
// honest zero, and the producer freshness field says whether anything
// is actually watching.
'use strict';

const express = require('express');
const crypto = require('node:crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { producerFreshness } = require('../services/producer-state');

const router = express.Router();

function alertsFile() {
  return process.env.AWARE_ALERTS_FILE
    || path.join(os.homedir(), '.aware', 'data', 'alerts.jsonl');
}

// In-memory POSTs from before file backing, kept only as a merge source
// for the current process; everything new is appended to the file.
const memoryAlerts = [];

let cache = { mtimeMs: -1, file: null, alerts: [] };

function loadFileAlerts(file = alertsFile()) {
  try {
    const stat = fs.statSync(file);
    if (cache.file === file && cache.mtimeMs === stat.mtimeMs) return cache.alerts;
    const alerts = fs.readFileSync(file, 'utf8')
      .split('\n')
      .filter(Boolean)
      .flatMap((line) => {
        try { return [JSON.parse(line)]; } catch { return []; }
      });
    cache = { mtimeMs: stat.mtimeMs, file, alerts };
    return alerts;
  } catch {
    return [];
  }
}

/** All alerts, newest first, deduplicated by id (file wins). */
function allAlerts() {
  const byId = new Map();
  for (const alert of [...memoryAlerts, ...loadFileAlerts()]) {
    if (alert && alert.id) byId.set(String(alert.id), alert);
  }
  return [...byId.values()].sort(
    (a, b) => String(b.timestamp || '').localeCompare(String(a.timestamp || '')));
}

function appendAlert(alert) {
  const file = alertsFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, JSON.stringify(alert) + '\n');
  cache = { mtimeMs: -1, file: null, alerts: [] };
  return alert;
}

// Get all alerts
router.get('/', (req, res) => {
  try {
    const { level, source, resolved, limit = 50, offset = 0 } = req.query;
    let filteredAlerts = allAlerts();
    if (level) {
      filteredAlerts = filteredAlerts.filter((alert) =>
        String(alert.level || '').toLowerCase() === level.toLowerCase());
    }
    if (source) {
      filteredAlerts = filteredAlerts.filter((alert) =>
        String(alert.source || '').toLowerCase().includes(source.toLowerCase()));
    }
    if (resolved !== undefined) {
      const resolvedBool = resolved === 'true';
      filteredAlerts = filteredAlerts.filter((alert) => alert.resolved === resolvedBool);
    }
    const paginatedAlerts = filteredAlerts.slice(
      parseInt(offset, 10) || 0,
      (parseInt(offset, 10) || 0) + (parseInt(limit, 10) || 50));
    res.json({
      alerts: paginatedAlerts,
      total: filteredAlerts.length,
      limit: parseInt(limit, 10),
      offset: parseInt(offset, 10),
      freshness: producerFreshness(),
    });
  } catch (error) {
    console.error('Error getting alerts:', error);
    res.status(500).json({ error: 'Failed to get alerts' });
  }
});

// Get a specific alert
router.get('/:id', (req, res) => {
  const alert = allAlerts().find((a) => String(a.id) === req.params.id);
  if (!alert) return res.status(404).json({ error: 'Alert not found' });
  return res.json(alert);
});

// Update an alert (e.g., mark as resolved). File-backed alerts are
// append-only history; resolution is recorded as a superseding row with
// the same id, which the dedupe merge prefers (later file row wins
// because loadFileAlerts preserves file order into the Map).
router.put('/:id', (req, res) => {
  try {
    const { resolved, message } = req.body;
    const existing = allAlerts().find((a) => String(a.id) === req.params.id);
    if (!existing) return res.status(404).json({ error: 'Alert not found' });
    const updated = { ...existing };
    if (resolved !== undefined) updated.resolved = resolved;
    if (message) updated.message = message;
    appendAlert(updated);
    res.json({ message: 'Alert updated successfully', alert: updated });
  } catch (error) {
    console.error('Error updating alert:', error);
    res.status(500).json({ error: 'Failed to update alert' });
  }
});

// Create a new alert (for external systems to report issues).
// A caller-supplied id/dedupeKey makes re-posts idempotent.
router.post('/', (req, res) => {
  try {
    const { level, source, message, id, dedupeKey } = req.body;
    if (!level || !source || !message) {
      return res.status(400).json({
        error: 'Alert must include level, source, and message',
      });
    }
    const alertId = id || dedupeKey || crypto.randomUUID();
    const existing = allAlerts().find((a) => String(a.id) === String(alertId));
    if (existing) {
      return res.status(200).json({ message: 'Alert already recorded', alert: existing, deduplicated: true });
    }
    const newAlert = {
      id: alertId,
      timestamp: new Date().toISOString(),
      level: String(level).toUpperCase(),
      source,
      message,
      resolved: false,
    };
    appendAlert(newAlert);
    return res.status(201).json({ message: 'Alert created successfully', alert: newAlert });
  } catch (error) {
    console.error('Error creating alert:', error);
    return res.status(500).json({ error: 'Failed to create alert' });
  }
});

// Test/ops helpers, attached without changing the router export shape.
router._allAlerts = allAlerts;
router._alertsFile = alertsFile;

module.exports = router;
