import React, { useEffect, useState } from 'react';
import { Box, Typography, Grid, Alert, Card, CardContent, LinearProgress, Chip } from '@mui/material';
import SecurityIcon from '@mui/icons-material/Security';
import WarningIcon from '@mui/icons-material/Warning';
import VerifiedUserIcon from '@mui/icons-material/VerifiedUser';
import GavelIcon from '@mui/icons-material/Gavel';
import MetricsCard from '../components/MetricsCard';
import { agentAPI, anomalyAPI, complianceAPI, constraintAPI, historyAPI, diaryAPI, healthAPI } from '../services/api';

const DashboardContainer = () => {
  const [stats, setStats] = useState({
    totalAgents: 0,
    activeAgents: 0,
    criticalAlerts: 0,
    complianceScore: 0,
    loading: true,
    error: null,
  });
  const [panels,setPanels]=useState({});

  useEffect(() => {
    const loadStats = async () => {
      try {
        // 2026-11-25 (coder, t_fe706dd6): this called
        // `complianceAPI.getCoverage()`, a method that no longer exists --
        // d3f3089b removed it from src/ui/src/services/api.js when it
        // deleted the mockCoverage/mockEvidence/mockReadiness fixtures.
        // The call site was not updated, so the whole dashboard rendered as
        // one line: "Failed to load dashboard: getCoverage is not a
        // function".
        //
        // The replacement is `getPosture()` -- the durable compliance
        // surface d3f3089b introduced. `/compliance/coverage` NEVER
        // existed on the backend (measured: `git log -S"router.get
        // ('/coverage'" -- src/api/routes/compliance.js` is empty), so
        // restoring a client method for it would have restored a call that
        // can only ever 404. The posture endpoint is live and returns
        // {overallScore, overallPercentage, overallStatus, frameworks[]}.
        //
        // The score shown is `overallPercentage`, NOT `overall`: the
        // posture payload's `overallScore` is a 0..1 FRACTION, and the old
        // code read `coverage.overall` (the mock's 0..100 shape), so
        // reading `overallScore` would render "1%" for a perfect posture.
        //
        // WHY allSettled WAS NOT ENOUGH (measured): the array literal is
        // EVALUATED BEFORE allSettled is called, so `getCoverage()` threw
        // SYNCHRONOUSLY and allSettled was never invoked. The two
        // sibling promises were therefore orphaned and their 401s surfaced
        // as two unhandled rejections -- a pageerror the dashboard could
        // not have caught with its own try/catch. Fixing the method fixes
        // all three errors at once.
        const [agentsRes, anomaliesRes, complianceRes, constraintsRes, historyRes, diaryRes, healthRes] = await Promise.allSettled([agentAPI.list(),anomalyAPI.getStats(),complianceAPI.getPosture(),constraintAPI.list(),historyAPI.get(),diaryAPI.listEntries({limit:5}),healthAPI.get()]);

        // 2026-11-25 (coder, t_fe706dd6): a REJECTED promise is an ABSENCE
        // OF MEASUREMENT, and the old code rendered that absence as a
        // measured ZERO: `agentsRes.status === 'fulfilled' ? ... : []` then
        // `totalAgents: agents.length`.
        //
        // On the live system /api/agents and /api/anomalies/stats both 401
        // (the gateway requires a bearer token the UI does not send -- see
        // the sibling card t_61ee5b0a), so the dashboard would have rendered
        // "0 total registered" and, worse, "0 Critical Alerts" on a
        // SECURITY screen. A dashboard that says "no alerts" when it never
        // managed to ask is the same failure mode as the mock fallbacks
        // d3f3089b deleted: a plausible number standing in for an
        // unanswered question.
        //
        // So each figure now carries its provenance. `null` means "not
        // retrieved" and renders as an explicit unavailable state; a number
        // means "measured". The two are never conflated.
        const agents = agentsRes.status === 'fulfilled' ? (agentsRes.value.data?.agents || []) : null;
        const anomalies = anomaliesRes.status === 'fulfilled' ? anomaliesRes.value.data : null;
        const posture = complianceRes.status === 'fulfilled' ? complianceRes.value.data : null;

        const constraints=constraintsRes.status==='fulfilled'?constraintsRes.value.data:null;
        const t2plus=constraints?.constraints?.filter(c=>['T2','T3','T4'].includes(c.level)&&c.status==='enforced').length;
        setPanels({constraints,history:historyRes.status==='fulfilled'?historyRes.value.data:null,diary:diaryRes.status==='fulfilled'?diaryRes.value.data:null,posture,agents:agents||[],trustProvenance:agentsRes.status==='fulfilled'?agentsRes.value.data?.trustProvenance:null,version:healthRes.status==='fulfilled'?healthRes.value.data?.version:null});
        setStats({constraintsEnforced:constraints?`${t2plus}/${constraints.constraints.length}`:null,
          totalAgents: agents === null ? null : agents.length,
          activeAgents: agents === null ? null : agents.filter((a) => (a.state || a.status) === 'active').length,
          criticalAlerts: anomalies === null ? null : (anomalies.critical || 0),
          complianceScore: posture === null ? null : (posture.overallPercentage || 0),
          loading: false,
          error: null,
        });
      } catch (err) {
        setStats((prev) => ({ ...prev, loading: false, error: err.message }));
      }
    };

    loadStats();
  }, []);

  if (stats.error) {
    return <Alert severity="error">Failed to load dashboard: {stats.error}</Alert>;
  }

  // 2026-11-25 (coder, t_fe706dd6): a figure that could not be retrieved
  // renders as "Unavailable", never as 0. The distinction matters most on
  // the "Critical Alerts" card: a security dashboard that reads 0 alerts
  // when the alert API rejected the request is asserting an absence of
  // threats it never checked for.
  const unavailable = 'Unavailable';
  const orUnavailable = (value) => (value === null ? unavailable : value);

  return (
    <Box>
      <Typography variant="h4" fontWeight={600} gutterBottom>AWARE Control Plane</Typography>
      <Typography variant="body1" color="text.secondary" sx={{ mb: 3 }}>
        {`Security governance and observability for AI agents${panels.version?` · AWARE v${panels.version}`:''}`}
      </Typography>

      <Grid container spacing={2}>
        <Grid item xs={12} sm={6} md={3}>
          <MetricsCard
            title="Active Agents"
            value={orUnavailable(stats.activeAgents)}
            subtitle={stats.totalAgents === null
              ? 'Agent list unavailable'
              : `${stats.totalAgents} total registered · identity is a Hermes snapshot, not a live feed`}
            icon={<SecurityIcon color="primary" />}
          />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <MetricsCard
            title="Critical Alerts"
            value={orUnavailable(stats.criticalAlerts)}
            subtitle={stats.criticalAlerts === null
              ? 'Alert stats unavailable — not zero alerts'
              : 'Require immediate attention'}
            icon={<WarningIcon color={stats.criticalAlerts === null ? 'info' : stats.criticalAlerts > 0 ? 'error' : 'success'} />}
            color={stats.criticalAlerts === null ? 'info' : stats.criticalAlerts > 0 ? 'error' : 'success'}
          />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <MetricsCard
            title="Compliance Score"
            value={stats.complianceScore === null
              ? unavailable
              : `${stats.complianceScore}%`}
            subtitle={stats.complianceScore === null
              ? 'Posture unavailable'
              : 'Framework coverage across all standards'}
            icon={<VerifiedUserIcon color={stats.complianceScore === null ? 'info' : stats.complianceScore >= 80 ? 'success' : stats.complianceScore >= 50 ? 'warning' : 'error'} />}
            color={stats.complianceScore === null ? 'info' : stats.complianceScore >= 80 ? 'success' : stats.complianceScore >= 50 ? 'warning' : 'error'}
          />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <MetricsCard
            title="Constraints Enforced"
            value={stats.constraintsEnforced ?? unavailable}
            subtitle={panels.constraints?`agents at T2+ enforced · tiers ${panels.constraints.tiers.map(t=>`${t.id}:${t.agentCount}`).join()}`:"Constraint data unavailable"}
            icon={<GavelIcon color="metricValue" />}
            color="metricValue"
          />
        </Grid>
      </Grid>
      <Grid container spacing={2} sx={{mt:1}}>
        {[
          ['History', panels.history?.available ? `sr2am ${panels.history.sources?.sr2am?.observationsMaxId?.toLocaleString()||'—'} observations · OpenClaw ${((panels.history.sources?.openclaw_archive?.records||0)+(panels.history.sources?.openclaw_later?.records||0)).toLocaleString()} records · generated ${panels.history.generated||''}` : 'History summary unavailable'],
          ['Measured trust (framework-split)', panels.agents?.length ? `Hermes-only evidence for ${panels.agents.filter(a=>a.hermesTrust?.measuredTrustScore!=null).length}/${panels.agents.length} agents; all-era (Hermes+OpenClaw, matched by profile name) for ${panels.agents.filter(a=>a.measuredTrustScore!=null).length}/${panels.agents.length}; the rest declared only (not measured). ${panels.trustProvenance?.freshness?.label||''}` : 'Agent trust unavailable'],
          ['Unattributed observations', panels.trustProvenance ? `${(panels.trustProvenance.unattributed?.observations?.resolved??0).toLocaleString()} resolved outcomes have no agent identity (unknown-agent et al.) — ${(panels.trustProvenance.unattributed?.byFramework?.hermes?.observations?.resolved??0).toLocaleString()} of them Hermes — excluded from every agent score and shown here rather than omitted. Framework totals: ${Object.entries(panels.trustProvenance.totalsByFramework||{}).map(([fw,t])=>`${fw} ${t.resolved.toLocaleString()}`).join(' · ')}` : 'Trust provenance unavailable'],
          ['Compliance', panels.posture ? `${panels.posture.overallPercentage||0}% · ${(panels.posture.frameworks||[]).map(f=>`${f.frameworkName||f.frameworkId}: ${f.controlsAssessed||0}/${f.controlsTotal||0} assessed`).join(' · ')||'no frameworks assessed'}` : 'Compliance posture unavailable'],
          ['Diary / operators', panels.diary ? `${panels.diary.total??panels.diary.entries?.length??0} diary entries${panels.diary.source?` · ${panels.diary.source}`:''}${panels.diary.freshness?.label?` · ${panels.diary.freshness.label}`:''}` : 'Diary unavailable'],
        ].map(([title,body])=>(
          <Grid item xs={12} md={6} key={title}><Card variant="outlined"><CardContent>
            <Typography variant="h6">{title}</Typography><Typography variant="body2" color="text.secondary">{body}</Typography>
          </CardContent></Card></Grid>))}
      </Grid>
      {panels.agents?.length>0 && <Card variant="outlined" sx={{mt:2}}><CardContent>
        <Typography variant="h6" gutterBottom>Agent trust bars — Hermes-only beside all-era</Typography>
        <Typography variant="body2" color="text.secondary" sx={{mb:1}}>
          {`Bar is the Hermes-only measured score where Hermes evidence exists; all-era counts include OpenClaw-era outcomes matched by profile name. ${panels.trustProvenance?.freshness?.label||''}`}
        </Typography>
        <Typography variant="caption" color="text.secondary" sx={{display:'block',mb:1}}>
          {`Showing ${Math.min(10, panels.agents.length)} of ${panels.agents.length} agents`}
        </Typography>
        {panels.agents.slice(0,10).map(a=>{const hermes=a.hermesTrust; const hasHermes=hermes?.measuredTrustScore!=null; const pct=hasHermes?Math.round(hermes.measuredTrustScore*100):0; const allPct=a.measuredTrustScore!=null?Math.round(a.measuredTrustScore*100):null; return (
          <Box key={a.id} display="flex" alignItems="center" gap={2} sx={{mb:1}}>
            <Typography sx={{minWidth:180}} variant="body2">{a.name||a.id}</Typography>
            <Box flexGrow={1}><LinearProgress variant="determinate" value={pct} color={hasHermes ? 'primary' : 'info'} sx={hasHermes ? undefined : (theme) => ({ backgroundColor: theme.palette.action.disabledBackground })} aria-label={`${a.name||a.id} Hermes measured trust ${hasHermes?pct+'%':'no Hermes evidence'}`}/></Box>
            <Chip size="small" label={hasHermes?`Hermes ${pct}% · n=${hermes.observations.resolved.toLocaleString()}`:'no Hermes evidence'}/>
            <Chip size="small" variant="outlined" label={allPct!=null?`all-era ${allPct}% · n=${a.observations.resolved.toLocaleString()}`:'all-era: none'}/>
          </Box>);})}
      </CardContent></Card>}
    </Box>
  );
};

export default DashboardContainer;
