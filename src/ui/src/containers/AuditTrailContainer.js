import React, { useCallback, useState } from 'react';
import { useAutoRefresh } from '../hooks/useAutoRefresh';
import { Box, Alert, CircularProgress } from '@mui/material';
import AuditTrailViewer from '../components/AuditTrailViewer';
import { auditAPI } from '../services/api';

const AuditTrailContainer = () => {
  const [decisions, setDecisions] = useState([]);
  const [meta, setMeta] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const load = useCallback(() => auditAPI.getTrail({ limit: 100 })
      .then((res) => { setDecisions(res.data?.decisions || res.data?.records || []); setMeta(res.data || null); })
      .catch((err) => { setError(err); setDecisions([]); })
      .finally(() => setLoading(false)), []);
  useAutoRefresh(load);
  if (loading) return <Box display="flex" justifyContent="center" p={4}><CircularProgress /></Box>;
  return (
    <Box>
      {error && <Alert severity="error" sx={{ mb: 2 }}>Could not load the audit trail from the backend. No placeholder decisions are shown.</Alert>}
      {!error && meta?.freshness?.label && <Alert severity="info" sx={{ mb: 2 }}>{meta.total ?? decisions.length} entries in the hash-chained audit log. {meta.freshness.label} — new failures/blocked outcomes from any framework are appended as audit entries.</Alert>}
      {!error && decisions.length === 0 && <Alert severity="info" sx={{ mb: 2 }}>No decisions recorded in the audit chain yet.</Alert>}
      <AuditTrailViewer decisions={decisions} />
    </Box>
  );
};
export default AuditTrailContainer;
