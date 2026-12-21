import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { ThemeProvider } from '@mui/material/styles';
import theme from '../styles/theme';
import DashboardContainer from './DashboardContainer';

jest.mock('../services/api', () => {
  const agent = (id, score, resolved, byFramework) => ({
    id, name: id, status: 'active', measuredTrustScore: score,
    observations: { resolved }, byFramework,
  });
  const fw = (resolved) => ({ observations: { resolved } });
  return {
    agentAPI: { list: async () => ({ data: { agents: [
      // Short chips: under the old flex row this 94% bar got a WIDER track
      // than the 97% bar below and rendered longer.
      agent('short-chips', 0.94, 12, { hermes: fw(12) }),
      agent('long-chips', 0.97, 123456, { hermes: fw(100000), openclaw: fw(23456) }),
    ], trustProvenance: null } }) },
    anomalyAPI: { getStats: async () => ({ data: { critical: 0 } }) },
    complianceAPI: { getPosture: async () => ({ data: null }) },
    constraintAPI: { list: async () => ({ data: null }) },
    historyAPI: { get: async () => ({ data: null }) },
    diaryAPI: { listEntries: async () => ({ data: null }) },
    healthAPI: { get: async () => ({ data: { version: '2.13.3' } }) },
  };
});

test('trust bars share one fixed 100% track regardless of chip width', async () => {
  const container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () => {
    createRoot(container).render(
      <ThemeProvider theme={theme}><DashboardContainer /></ThemeProvider>
    );
  });
  const bars = container.querySelectorAll('[role="progressbar"]');
  expect(bars).toHaveLength(2);
  expect(bars[0].getAttribute('aria-valuenow')).toBe('94');
  expect(bars[1].getAttribute('aria-valuenow')).toBe('97');
  // Identical row class => identical fixed grid columns => identical track
  // (100%) length; only the fill percentage differs.
  expect(bars[0].parentElement.className).toBe(bars[1].parentElement.className);
  expect(container.textContent).toContain('0%');
  expect(container.textContent).toContain('100%');
});
