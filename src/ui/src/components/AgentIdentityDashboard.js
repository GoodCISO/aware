import React, { useState, useEffect } from 'react';
import { Box, Typography, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Paper, Chip, Tooltip, IconButton } from '@mui/material';
import KeyIcon from '@mui/icons-material/VpnKey';
import FingerprintIcon from '@mui/icons-material/Fingerprint';
import StatusIndicator from './StatusIndicator';
import TrustGauge from './TrustGauge';
import { trustBandForTrustScore } from '../constants/operators';
import { formatTrustScore, normaliseTrustScore } from '../constants/trust-score.js';

const AgentIdentityDashboard = ({ agents = [] }) => {
  const [sortField, setSortField] = useState('declaredTrustScore');
  const [sortDir, setSortDir] = useState('desc');

  const sortedAgents = [...agents].sort((a, b) => {
    const aVal = a[sortField] ?? 0;
    const bVal = b[sortField] ?? 0;
    return sortDir === 'asc' ? (aVal > bVal ? 1 : -1) : (aVal < bVal ? 1 : -1);
  });

  return (
    <Box>
      <Box display="flex" justifyContent="space-between" alignItems="center" mb={3}>
        <Typography variant="h5" fontWeight={600}>Agent Identity Dashboard</Typography>
        <Typography variant="body2" color="text.secondary">
          {agents.length} registered agents · identity is a Hermes snapshot
          {agents[0]?.identityProvenance?.snapshotAt ? ` taken ${agents[0].identityProvenance.snapshotAt}` : ''},
          not a live feed · measured trust is an sr2am hourly aggregate
          {agents[0]?.freshness?.generatedAt ? ` generated ${agents[0].freshness.generatedAt}` : ''}
        </Typography>
      </Box>

      <TableContainer component={Paper} variant="outlined">
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Agent ID</TableCell>
              <TableCell>Name</TableCell>
              <TableCell>Status</TableCell>
              <TableCell>Declared Trust (not measured)</TableCell>
              <TableCell>Measured Trust — Hermes only</TableCell>
              <TableCell>Measured Trust — all-era (incl. OpenClaw)</TableCell>
              <TableCell>Capabilities</TableCell>
              <TableCell>Credentials</TableCell>
              <TableCell>Last Activity</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {sortedAgents.map((agent) => (
              <TableRow key={agent.id} hover>
                <TableCell>
                  <Box display="flex" alignItems="center" gap={1}>
                    <FingerprintIcon fontSize="small" color="primary" />
                    <Typography variant="body2" fontFamily="monospace">
                      {agent.id?.substring(0, 8)}...
                    </Typography>
                  </Box>
                </TableCell>
                <TableCell>{agent.name}</TableCell>
                <TableCell>
                  <StatusIndicator status={agent.status} />
                </TableCell>
                <TableCell>
                  {/* The gauge now lives in TrustGauge so the agent screen
                      and the Operators screen cannot drift apart. The
                      cut points (>80 high, >50 medium) and the colours
                      (success / warning / error) are unchanged, so this is
                      a ZERO-VISUAL-CHANGE for the agent screen. */}
                  <TrustGauge
                    value={normaliseTrustScore(agent.declaredTrustScore) * 100}
                    band={trustBandForTrustScore(agent.declaredTrustScore)}
                    entityKind="agent"
                    label={`Declared Trust (not measured): ${formatTrustScore(agent.declaredTrustScore)}`}
                  />
                </TableCell>
                <TableCell>
                  {agent.hermesTrust?.measuredTrustScore != null
                    ? `${formatTrustScore(agent.hermesTrust.measuredTrustScore)} · ${agent.hermesTrust.observations.success.toLocaleString()}✓/${agent.hermesTrust.observations.failure.toLocaleString()}✗`
                    : 'no Hermes evidence'}
                </TableCell>
                <TableCell>
                  {agent.measuredTrustScore != null
                    ? `${formatTrustScore(agent.measuredTrustScore)} · ${agent.observations.success.toLocaleString()}✓/${agent.observations.failure.toLocaleString()}✗ · ${(agent.observations.frameworks || []).join('+')}`
                    : 'no resolved observations'}
                </TableCell>
                <TableCell>
                  {agent.capabilities?.length
                    ? agent.capabilities.join(', ')
                    : <Typography variant="caption" color="text.secondary">None registered</Typography>}
                </TableCell>
                <TableCell>
                  <Tooltip title={agent.credentials ? 'Verified' : 'No credentials'}>
                    <IconButton size="small">
                      <KeyIcon fontSize="small" color={agent.credentials ? 'primary' : 'disabled'} />
                    </IconButton>
                  </Tooltip>
                </TableCell>
                <TableCell>
                  <Typography variant="caption" color="text.secondary">
                    {agent.lastActivity ? `${new Date(agent.lastActivity).toLocaleString()} (at snapshot)` : '—'}
                  </Typography>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    </Box>
  );
};

export default AgentIdentityDashboard;
