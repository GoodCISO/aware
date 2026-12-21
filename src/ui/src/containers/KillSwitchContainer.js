import React, { useCallback, useState } from 'react';
import { useAutoRefresh } from '../hooks/useAutoRefresh';
import { Box, Alert, CircularProgress } from '@mui/material';
import KillSwitchControls from '../components/KillSwitchControls';
import { agentAPI, killSwitchAPI } from '../services/api';

const mapAgent = (a) => ({
  ...a,
  status: a.state || a.status || 'pending',
  constraintLevel: a.metadata?.constraintLevel || null,
  credentials: Boolean(a.credentials?.current) || a.metadata?.registered === true,
  lastActivity: a.lastSeenAt || a.updatedAt || null,
});
const agentList = (data) => (Array.isArray(data) ? data : data?.agents || []).map(mapAgent);

const KillSwitchContainer = () => {
  const [agents, setAgents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const load = useCallback(() => agentAPI.list()
      .then((res) => setAgents(agentList(res.data)))
      .catch((err) => setError(err?.response?.data?.error || err.message || 'Failed to load agents'))
      .finally(() => setLoading(false)), []);
  useAutoRefresh(load);
  const patch = (id, fields) => setAgents((prev) => prev.map((a) => a.id === id ? { ...a, ...fields } : a));
  const handleRevoke = async (agentId, reason) => { await killSwitchAPI.revoke(agentId, reason); patch(agentId, { status: 'revoked', revokedAt: new Date().toISOString(), revokeReason: reason }); };
  const handleRestore = async (agentId) => { await killSwitchAPI.restore(agentId); patch(agentId, { status: 'active' }); };
  const handleEmergencyShutdown = async (agentId) => { await killSwitchAPI.emergencyShutdown(agentId); patch(agentId, { status: 'shutdown' }); };
  if (loading) return <Box display="flex" justifyContent="center" p={4}><CircularProgress /></Box>;
  if (error) return <Alert severity="error">Could not load agents: {error}</Alert>;
  return <KillSwitchControls agents={agents} onRevoke={handleRevoke} onRestore={handleRestore} onEmergencyShutdown={handleEmergencyShutdown} />;
};
export default KillSwitchContainer;
