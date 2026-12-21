import React, { useState } from 'react';
import { Box, Button, TextField, Typography, Alert, Paper } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import { authAPI } from '../services/api';

const LoginContainer = () => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      const res = await authAPI.login(username, password);
      window.localStorage.setItem('aware_token', res.data.token);
      window.localStorage.setItem('aware_user', JSON.stringify(res.data.user));
      navigate('/');
    } catch (err) {
      setError(err?.response?.data?.error || 'Login failed');
    } finally { setBusy(false); }
  };
  return (
    <Box display="flex" justifyContent="center" alignItems="center" minHeight="100vh">
      <Paper sx={{ p: 4, width: 360 }}>
        <Typography variant="h5" gutterBottom>AWARE Control Plane</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>Sign in to view live backend data.</Typography>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        <form onSubmit={submit}>
          <TextField label="Username" fullWidth margin="normal" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required />
          <TextField label="Password" type="password" fullWidth margin="normal" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
          <Button type="submit" variant="contained" fullWidth disabled={busy} sx={{ mt: 2 }}>Sign in</Button>
        </form>
      </Paper>
    </Box>
  );
};
export default LoginContainer;
