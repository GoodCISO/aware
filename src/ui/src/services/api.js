import axios from 'axios';
import { API_BASE, DEBUG } from '../constants';

const api = axios.create({
  baseURL: API_BASE,
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// UI auth: JWT from /login, stored locally. No baked-in API key.
api.interceptors.request.use((config) => {
  const token = window.localStorage.getItem('aware_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});
export const authAPI = {
  login: (username, password) => axios.post('/login', { username, password }),
  logout: () => { window.localStorage.removeItem('aware_token'); window.localStorage.removeItem('aware_user'); },
};

// Request interceptor for logging
if (DEBUG) {
  api.interceptors.request.use((config) => {
    console.log(`[API] ${config.method?.toUpperCase()} ${config.url}`);
    return config;
  });
}

// Response interceptor for error handling
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const message = error.response?.data?.message || error.message || 'Unknown error occurred';
    if (DEBUG) {
      console.error(`[API Error] ${message}`);
    }
    if (error.response?.status === 401 && window.location.pathname !== '/login') {
      window.localStorage.removeItem('aware_token');
      window.location.assign('/login');
    }
    return Promise.reject(error);
  }
);

// Agent endpoints
export const agentAPI = {
  list: () => api.get('/agents'),
  getById: (id) => api.get(`/agents/${id}`),
  getIdentity: (id) => api.get(`/agents/${id}/identity`),
  getTrustScore: (id) => api.get(`/agents/${id}/trust-score`),
  // Framework totals, unattributed bucket, per-agent per-framework split.
  getTrustSummary: () => api.get('/agents/trust-summary'),
  getCapabilities: (id) => api.get(`/agents/${id}/capabilities`),
};

// Constraint endpoints
export const constraintAPI = {
  // v2.13: tiers derived server-side from the policy store + registry.
  list: () => api.get('/constraints'),
};

// Kill switch endpoints
export const killSwitchAPI = {
  revoke: (agentId, reason) => api.post(`/agents/${agentId}/revoke`, { reason }),
  emergencyShutdown: (agentId) => api.post(`/agents/${agentId}/emergency-shutdown`),
  bulkRevoke: (agentIds, reason) => api.post('/agents/bulk-revoke', { agentIds, reason }),
  listRevoked: () => api.get('/agents/revoked'),
  restore: (agentId) => api.post(`/agents/${agentId}/restore`),
};

// Anomaly endpoints
export const anomalyAPI = {
  // Real backend surface is /api/alerts, file-backed and fed by the
  // framework-agnostic sr2am producer (new failures/blocked outcomes).
  list: (params) => api.get('/alerts', { params }),
  getStats: async () => {
    const res = await api.get('/alerts', { params: { limit: 1000 } });
    const alerts = res.data?.alerts || [];
    const open = alerts.filter((a) => !a.resolved);
    return { data: { total: alerts.length, critical: open.filter((a) => a.level === 'ERROR' || a.level === 'CRITICAL').length } };
  },
};

// Compliance endpoints
//
// 2026-11-10 (scribe): these four calls pointed at the v1 mock backend's
// routes (/compliance/coverage, /compliance/readiness,
// /compliance/frameworks/:id/evidence). None of them exist in the live
// engine — src/api/routes/compliance.js exposes /frameworks,
// /frameworks/:frameworkId, /posture, /evidence, /gaps, /reports and the
// per-framework regulatory views. Every call returned 404, and the
// container's catch block replaced the result with invented numbers.
//
// The real shapes are:
//   /posture    → {overallScore, overallPercentage, overallStatus,
//                  frameworks:[{frameworkId, frameworkName, score, percentage,
//                  status, controlsAssessed, controlsTotal,
//                  compliantControls, nonCompliantControls, openGaps}],
//                  totalGaps, openGaps, criticalGaps}
//   /frameworks → {frameworks:[{id, name, version}]}
//   /evidence   → {totalEvidence, byStatus, byControl, collectors, schedules}
export const complianceAPI = {
  // Overall posture across every framework, plus per-framework posture.
  getPosture: () => api.get('/compliance/posture'),
  // Fully auto-detected assessment of every control (manual overrides).
  getAutoDetection: (params) => api.get('/compliance/auto-detection', { params }),
  // Framework catalogue. The per-framework control count lives on the
  // posture entry (controlsTotal), so this is metadata only.
  getFrameworks: () => api.get('/compliance/frameworks'),
  // One framework's controls with their assessment status.
  getFramework: (frameworkId) => api.get(`/compliance/frameworks/${frameworkId}`),
  // Evidence summary across all collectors.
  getEvidence: () => api.get('/compliance/evidence'),
  // Open gaps, optionally filtered.
  getGaps: (params) => api.get('/compliance/gaps', { params }),
  getGapStats: () => api.get('/compliance/gaps/stats'),
  // Reports.
  getReports: () => api.get('/compliance/reports'),
  getAuditReport: (id) => api.get(`/compliance/reports/${id}`),
};

// Diary endpoints (v1).
//
// The v1 diary store has no operator column -- the producer stringifies its
// payload into `content` -- so the Operators screen parses the operator
// identity and score back out of that JSON. See
// src/ui/src/constants/operators.js.
//
// `limit` is capped at 200 by the endpoint (min(limit, 200)).
export const diaryAPI = {
  listEntries: (params) => api.get('/diary/entries', { params }),
  getEntry: (id) => api.get(`/diary/entries/${id}`),
};

// Audit trail endpoints
export const auditAPI = {
  getTrail: (params) => api.get('/audit/trail', { params }),
  getByAgent: (agentId, params) => api.get(`/agents/${agentId}/audit`, { params }),
  getDecisionChain: (eventId) => api.get(`/audit/decisions/${eventId}/chain`),
  getRoutingLog: (agentId) => api.get(`/agents/${agentId}/routing`),
};

export const historyAPI={get:()=>api.get('/history')};
export const healthAPI={get:()=>axios.get('/health')};
export default api;
