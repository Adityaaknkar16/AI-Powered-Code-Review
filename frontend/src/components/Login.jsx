import React, { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import {
  GitPullRequest,
  Loader2,
  Sun,
  Moon,
  ArrowRight,
  Terminal,
  ShieldCheck,
  Zap,
  Lock,
  Eye,
  EyeOff,
} from 'lucide-react';
import { loginStart, loginSuccess, loginFailure } from '../store/authSlice';
import { useTheme } from '../contexts/ThemeContext';
import axios from 'axios';

const backendUrl = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000';

export default function Login() {
  const dispatch = useDispatch();
  const { loading, error } = useSelector((state) => state.auth);
  const { theme, toggleTheme } = useTheme();
  const [devUsername, setDevUsername] = useState('');
  const [devPassword, setDevPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const oauthClientId = import.meta.env.VITE_GITHUB_CLIENT_ID;
  const hasOAuthConfigured =
    Boolean(oauthClientId) && oauthClientId !== 'your_github_oauth_client_id_here';

  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const code = urlParams.get('code');

    if (code) {
      handleCallback(code);
    }
  }, []);

  const handleCallback = async (code) => {
    dispatch(loginStart());
    try {
      const response = await axios.post(`${backendUrl}/api/auth/github`, { code });
      dispatch(loginSuccess(response.data));
      window.history.replaceState({}, document.title, window.location.pathname);
    } catch (err) {
      dispatch(loginFailure(err.response?.data?.error || 'OAuth Authentication Failed'));
    }
  };

  const handleLogin = () => {
    if (!hasOAuthConfigured) {
      dispatch(
        loginFailure(
          'GitHub OAuth requires VITE_GITHUB_CLIENT_ID in frontend/.env. Use the encrypted workspace sign-in form below.'
        )
      );
      return;
    }
    const redirectUri = window.location.origin;
    window.location.href = `https://github.com/login/oauth/authorize?client_id=${oauthClientId}&redirect_uri=${redirectUri}&scope=user:email`;
  };

  const handleDevLogin = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    const username = devUsername.trim();
    if (!username) {
      dispatch(loginFailure('Please enter your GitHub or workspace username.'));
      return;
    }
    if (devPassword.length < 6) {
      dispatch(loginFailure('Password must be at least 6 characters.'));
      return;
    }
    dispatch(loginStart());
    try {
      const res = await axios.post(`${backendUrl}/api/auth/dev-login`, {
        username,
        password: devPassword,
      });
      dispatch(loginSuccess(res.data));
    } catch (err) {
      dispatch(
        loginFailure(err.response?.data?.error || 'Failed connecting to live backend server')
      );
    }
  };

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
    >
      {/* Top Bar */}
      <header
        className="h-[52px] border-b px-4 sm:px-8 flex items-center justify-between"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-default)',
        }}
      >
        <div className="flex items-center gap-2.5">
          <img src="/favicon.svg" alt="PR Pilot" className="w-6 h-6 rounded-[3px]" />
          <span className="font-display font-black text-sm tracking-tight uppercase">
            PR PILOT
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[3px] border border-[#141414] font-mono text-[11px] font-bold uppercase"
            style={{
              backgroundColor: 'var(--accent-mint)',
              color: 'var(--accent-mint-ink)',
            }}
          >
            <Lock size={11} />
            AES-256-GCM
          </span>

          <button
            type="button"
            onClick={toggleTheme}
            className="w-8 h-8 flex items-center justify-center rounded-[3px] border cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-primary)',
            }}
            title={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
            aria-label="Toggle theme"
          >
            {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-[1.1fr_0.9fr] gap-8 items-center">
          {/* Left Editorial Pitch */}
          <div className="space-y-5">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span
                className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-widest"
                style={{ color: 'var(--text-secondary)' }}
              >
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: 'var(--accent-mint)' }}
                />
                PR PILOT • ENCRYPTED WORKSPACE
              </span>
              <span
                className="px-2 py-0.5 rounded-[2px] border border-[#141414] font-mono text-[10px] font-bold uppercase"
                style={{ backgroundColor: 'var(--accent-gold)', color: '#141414' }}
              >
                ZERO DATA LEAK
              </span>
            </div>

            <h1 className="font-display font-black uppercase tracking-tight leading-[0.95] text-4xl sm:text-5xl">
              CODE REVIEWS.
              <br />
              SHIPPED IN{' '}
              <span className="nb-tilt-highlight">SECONDS.</span>
            </h1>

            <p className="text-sm sm:text-base max-w-md" style={{ color: 'var(--text-secondary)' }}>
              Detect bugs, security leaks, and performance bottlenecks automatically.{' '}
              <strong style={{ color: 'var(--text-primary)' }}>
                Encrypted at rest with AES-256-GCM
              </strong>{' '}
              and automatic secret redaction before AI inspection.
            </p>

            {/* Feature Pills */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 max-w-md">
              <div className="nb-card px-3 py-2.5 flex items-center gap-2.5">
                <span
                  className="w-6 h-6 rounded-[3px] flex items-center justify-center border border-[#141414] text-[#141414] shrink-0"
                  style={{ backgroundColor: '#ff6b6b' }}
                >
                  <ShieldCheck size={13} />
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-bold">Secret Redaction</div>
                  <div className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                    Tokens &amp; keys scrubbed pre-AI
                  </div>
                </div>
              </div>

              <div className="nb-card px-3 py-2.5 flex items-center gap-2.5">
                <span
                  className="w-6 h-6 rounded-[3px] flex items-center justify-center border border-[#141414] text-[#141414] shrink-0"
                  style={{ backgroundColor: 'var(--accent-gold)' }}
                >
                  <Zap size={13} />
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-bold">Encrypted Vault</div>
                  <div className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                    Repos, tokens &amp; reviews sealed
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right Auth Box */}
          <div
            className="rounded-[4px] border p-6 sm:p-7 nb-shadow-gold"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-strong)',
            }}
          >
            <div
              className="flex items-center justify-between pb-4 mb-5 border-b"
              style={{ borderColor: 'var(--border-default)' }}
            >
              <div>
                <div
                  className="font-mono text-[10px] font-bold uppercase tracking-widest"
                  style={{ color: 'var(--text-muted)' }}
                >
                  AUTHENTICATED ACCESS
                </div>
                <h2 className="font-display font-black uppercase text-xl mt-0.5">
                  Sign In / Register
                </h2>
              </div>
              <span
                className="w-9 h-9 rounded-[4px] border border-[#141414] flex items-center justify-center nb-shadow-ink"
                style={{ backgroundColor: 'var(--accent-gold)', color: '#141414' }}
              >
                <Terminal size={18} />
              </span>
            </div>

            {error && (
              <div
                className="p-3 rounded-[3px] mb-4 text-xs border font-mono"
                style={{
                  backgroundColor: 'var(--danger-bg)',
                  borderColor: 'var(--danger-border)',
                  color: 'var(--danger-fg)',
                }}
              >
                {error}
              </div>
            )}

            <form onSubmit={handleDevLogin} className="space-y-4">
              <div>
                <label
                  htmlFor="username-input"
                  className="block font-mono text-[11px] font-semibold uppercase tracking-wider mb-1.5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Workspace / GitHub Username
                </label>
                <input
                  id="username-input"
                  type="text"
                  placeholder="octocat"
                  value={devUsername}
                  onChange={(e) => setDevUsername(e.target.value)}
                  autoComplete="username"
                  required
                  className="w-full px-3 py-2.5 text-sm rounded-[3px] border outline-none font-mono"
                  style={{
                    backgroundColor: 'var(--bg-inset)',
                    borderColor: 'var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                  autoFocus
                />
              </div>

              <div>
                <label
                  htmlFor="password-input"
                  className="block font-mono text-[11px] font-semibold uppercase tracking-wider mb-1.5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Workspace Password
                </label>
                <div className="relative">
                  <input
                    id="password-input"
                    type={showPassword ? 'text' : 'password'}
                    placeholder="Minimum 6 characters"
                    value={devPassword}
                    onChange={(e) => setDevPassword(e.target.value)}
                    autoComplete="current-password"
                    minLength={6}
                    required
                    className="w-full px-3 py-2.5 pr-10 text-sm rounded-[3px] border outline-none font-mono"
                    style={{
                      backgroundColor: 'var(--bg-inset)',
                      borderColor: 'var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 cursor-pointer"
                    style={{ color: 'var(--text-muted)' }}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
                <p className="text-[11px] mt-1.5" style={{ color: 'var(--text-muted)' }}>
                  New usernames create a password-protected encrypted workspace automatically.
                </p>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="nb-btn-gold w-full py-2.5 px-4 rounded-[4px] text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                {loading ? (
                  <Loader2 className="animate-spin" size={15} />
                ) : (
                  <>
                    <GitPullRequest size={15} />
                    <span>Launch Dashboard</span>
                    <ArrowRight size={14} />
                  </>
                )}
              </button>
            </form>

            {hasOAuthConfigured && (
              <div className="mt-4 pt-4 border-t" style={{ borderColor: 'var(--border-default)' }}>
                <button
                  type="button"
                  onClick={handleLogin}
                  disabled={loading}
                  className="nb-btn-dark w-full py-2 px-4 rounded-[4px] text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
                >
                  Continue with GitHub OAuth
                </button>
              </div>
            )}

            <div
              className="mt-5 pt-4 border-t flex items-center justify-between text-[11px] font-mono"
              style={{
                borderColor: 'var(--border-default)',
                color: 'var(--text-muted)',
              }}
            >
              <span>AES-256-GCM DB</span>
              <span>GEMINI 4 HYDROGEN</span>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
