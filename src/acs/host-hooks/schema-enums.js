// src/acs/host-hooks/schema-enums.js
// Read an `enum` out of a vendored 0.8 schema document.
//
// The reason sets, the interception-point set and the decision set are not
// hard-coded in the adapter: they are read from the vendored schemas under
// docs/acs/schemas/agent-hooks-0.8/, so a schema bump is caught by the drift
// test rather than silently diverging from the pin.

'use strict';

const fs = require('node:fs');
const path = require('node:path');

const SCHEMA_DIR = path.join(__dirname, '..', '..', '..', 'docs', 'acs', 'schemas', 'agent-hooks-0.8');

/**
 * Read the top-level `enum` of a vendored schema file.
 *
 * @param {string} file - file name inside the agent-hooks-0.8 directory
 * @returns {ReadonlyArray<string>} the frozen enum values
 * @throws {Error} when the schema is missing, unreadable, or carries no enum
 */
function readEnum(file) {
  const p = path.join(SCHEMA_DIR, file);
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch (err) {
    throw new Error(`vendored 0.8 schema is unreadable: ${file}: ${err.message}`);
  }
  if (!Array.isArray(parsed.enum)) {
    throw new Error(`vendored schema ${file} has no enum; the pin is corrupt`);
  }
  return Object.freeze(parsed.enum.slice());
}

module.exports = { SCHEMA_DIR, readEnum };
