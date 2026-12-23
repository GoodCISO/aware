import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { ThemeProvider } from '@mui/material/styles';
import theme from '../styles/theme';
import AuditTrailViewer from './AuditTrailViewer';

test('renders hermes-tool-outcome audit entries without crashing', () => {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const decisions = Array.from({length: 25}, (_, i) => ({
    id: 'id-' + i,
    type: 'hermes-tool-outcome',
    agentId: 'auditor',
    agentName: 'auditor',
    decision: 'hermes-tool-outcome: terminal',
    reasoning: 'Historical backfill: outcome=failure',
    timestamp: '2026-12-21T01:28:04.272594+00:00',
  }));
  act(() => {
    createRoot(container).render(
      <ThemeProvider theme={theme}><AuditTrailViewer decisions={decisions} /></ThemeProvider>
    );
  });
  expect(container.textContent).toContain('Audit Trail Viewer');
  expect(container.textContent).toContain('hermes-tool-outcome: terminal');
});
