import React, { useState, useEffect, useRef } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Home,
  FolderGit2,
  History,
  Sparkles,
  Search,
  Plus,
  LogOut,
  Sun,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Menu,
  X,
  ChevronRight,
  Shield,
  Zap,
  FileText,
  Eye,
  Activity,
} from 'lucide-react';
import { logout } from '../store/authSlice';
import { fetchReposSuccess } from '../store/repoSlice';
import { fetchReviewsSuccess, fetchStatsSuccess } from '../store/reviewSlice';
import { getConnectedRepos, getAllReviews, getStats, getHealthStatus } from '../api';
import { useTheme } from '../contexts/ThemeContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import CommandPaletteModal from './CommandPaletteModal';

export default function Layout({ children }) {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const fileInputRef = useRef(null);

  const { user } = useSelector((state) => state.auth);
  const repos = useSelector((state) => state.repos.list);
  const reviews = useSelector((state) => state.reviews.history);

  const { theme, toggleTheme } = useTheme();
  const {
    stageDiffForPlayground,
    setPlaygroundFocus,
    isCommandOpen,
    setIsCommandOpen,
    triggerConnectRepo,
    resetWorkspace,
  } = useWorkspace();

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [healthOpen, setHealthOpen] = useState(false);
  const [healthInfo, setHealthInfo] = useState(null);
  const [shortcutNotice, setShortcutNotice] = useState('');
  const hasHydratedRef = useRef(false);

  const handleSignOut = () => {
    resetWorkspace();
    dispatch(logout());
  };

  // Ensure sidebar data stays populated once when landing on deep routes (/repo/... or /review/...)
  useEffect(() => {
    if (hasHydratedRef.current) return;
    if (location.pathname === '/' || repos.length > 0 || reviews.length > 0) {
      hasHydratedRef.current = true;
      return;
    }

    hasHydratedRef.current = true;
    let active = true;
    Promise.all([
      getConnectedRepos().catch(() => null),
      getAllReviews().catch(() => null),
      getStats().catch(() => null),
    ]).then(([repoData, reviewData, statsData]) => {
      if (!active) return;
      if (repoData) dispatch(fetchReposSuccess(repoData));
      if (reviewData) dispatch(fetchReviewsSuccess(reviewData));
      if (statsData) dispatch(fetchStatsSuccess(statsData));
    });
    return () => {
      active = false;
    };
  }, [dispatch, location.pathname, repos.length, reviews.length]);

  // Ping backend health
  useEffect(() => {
    getHealthStatus()
      .then((data) => setHealthInfo(data))
      .catch(() => setHealthInfo({ status: 'offline', database: 'disconnected' }));
  }, []);

  const flashNotice = (msg) => {
    setShortcutNotice(msg);
    setTimeout(() => setShortcutNotice(''), 2400);
  };

  const handleOpenDiffFile = () => {
    fileInputRef.current?.click();
  };

  const handleFileChosen = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const content = await file.text();
      stageDiffForPlayground(content, { filename: file.name });
      navigate('/?tab=playground');
      flashNotice(`Loaded ${file.name} into AI Playground`);
    } catch {
      flashNotice('Could not read selected file');
    } finally {
      e.target.value = '';
    }
  };

  const handlePasteShortcut = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text || !text.trim()) {
        navigate('/?tab=playground');
        flashNotice('Clipboard empty — paste your diff in Playground');
        return;
      }
      stageDiffForPlayground(text, { filename: 'clipboard_patch.diff' });
      navigate('/?tab=playground');
      flashNotice('Pasted clipboard diff into AI Playground');
    } catch {
      navigate('/?tab=playground');
      flashNotice('Press Ctrl+V inside the Playground editor');
    }
  };

  // Global keyboard shortcuts matching top header hints (Ctrl+K, Ctrl+O)
  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = e.target?.tagName?.toLowerCase();
      const isEditing = tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandOpen((prev) => !prev);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o' && !isEditing) {
        e.preventDefault();
        handleOpenDiffFile();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setIsCommandOpen]);

  // Determine active route & tab
  const currentTab = searchParams.get('tab') || 'home';
  const isHomeRoute = location.pathname === '/';
  const isRepoRoute = location.pathname.startsWith('/repo/');
  const isReviewDetailRoute = location.pathname.includes('/review/');

  const getHeaderBreadcrumb = () => {
    if (isReviewDetailRoute) return 'REVIEW AUDIT';
    if (isRepoRoute) return 'REPOSITORY REVIEWS';
    if (currentTab === 'playground') return 'AI PLAYGROUND';
    if (currentTab === 'activity') return 'ACTIVITY LOG';
    if (currentTab === 'repos') return 'REPOSITORIES';
    return 'DASHBOARD';
  };

  // Count breakdown for inspection modes in sidebar
  const focusCounts = {
    full: repos.filter((r) => (r.settings?.reviewFocus || 'full') === 'full').length,
    security: repos.filter((r) => r.settings?.reviewFocus === 'security').length,
    performance: repos.filter((r) => r.settings?.reviewFocus === 'performance').length,
    style: repos.filter((r) => r.settings?.reviewFocus === 'style').length,
  };

  const inspectionModes = [
    {
      id: 'full',
      label: 'Full Review',
      count: focusCounts.full,
      color: '#6eb4ff',
      icon: <Eye size={12} />,
    },
    {
      id: 'security',
      label: 'Security',
      count: focusCounts.security,
      color: '#ff6b6b',
      icon: <Shield size={12} />,
    },
    {
      id: 'performance',
      label: 'Performance',
      count: focusCounts.performance,
      color: '#e4c052',
      icon: <Zap size={12} />,
    },
    {
      id: 'style',
      label: 'Code Style',
      count: focusCounts.style,
      color: '#7de395',
      icon: <FileText size={12} />,
    },
  ];

  const handleModeClick = (modeId) => {
    setPlaygroundFocus(modeId);
    navigate(`/?tab=playground&focus=${modeId}`);
    setMobileDrawerOpen(false);
  };

  const renderSidebarContent = (collapsed = false) => (
    <div className="flex flex-col h-full justify-between select-none">
      <div className="p-3 space-y-4 overflow-y-auto flex-1">
        {/* Search Trigger */}
        {!collapsed ? (
          <button
            type="button"
            onClick={() => setIsCommandOpen(true)}
            className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-[4px] border text-xs transition-colors cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-inset)',
              borderColor: 'var(--border-default)',
              color: 'var(--text-secondary)',
            }}
          >
            <span className="flex items-center gap-2 truncate">
              <Search size={13} style={{ color: 'var(--text-muted)' }} />
              <span className="truncate">Search everything</span>
            </span>
            <span className="flex items-center gap-1 shrink-0">
              <span className="nb-kbd">Ctrl</span>
              <span className="nb-kbd">K</span>
            </span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setIsCommandOpen(true)}
            className="w-full flex items-center justify-center p-2 rounded-[4px] border cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-inset)',
              borderColor: 'var(--border-default)',
              color: 'var(--text-secondary)',
            }}
            title="Search everything (Ctrl+K)"
          >
            <Search size={15} />
          </button>
        )}

        {/* Primary Navigation */}
        <nav className="space-y-1">
          <Link
            to="/"
            onClick={() => setMobileDrawerOpen(false)}
            className={`flex items-center ${collapsed ? 'justify-center px-2' : 'justify-between px-3'} py-2 rounded-[4px] text-xs font-semibold border transition-colors hover:no-underline`}
            style={
              isHomeRoute && currentTab === 'home'
                ? {
                    backgroundColor: 'var(--accent-cream)',
                    color: 'var(--accent-cream-ink)',
                    borderColor: '#141414',
                  }
                : {
                    backgroundColor: 'transparent',
                    color: 'var(--text-secondary)',
                    borderColor: 'transparent',
                  }
            }
            title="Home Dashboard"
          >
            <span className="flex items-center gap-2.5">
              <Home size={15} />
              {!collapsed && <span>Home</span>}
            </span>
          </Link>

          <Link
            to="/?tab=repos"
            onClick={() => setMobileDrawerOpen(false)}
            className={`flex items-center ${collapsed ? 'justify-center px-2' : 'justify-between px-3'} py-2 rounded-[4px] text-xs font-semibold border transition-colors hover:no-underline`}
            style={
              (isHomeRoute && currentTab === 'repos') || isRepoRoute
                ? {
                    backgroundColor: 'var(--accent-cream)',
                    color: 'var(--accent-cream-ink)',
                    borderColor: '#141414',
                  }
                : {
                    backgroundColor: 'transparent',
                    color: 'var(--text-secondary)',
                    borderColor: 'transparent',
                  }
            }
            title="Repositories"
          >
            <span className="flex items-center gap-2.5">
              <FolderGit2 size={15} />
              {!collapsed && <span>Repositories</span>}
            </span>
            {!collapsed && (
              <span className="font-mono text-[10px] opacity-75">{repos.length}</span>
            )}
          </Link>

          <Link
            to="/?tab=activity"
            onClick={() => setMobileDrawerOpen(false)}
            className={`flex items-center ${collapsed ? 'justify-center px-2' : 'justify-between px-3'} py-2 rounded-[4px] text-xs font-semibold border transition-colors hover:no-underline`}
            style={
              isHomeRoute && currentTab === 'activity'
                ? {
                    backgroundColor: 'var(--accent-cream)',
                    color: 'var(--accent-cream-ink)',
                    borderColor: '#141414',
                  }
                : {
                    backgroundColor: 'transparent',
                    color: 'var(--text-secondary)',
                    borderColor: 'transparent',
                  }
            }
            title="Review Activity"
          >
            <span className="flex items-center gap-2.5">
              <History size={15} />
              {!collapsed && <span>Activity</span>}
            </span>
            {!collapsed && (
              <span className="font-mono text-[10px] opacity-75">{reviews.length}</span>
            )}
          </Link>

          <Link
            to="/?tab=playground"
            onClick={() => setMobileDrawerOpen(false)}
            className={`flex items-center ${collapsed ? 'justify-center px-2' : 'justify-between px-3'} py-2 rounded-[4px] text-xs font-semibold border transition-colors hover:no-underline`}
            style={
              isHomeRoute && currentTab === 'playground'
                ? {
                    backgroundColor: 'var(--accent-cream)',
                    color: 'var(--accent-cream-ink)',
                    borderColor: '#141414',
                  }
                : {
                    backgroundColor: 'transparent',
                    color: 'var(--text-secondary)',
                    borderColor: 'transparent',
                  }
            }
            title="AI Playground"
          >
            <span className="flex items-center gap-2.5">
              <Sparkles size={15} />
              {!collapsed && <span>AI Playground</span>}
            </span>
            {!collapsed && (
              <span
                className="font-mono text-[9px] font-bold px-1.5 py-0.5 rounded-[2px] border border-[#141414]"
                style={{
                  backgroundColor: 'var(--accent-gold)',
                  color: '#141414',
                }}
              >
                GEMINI
              </span>
            )}
          </Link>
        </nav>

        {/* Inspection Modes (mirrors colorful icon list in reference) */}
        <div className="pt-2 border-t" style={{ borderColor: 'var(--border-default)' }}>
          {!collapsed && (
            <div
              className="px-2 pb-2 text-[10px] font-mono font-semibold uppercase tracking-widest"
              style={{ color: 'var(--text-muted)' }}
            >
              Inspectors
            </div>
          )}
          <div className="space-y-1">
            {inspectionModes.map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => handleModeClick(mode.id)}
                className={`w-full flex items-center ${collapsed ? 'justify-center px-2' : 'justify-between px-2.5'} py-1.5 rounded-[4px] text-xs transition-colors cursor-pointer`}
                style={{ color: 'var(--text-secondary)' }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = 'var(--bg-elevated)';
                  e.currentTarget.style.color = 'var(--text-primary)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = 'transparent';
                  e.currentTarget.style.color = 'var(--text-secondary)';
                }}
                title={`Open Playground in ${mode.label} mode`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-5 h-5 rounded-[3px] flex items-center justify-center shrink-0 border border-[#141414] text-[#141414]"
                    style={{ backgroundColor: mode.color }}
                  >
                    {mode.icon}
                  </span>
                  {!collapsed && <span className="truncate font-medium">{mode.label}</span>}
                </span>
                {!collapsed && (
                  <span className="flex items-center gap-1 font-mono text-[10px]" style={{ color: 'var(--text-muted)' }}>
                    <span>{mode.count}</span>
                    <ChevronRight size={12} />
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>

        {/* Connected Repos Quick List */}
        {!collapsed && repos.length > 0 && (
          <div className="pt-2 border-t" style={{ borderColor: 'var(--border-default)' }}>
            <div
              className="px-2 pb-2 text-[10px] font-mono font-semibold uppercase tracking-widest flex items-center justify-between"
              style={{ color: 'var(--text-muted)' }}
            >
              <span>Connected Repos</span>
              <span>{repos.length}</span>
            </div>
            <div className="space-y-1">
              {repos.slice(0, 6).map((repo) => {
                const encoded = encodeURIComponent(repo.name);
                const activeRoute = location.pathname === `/repo/${encoded}`;
                return (
                  <Link
                    key={repo._id || repo.id}
                    to={`/repo/${encoded}`}
                    onClick={() => setMobileDrawerOpen(false)}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[4px] text-xs transition-colors hover:no-underline border"
                    style={{
                      backgroundColor: activeRoute ? 'var(--bg-elevated)' : 'transparent',
                      borderColor: activeRoute ? 'var(--border-strong)' : 'transparent',
                      color: activeRoute ? 'var(--text-primary)' : 'var(--text-secondary)',
                    }}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{
                          backgroundColor: repo.isActive !== false ? 'var(--accent-mint)' : 'var(--text-muted)',
                        }}
                      />
                      <span className="truncate font-mono text-[11px]">{repo.name}</span>
                    </span>
                    <ChevronRight size={12} className="shrink-0 opacity-60" />
                  </Link>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Pinned Footer */}
      <div
        className="p-3 border-t space-y-2"
        style={{ borderColor: 'var(--border-default)' }}
      >
        <button
          type="button"
          onClick={() => {
            navigate('/?tab=repos');
            triggerConnectRepo();
            setMobileDrawerOpen(false);
          }}
          className={`nb-btn-gold w-full py-2 ${collapsed ? 'px-2' : 'px-3'} rounded-[4px] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer`}
          title="Connect Repository"
        >
          <Plus size={14} strokeWidth={2.5} />
          {!collapsed && <span>Connect Repository</span>}
        </button>

        {!collapsed && (
          <div className="pt-1 space-y-0.5">
            <button
              type="button"
              onClick={() => setHealthOpen((prev) => !prev)}
              className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-[3px] text-xs transition-colors cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              <span className="flex items-center gap-2">
                <Activity size={13} />
                <span>API Status</span>
              </span>
              <span
                className="font-mono text-[10px] uppercase"
                style={{
                  color: healthInfo?.status === 'ok' ? 'var(--accent-mint)' : 'var(--text-muted)',
                }}
              >
                {healthInfo?.status === 'ok' ? 'online' : 'checking'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleSignOut}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-[3px] text-xs transition-colors cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              <LogOut size={13} />
              <span>Sign out</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
    >
      {/* Hidden global file input for Ctrl+O */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".diff,.patch,.txt,.js,.jsx,.ts,.tsx,.py,.go,.java,.rs,.json,.md"
        className="hidden"
        onChange={handleFileChosen}
      />

      {/* TOP BAR */}
      <header
        className="h-[52px] sticky top-0 z-40 border-b flex items-center"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-default)',
        }}
      >
        {/* Brand Box aligned with sidebar */}
        <div
          className={`h-full flex items-center justify-between px-3.5 shrink-0 border-r transition-all ${
            sidebarCollapsed ? 'lg:w-16' : 'lg:w-60'
          } w-auto`}
          style={{ borderColor: 'var(--border-default)' }}
        >
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen((prev) => !prev)}
              className="lg:hidden p-1.5 rounded-[3px] border cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-primary)',
              }}
              aria-label="Toggle navigation"
            >
              {mobileDrawerOpen ? <X size={15} /> : <Menu size={15} />}
            </button>

            <Link to="/" className="flex items-center gap-2.5 hover:no-underline">
              <img src="/favicon.svg" alt="PR Pilot" className="w-6 h-6 rounded-[3px]" />
              {!sidebarCollapsed && (
                <span
                  className="font-display font-black text-sm tracking-tight uppercase"
                  style={{ color: 'var(--text-primary)' }}
                >
                  PR PILOT
                </span>
              )}
            </Link>
          </div>

          <button
            type="button"
            onClick={() => setSidebarCollapsed((prev) => !prev)}
            className="hidden lg:flex w-7 h-7 items-center justify-center rounded-[3px] border cursor-pointer transition-colors"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-secondary)',
            }}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label="Toggle sidebar"
          >
            {sidebarCollapsed ? <PanelLeftOpen size={14} /> : <PanelLeftClose size={14} />}
          </button>
        </div>

        {/* Main Header Strip */}
        <div className="flex-1 h-full flex items-center justify-between px-4 sm:px-6 gap-3 min-w-0">
          {/* Left: Section label & keyboard hints */}
          <div className="flex items-center gap-3 min-w-0">
            <span
              className="font-mono text-[11px] font-semibold uppercase tracking-widest truncate"
              style={{ color: 'var(--text-secondary)' }}
            >
              {getHeaderBreadcrumb()}
            </span>

            <span className="hidden md:inline-block h-4 w-[1px]" style={{ backgroundColor: 'var(--border-default)' }} />

            <div className="hidden md:flex items-center gap-3 text-[11px]" style={{ color: 'var(--text-muted)' }}>
              <button
                type="button"
                onClick={() => setIsCommandOpen(true)}
                className="flex items-center gap-1.5 hover:opacity-80 cursor-pointer"
              >
                <span className="nb-kbd">Ctrl</span>
                <span className="nb-kbd">K</span>
                <span>search</span>
              </button>

              <button
                type="button"
                onClick={handleOpenDiffFile}
                className="flex items-center gap-1.5 hover:opacity-80 cursor-pointer"
              >
                <span className="nb-kbd">Ctrl</span>
                <span className="nb-kbd">O</span>
                <span>open a file</span>
              </button>

              <button
                type="button"
                onClick={handlePasteShortcut}
                className="flex items-center gap-1.5 hover:opacity-80 cursor-pointer"
              >
                <span className="nb-kbd">Ctrl</span>
                <span className="nb-kbd">V</span>
                <span>paste</span>
              </button>
            </div>
          </div>

          {/* Right Controls */}
          <div className="flex items-center gap-2 relative shrink-0">
            {shortcutNotice && (
              <span
                className="hidden xl:inline-flex px-2.5 py-1 rounded-[3px] text-[11px] font-mono border"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--accent-gold)',
                  color: 'var(--accent-gold)',
                }}
              >
                {shortcutNotice}
              </span>
            )}

            {/* Mint Live Badge */}
            <button
              type="button"
              onClick={() => setHealthOpen((prev) => !prev)}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-[3px] border border-[#141414] font-mono text-[11px] font-bold uppercase tracking-wider cursor-pointer transition-transform active:translate-y-[1px]"
              style={{
                backgroundColor: 'var(--accent-mint)',
                color: 'var(--accent-mint-ink)',
              }}
              title="Backend & Gemini Engine Status"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-[#141414] animate-pulse" />
              <span>GEMINI AI</span>
            </button>

            {/* Health Popover */}
            {healthOpen && (
              <div
                className="absolute right-0 top-11 w-64 p-3 rounded-[4px] border nb-shadow z-50 text-xs font-mono space-y-2"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-strong)',
                }}
              >
                <div className="flex items-center justify-between pb-1.5 border-b" style={{ borderColor: 'var(--border-default)' }}>
                  <span className="font-bold" style={{ color: 'var(--text-primary)' }}>
                    ENGINE TELEMETRY
                  </span>
                  <button
                    type="button"
                    onClick={() => setHealthOpen(false)}
                    className="cursor-pointer"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <X size={13} />
                  </button>
                </div>
                <div className="flex justify-between">
                  <span style={{ color: 'var(--text-muted)' }}>API Server:</span>
                  <span style={{ color: healthInfo?.status === 'ok' ? 'var(--accent-mint)' : 'var(--danger-fg)' }}>
                    {healthInfo?.status === 'ok' ? 'ONLINE' : 'OFFLINE'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span style={{ color: 'var(--text-muted)' }}>MongoDB:</span>
                  <span style={{ color: healthInfo?.database === 'connected' ? 'var(--accent-mint)' : 'var(--warning-fg)' }}>
                    {(healthInfo?.database || 'unknown').toUpperCase()}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span style={{ color: 'var(--text-muted)' }}>Model Chain:</span>
                  <span style={{ color: 'var(--text-primary)' }}>Gemini Flash</span>
                </div>
              </div>
            )}

            {/* Theme Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              className="w-8 h-8 flex items-center justify-center rounded-[3px] border cursor-pointer transition-colors"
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

            {/* User Badge */}
            <div
              className="hidden sm:flex items-center gap-2 px-2.5 h-8 rounded-[3px] border"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-strong)',
              }}
            >
              {user?.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt={user.username}
                  className="w-4 h-4 rounded-[2px] border border-[#141414]"
                />
              ) : (
                <span
                  className="w-4 h-4 rounded-[2px] flex items-center justify-center text-[10px] font-mono font-bold"
                  style={{ backgroundColor: 'var(--accent-gold)', color: '#141414' }}
                >
                  {user?.username ? user.username[0].toUpperCase() : 'U'}
                </span>
              )}
              <span className="font-mono text-[11px] font-medium" style={{ color: 'var(--text-primary)' }}>
                @{user?.username || 'developer'}
              </span>
            </div>

            {/* Sign out icon button */}
            <button
              type="button"
              onClick={handleSignOut}
              className="w-8 h-8 flex items-center justify-center rounded-[3px] border cursor-pointer transition-colors"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-secondary)',
              }}
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut size={14} />
            </button>
          </div>
        </div>
      </header>

      {/* BODY: SIDEBAR + MAIN CONTENT */}
      <div className="flex flex-1 min-h-0">
        {/* Desktop Persistent Sidebar */}
        <aside
          className={`hidden lg:block shrink-0 border-r sticky top-[52px] h-[calc(100vh-52px)] transition-all ${
            sidebarCollapsed ? 'w-16' : 'w-60'
          }`}
          style={{
            backgroundColor: 'var(--bg-canvas)',
            borderColor: 'var(--border-default)',
          }}
        >
          {renderSidebarContent(sidebarCollapsed)}
        </aside>

        {/* Mobile Drawer Sidebar */}
        {mobileDrawerOpen && (
          <div
            className="fixed inset-0 z-50 lg:hidden flex"
            style={{ backgroundColor: 'rgba(0,0,0,0.65)' }}
            onClick={() => setMobileDrawerOpen(false)}
          >
            <aside
              className="w-64 h-full border-r"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-strong)',
              }}
              onClick={(e) => e.stopPropagation()}
            >
              {renderSidebarContent(false)}
            </aside>
          </div>
        )}

        {/* Main Workspace */}
        <main className="flex-1 min-w-0 px-4 sm:px-8 py-6 lg:py-8">
          <div className="max-w-[1260px] mx-auto">{children}</div>
        </main>
      </div>

      {/* Global Ctrl+K Command Palette */}
      <CommandPaletteModal
        isOpen={isCommandOpen}
        onClose={() => setIsCommandOpen(false)}
        repos={repos}
        reviews={reviews}
      />
    </div>
  );
}
