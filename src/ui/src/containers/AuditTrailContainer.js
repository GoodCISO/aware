import React, { useEffect, useState } from 'react';
import { Box, Alert, CircularProgress } from '@mui/material';
import AuditTrailViewer from '../components/AuditTrailViewer';
import { auditAPI } from '../services/api';

const AuditTrailContainer = () => {
  const [decisions, setDecisions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  useEffect(() => {
    auditAPI.getTrail({ limit: 100 })
      .then((res) => setDecisions(res.data?.decisions || res.data?.records || []))
      .catch((err) => { setError(err); setDecisions([]); })
      .finally(() => setLoading(false));
  }, []);
  if (loading) return <Box display="flex" justifyContent="center" p={4}><CircularProgress /></Box>;
  return (
    <Box>
      {error && <Alert severity="error" sx={{ mb: 2 }}>Could not load the audit trail from the backend. No placeholder decisions are shown.</Alert>}
      {!error && decisions.length === 0 && <Alert severity="info" sx={{ mb: 2 }}>No decisions recorded in the audit chain yet.</Alert>}
      <AuditTrailViewer decisions={decisions} />
    </Box>
  );
};
export default AuditTrailContainer;
