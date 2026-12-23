import React, { useCallback, useState } from 'react';
import { useAutoRefresh } from '../hooks/useAutoRefresh';
import { Box, Alert, CircularProgress } from '@mui/material';
import AgentIdentityDashboard from '../components/AgentIdentityDashboard';
import { agentAPI } from '../services/api';

const mapAgent = (a) => ({
  ...a,
  status: a.state || a.status || 'pending',
  constraintLevel: a.metadata?.constraintLevel || null,
  credentials: Boolean(a.credentials?.current) || a.metadata?.registered === true,
  lastActivity: a.lastSeenAt || a.updatedAt || null,
});
const agentList = (data) => (Array.isArray(data) ? data : data?.agents || []).map(mapAgent);

const AgentIdentityContainer = () => {
  const [agents, setAgents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const load = useCallback(() => agentAPI.list()
      .then((res) => setAgents(agentList(res.data)))
      .catch((err) => setError(err?.response?.data?.error || err.message || 'Failed to load agents'))
      .finally(() => setLoading(false)), []);
  useAutoRefresh(load);
  if (loading) return <Box display="flex" justifyContent="center" p={4}><CircularProgress /></Box>;
  if (error) return <Alert severity="error">Could not load agents: {error}</Alert>;
  return <AgentIdentityDashboard agents={agents} />;
};
export default AgentIdentityContainer;
