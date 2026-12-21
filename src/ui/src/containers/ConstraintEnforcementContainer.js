import React, { useCallback, useState } from 'react';
import { useAutoRefresh } from '../hooks/useAutoRefresh';
import { Box, Alert, CircularProgress } from '@mui/material';
import ConstraintEnforcementView from '../components/ConstraintEnforcementView';
import { agentAPI, constraintAPI } from '../services/api';

const mapAgent = (a) => ({
  ...a,
  status: a.state || a.status || 'pending',
  constraintLevel: a.metadata?.constraintLevel || null,
  credentials: Boolean(a.credentials?.current) || a.metadata?.registered === true,
  lastActivity: a.lastSeenAt || a.updatedAt || null,
});
const agentList = (data) => (Array.isArray(data) ? data : data?.agents || []).map(mapAgent);

const ConstraintEnforcementContainer = () => {
  const [constraints, setConstraints] = useState([]);
  const [agents, setAgents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const load = useCallback(() => Promise.all([constraintAPI.list(), agentAPI.list()])
      .then(([cRes, aRes]) => {
        const constraints = cRes.data?.constraints || [];
        const levelByAgent = Object.fromEntries(constraints.map((c) => [c.agentId, c.level]));
        setConstraints(constraints);
        setAgents(agentList(aRes.data).map((a) => ({ ...a, constraintLevel: levelByAgent[a.id] || a.constraintLevel })));
      })
      .catch((err) => setError(err?.response?.data?.error || err.message || 'Failed to load constraints'))
      .finally(() => setLoading(false)), []);
  useAutoRefresh(load);
  if (loading) return <Box display="flex" justifyContent="center" p={4}><CircularProgress /></Box>;
  if (error) return <Alert severity="error">Could not load constraints: {error}</Alert>;
  return (
    <Box>
      <Alert severity="info" sx={{ mb: 2 }}>Tiers are derived from the backend policy store and agent registry; T3/T4 require explicit declaration and are never inferred.</Alert>
      <ConstraintEnforcementView constraints={constraints} agents={agents} />
    </Box>
  );
};
export default ConstraintEnforcementContainer;
