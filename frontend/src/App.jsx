import React, { useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import axios from 'axios';
import { Loader2 } from 'lucide-react';

import { logout, setUser, finishVerify } from './store/authSlice';
import { useWorkspace } from './contexts/WorkspaceContext';
import Layout from './components/Layout';
import Login from './components/Login';
import RepoList from './pages/RepoList';
import ReviewList from './pages/ReviewList';
import ReviewDetail from './pages/ReviewDetail';

const backendUrl = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000';

function AppRoutes() {
  return (
    <Router>
      <Layout>
        <Routes>
          <Route path="/" element={<RepoList />} />
          <Route path="/repo/:repoName" element={<ReviewList />} />
          <Route path="/repo/:repoName/review/:reviewId" element={<ReviewDetail />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Layout>
    </Router>
  );
}

export default function App() {
  const dispatch = useDispatch();
  const { isAuthenticated, token, verifying } = useSelector((state) => state.auth);
  const { resetWorkspace } = useWorkspace();

  useEffect(() => {
    const handleUnauthorized = () => {
      dispatch(logout());
      resetWorkspace();
    };
    window.addEventListener('auth:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('auth:unauthorized', handleUnauthorized);
  }, [dispatch, resetWorkspace]);

  useEffect(() => {
    if (!token) {
      dispatch(finishVerify());
      resetWorkspace();
      return;
    }

    let active = true;
    axios
      .get(`${backendUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      .then((res) => {
        if (!active) return;
        dispatch(setUser(res.data));
      })
      .catch(() => {
        if (!active) return;
        dispatch(logout());
        resetWorkspace();
      });

    return () => {
      active = false;
    };
  }, [token, dispatch, resetWorkspace]);

  if (verifying) {
    return (
      <div
        className="min-h-screen flex flex-col items-center justify-center gap-3"
        style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
      >
        <Loader2 size={26} className="animate-spin" style={{ color: 'var(--accent-gold)' }} />
        <span className="font-mono text-xs uppercase tracking-widest" style={{ color: 'var(--text-secondary)' }}>
          VERIFYING ENCRYPTED SESSION…
        </span>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Login />;
  }

  return <AppRoutes />;
}
