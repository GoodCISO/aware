import React, { useCallback, useState } from 'react';
import { useAutoRefresh } from '../hooks/useAutoRefresh';
import { Box, Alert, CircularProgress } from '@mui/material';
import AnomalyDetectionAlerts from '../components/AnomalyDetectionAlerts';
import { anomalyAPI } from '../services/api';

const LEVEL_TO_SEVERITY = { CRITICAL: 'critical', ERROR: 'critical', WARNING: 'warning', WARN: 'warning', INFO: 'info' };

const AnomalyDetectionContainer = () => {
  const [anomalies, setAnomalies] = useState([]);
  const [freshness, setFreshness] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const load = useCallback(() => anomalyAPI.list({ limit: 200 })
      .then((res) => {
        setFreshness(res.data?.freshness || null);
        const alerts = res.data?.alerts || [];
        setAnomalies(alerts.map((a) => ({
          id: a.id,
          title: a.message,
          description: a.message,
          severity: LEVEL_TO_SEVERITY[a.level] || 'info',
          agentId: a.source,
          detectedAt: a.timestamp,
          acknowledged: Boolean(a.resolved),
        })));
      })
      .catch((err) => { setError(err); setAnomalies([]); })
      .finally(() => setLoading(false)), []);
  useAutoRefresh(load);
  if (loading) return <Box display="flex" justifyContent="center" p={4}><CircularProgress /></Box>;
  return (
    <Box>
      {error && <Alert severity="error" sx={{ mb: 2 }}>Could not load alerts from the backend. No data is shown rather than placeholder data.</Alert>}
      {!error && anomalies.length === 0 && <Alert severity="success" sx={{ mb: 2 }}>No alerts recorded in the backend.{freshness?.label ? ` ${freshness.label} (polls sr2am, all frameworks, ${freshness.cadence}; new failures/blocked outcomes become alerts).` : ''}</Alert>}
      {!error && anomalies.length > 0 && freshness?.label && <Alert severity="info" sx={{ mb: 2 }}>{freshness.label}.</Alert>}
      <AnomalyDetectionAlerts anomalies={anomalies} />
    </Box>
  );
};
export default AnomalyDetectionContainer;
