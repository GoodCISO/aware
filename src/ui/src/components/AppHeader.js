import React,{useCallback,useEffect,useState} from 'react';
import {useAutoRefresh,AUTO_REFRESH_MS} from '../hooks/useAutoRefresh';
import {useNavigate} from 'react-router-dom';
import {healthAPI} from '../services/api';
import { AppBar, Toolbar, Typography, Badge, IconButton, Box } from '@mui/material';
import SecurityIcon from '@mui/icons-material/Security';
import NotificationsIcon from '@mui/icons-material/Notifications';
import SettingsIcon from '@mui/icons-material/Settings';
import { useSelector } from 'react-redux';
import { APP_TITLE } from '../constants';

const AppHeader = () => {
  const { unreadKillEvents, criticalAnomalies } = useSelector((state) => state.alerts);
  const totalAlerts = unreadKillEvents + criticalAnomalies;
 const navigate=useNavigate(); const [version,setVersion]=useState(null);
 const [lastUpdated,setLastUpdated]=useState(null);
 const loadHealth=useCallback(()=>healthAPI.get().then(r=>setVersion(r.data?.version)).catch(()=>{}),[]);
 useAutoRefresh(loadHealth);
 useEffect(()=>{
   const onRefresh=(e)=>setLastUpdated(e.detail?.at||null);
   window.addEventListener('aware:auto-refresh',onRefresh);
   return ()=>window.removeEventListener('aware:auto-refresh',onRefresh);
 },[]);

  return (
    <AppBar
      position="static"
      elevation={0}
      sx={{ borderBottom: (theme) => `1px solid ${theme.palette.overlay.dividerStrong}` }}
    >
      <Toolbar>
        <SecurityIcon sx={{ mr: 2, color: 'primary.main' }} />
        <Typography variant="h6" sx={{ flexGrow: 1, fontWeight: 600 }}>
          {APP_TITLE}{version?` v${version}`:''}
        </Typography>
        <Box display="flex" alignItems="center" gap={1}>
          <Typography variant="caption" color="text.secondary" sx={{mr:1}}>
            {`Auto-updates every ${AUTO_REFRESH_MS/1000}s${lastUpdated?` · updated ${new Date(lastUpdated).toLocaleTimeString()}`:''}`}
          </Typography>
          <Badge badgeContent={totalAlerts > 0 ? totalAlerts : null} color="error">
            <IconButton color="inherit" size="large" aria-label="View anomalies and alerts" title="Anomalies and alerts" onClick={()=>navigate('/anomalies')}>
              <NotificationsIcon />
            </IconButton>
          </Badge>
          <IconButton color="inherit" size="large" aria-label="Compliance settings" title="Compliance" onClick={()=>navigate('/compliance')}>
            <SettingsIcon />
          </IconButton>
        </Box>
      </Toolbar>
    </AppBar>
  );
};

export default AppHeader;
