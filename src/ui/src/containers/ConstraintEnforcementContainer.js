import React, { useEffect, useState } from 'react';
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
  useEffect(() => {
    Promise.all([constraintAPI.list(), agentAPI.list()])
      .then(([cRes, aRes]) => { setConstraints(cRes.data || []); setAgents(agentList(aRes.data)); })
      .catch((err) => setError(err?.response?.data?.error || err.message || 'Failed to load constraints'))
      .finally(() => setLoading(false));
  }, []);
  if (loading) return <Box display="flex" justifyContent="center" p={4}><CircularProgress /></Box>;
  if (error) return <Alert severity="error">Could not load constraints: {error}</Alert>;
  return (
    <Box>
      <Alert severity="info" sx={{ mb: 2 }}>No constraint policies are registered in the v2.12.6 backend; tiers below reflect real registered agents only.</Alert>
      <ConstraintEnforcementView constraints={constraints} agents={agents} />
    </Box>
  );
};
export default ConstraintEnforcementContainer;
