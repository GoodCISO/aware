// src/policies/tool-identity.js
// Map a host's tool name onto AWARE's catalogue names.
//
// WHY
// ---
// The tool catalogue (src/policies/tool-catalog.js) names tools with a
// `category:verb` shape: `exec:run`, `file:read`, `web_search`,
// `database:query`. Hosts name them differently: the OpenClaw plugin
// reports `exec`, `read`, `write`, `edit`, `web_fetch`.
//
// Without a mapping, every announced call lands on the "tool is not in the
// registry" branch and every call looks like a shadow candidate. That is
// not a shadow detector; it is a spelling mismatch wearing one.
//
// THIS IS A MAPPING, NOT AN ALLOWLIST
// -----------------------------------
// An unmapped name is NOT treated as safe. It resolves to itself, which is
// what the catalogue lookup then misses — correctly reporting an unknown
// tool as unknown. The mapping only ever moves a name CLOSER to a
// catalogue entry; it never invents one.
//
// The mapping is deliberately conservative and total: every input either
// maps to a catalogue name or maps to itself. There is no third outcome,
// so a new host tool cannot be silently swallowed.

'use strict';

const { DEFAULT_TOOLS } = require('./tool-catalog');

/**
 * Host tool name -> AWARE catalogue name.
 *
 * Keys are lower-cased. The catalogue names are the exact keys of
 * DEFAULT_TOOLS.
 */
const TOOL_NAME_MAP = Object.freeze({
  // Shell / command execution.
  exec: 'exec:run',
  shell: 'exec:run',
  bash: 'exec:bash',
  terminal: 'exec:run',

  // Filesystem.
  read: 'file:read',
  read_file: 'file:read',
  write: 'file:write',
  write_file: 'file:write',
  edit: 'file:write',
  edit_file: 'file:write',
  delete: 'file:delete',
  delete_file: 'file:delete',

  // Network.
  web_fetch: 'web_search',
  web_fetch_get: 'http_request:GET',
  fetch_url: 'http_request:GET',
  http_get: 'http_request:GET',
  http_post: 'http_request:POST',
  browser: 'browser:navigate',
  browser_navigate: 'browser:navigate',

  // Database.
  database_query: 'database:query',
  database_write: 'database:write',
  sql: 'database:query',

  // Messaging / agents.
  message: 'message:send',
  send_message: 'message:send',
  email: 'message:email',
  sessions_send: 'sessions_send',
  sessions_spawn: 'sessions_spawn',
  subagents_kill: 'subagents:kill',

  // Credentials.
  credential_read: 'credential:read',
  credential_write: 'credential:write',
});

/**
 * Resolve a host tool name to the catalogue name AWARE should look it up
 * under.
 *
 * @param {string} toolId - The tool name as the host reported it.
 * @returns {string} The catalogue name, or the input unchanged when there
 *          is no mapping for it.
 */
function resolveCatalogueToolName(toolId) {
  if (typeof toolId !== 'string') return toolId;
  const key = toolId.trim().toLowerCase();
  if (key.length === 0) return toolId;
  if (Object.prototype.hasOwnProperty.call(DEFAULT_TOOLS, key)) return key;
  return TOOL_NAME_MAP[key] || toolId;
}

/**
 * Is this name in the tool catalogue (after mapping)?
 *
 * @param {string} toolId - The tool name as the host reported it.
 * @returns {boolean}
 */
function isKnownCatalogueTool(toolId) {
  const resolved = resolveCatalogueToolName(toolId);
  return typeof resolved === 'string'
    && Object.prototype.hasOwnProperty.call(DEFAULT_TOOLS, resolved);
}

module.exports = {
  TOOL_NAME_MAP,
  resolveCatalogueToolName,
  isKnownCatalogueTool,
};
