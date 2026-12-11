import React, { useState, useEffect, useRef } from 'react';
import { useDispatch } from 'react-redux';
import { useSearchParams } from 'react-router-dom';
import {
  getConnectedRepos,
  connectRepo,
  getStats,
  getAllReviews,
  simulateReview,
} from '../api';
import { fetchReposSuccess } from '../store/repoSlice';
import { fetchReviewsSuccess, fetchStatsSuccess } from '../store/reviewSlice';
import { useWorkspace } from '../contexts/WorkspaceContext';
import RepoCard from '../components/RepoCard';
import StatsSummary from '../components/StatsSummary';
import ReviewRow from '../components/ReviewRow';
import Playground from '../components/Playground';
import {
  Plus,
  RefreshCw,
  Search,
  FolderGit2,
  History,
  Sparkles,
  GitPullRequest,
  ArrowRight,
  Zap,
  Shield,
  ClipboardPaste,
  Terminal,
  Play,
  Loader2,
  X,
} from 'lucide-react';

const SECURITY_SAMPLE_PATCH = `--- a/src/auth/loginController.js
+++ b/src/auth/loginController.js
@@ -18,4 +18,9 @@ async function loginUser(req, res) {
   const { email, password } = req.body;
+  const query = \`SELECT * FROM users WHERE email = '\${email}' AND password = '\${password}'\`;
+  const user = await db.rawQuery(query);
+  if (!user) return res.status(401).json({ error: 'Invalid login' });
+  const token = Buffer.from(JSON.stringify({ id: user.id, role: user.role })).toString('base64');
+  return res.json({ token, debugSecret: process.env.JWT_SECRET });
 }`;

export default function RepoList() {
  const dispatch = useDispatch();
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    stageDiffForPlayground,
    setPlaygroundFocus,
    pendingConnect,
    consumePendingConnect,
  } = useWorkspace();

  const [repos, setRepos] = useState([]);
  const [allReviews, setAllReviews] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const activeTabParam = searchParams.get('tab') || 'home';
  const activeTab = ['home', 'repos', 'activity', 'playground'].includes(activeTabParam)
    ? activeTabParam
    : 'home';

  const setActiveTab = (tab) => {
    if (tab === 'home') {
      setSearchParams({});
    } else {
      setSearchParams({ tab });
    }
  };

  // Search and filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  // Connect repo form state
  const [isAdding, setIsAdding] = useState(false);
  const [newRepoName, setNewRepoName] = useState('');
  const [submitError, setSubmitError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  // Dropzone & quick simulation state
  const [isDragging, setIsDragging] = useState(false);
  const [dropMessage, setDropMessage] = useState('');
  const [isSimulatingQuick, setIsSimulatingQuick] = useState(false);

  const dropFileInputRef = useRef(null);
  const connectInputRef = useRef(null);
  const reposSectionRef = useRef(null);

  useEffect(() => {
    loadAllData();
  }, []);

  // Respond to Connect Repository triggers from Sidebar / Command Palette
  useEffect(() => {
    if (pendingConnect) {
      setIsAdding(true);
      consumePendingConnect();
      setTimeout(() => {
        reposSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        connectInputRef.current?.focus();
      }, 60);
    }
  }, [pendingConnect, consumePendingConnect]);

  // Apply ?focus=... param to playground if present
  useEffect(() => {
    const focus = searchParams.get('focus');
    if (focus && ['full', 'security', 'performance', 'style'].includes(focus)) {
      setPlaygroundFocus(focus);
    }
  }, [searchParams, setPlaygroundFocus]);

  const loadAllData = async () => {
    try {
      setLoading(true);
      setError(null);
      const [repoData, statsData, reviewData] = await Promise.all([
        getConnectedRepos(),
        getStats().catch(() => null),
        getAllReviews().catch(() => []),
      ]);
      const safeRepos = repoData || [];
      const safeReviews = reviewData || [];
      setRepos(safeRepos);
      setStats(statsData);
      setAllReviews(safeReviews);

      dispatch(fetchReposSuccess(safeRepos));
      dispatch(fetchReviewsSuccess(safeReviews));
      if (statsData) dispatch(fetchStatsSuccess(statsData));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleConnect = async (e) => {
    e.preventDefault();
    const trimmed = newRepoName.trim();
    if (!trimmed) return;
    if (!trimmed.includes('/')) {
      setSubmitError('Use "owner/repo" format, e.g. facebook/react');
      return;
    }

    try {
      setSubmitting(true);
      setSubmitError(null);
      await connectRepo(trimmed);
      setNewRepoName('');
      setIsAdding(false);
      await loadAllData();
    } catch (err) {
      setSubmitError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRepoUpdated = (updatedRepo) => {
    setRepos((prev) => {
      const next = prev.map((r) =>
        r._id === updatedRepo._id || r.id === updatedRepo.id ? updatedRepo : r
      );
      dispatch(fetchReposSuccess(next));
      return next;
    });
  };

  const handleRepoDeleted = (deletedId) => {
    setRepos((prev) => {
      const next = prev.filter((r) => r._id !== deletedId && r.id !== deletedId);
      dispatch(fetchReposSuccess(next));
      return next;
    });
  };

  const handleReviewSimulated = (newReview) => {
    setAllReviews((prev) => {
      const next = [newReview, ...prev];
      dispatch(fetchReviewsSuccess(next));
      return next;
    });
    getStats()
      .then((s) => {
        setStats(s);
        dispatch(fetchStatsSuccess(s));
      })
      .catch(() => {});
  };

  const handleQuickSimulate = async () => {
    const target = repos.find((r) => r.isActive !== false) || repos[0];
    if (!target) {
      openConnectDrawer();
      return;
    }
    try {
      setIsSimulatingQuick(true);
      const newRev = await simulateReview(target._id || target.id);
      handleReviewSimulated(newRev);
      handleRepoUpdated({ ...target, prsReviewed: (target.prsReviewed || 0) + 1 });
      setActiveTab('activity');
    } catch (err) {
      setDropMessage(`Simulation failed: ${err.message}`);
    } finally {
      setIsSimulatingQuick(false);
    }
  };

  const openConnectDrawer = () => {
    setIsAdding(true);
    if (activeTab !== 'home' && activeTab !== 'repos') {
      setActiveTab('repos');
    }
    setTimeout(() => {
      reposSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      connectInputRef.current?.focus();
    }, 60);
  };

  // Dropzone handlers
  const processDroppedFile = async (file) => {
    if (!file) return;
    try {
      const text = await file.text();
      stageDiffForPlayground(text, { filename: file.name });
      setActiveTab('playground');
    } catch {
      setDropMessage('Could not read dropped file.');
    }
  };

  const handleDrop = async (e) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      await processDroppedFile(file);
      return;
    }
    const text = e.dataTransfer?.getData('text/plain');
    if (text && text.trim()) {
      stageDiffForPlayground(text, { filename: 'dropped_snippet.diff' });
      setActiveTab('playground');
    }
  };

  const handlePasteDiff = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text || !text.trim()) {
        setActiveTab('playground');
        return;
      }
      stageDiffForPlayground(text, { filename: 'clipboard_patch.diff' });
      setActiveTab('playground');
    } catch {
      setActiveTab('playground');
    }
  };

  const handleOpenSecuritySample = () => {
    stageDiffForPlayground(SECURITY_SAMPLE_PATCH, {
      filename: 'src/auth/loginController.js',
      focus: 'security',
    });
    setActiveTab('playground');
  };

  // Filtered repositories
  const filteredRepos = repos.filter((r) => {
    const matchesSearch = r.name.toLowerCase().includes(searchQuery.toLowerCase());
    if (statusFilter === 'active') return matchesSearch && r.isActive !== false;
    if (statusFilter === 'paused') return matchesSearch && r.isActive === false;
    return matchesSearch;
  });

  // Filtered global reviews
  const filteredReviews = allReviews.filter((r) => {
    const title = (r.title || r.prTitle || '').toLowerCase();
    const repo = (r.repoName || r.repoId?.name || '').toLowerCase();
    const q = searchQuery.toLowerCase();
    return title.includes(q) || repo.includes(q);
  });

  const highTotal = stats?.issueTypes?.high || 0;
  const medTotal = stats?.issueTypes?.medium || 0;
  const lowTotal = stats?.issueTypes?.low || 0;
  const issuesTotal = highTotal + medTotal + lowTotal;
  const activeReposCount = repos.filter((r) => r.isActive !== false).length;

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 xl:grid-cols-[1.1fr_0.95fr] gap-8">
          <div className="space-y-4">
            <div
              className="h-36 rounded-[4px] border animate-pulse"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}
            />
            <div
              className="h-56 rounded-[4px] border animate-pulse"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div
                key={i}
                className="h-24 rounded-[4px] border animate-pulse"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}
              />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div
        className="p-5 rounded-[4px] border text-sm nb-shadow"
        style={{
          backgroundColor: 'var(--danger-bg)',
          borderColor: 'var(--danger-border)',
          color: 'var(--danger-fg)',
        }}
      >
        <p className="font-display font-bold uppercase mb-1">Failed to load dashboard data</p>
        <p className="font-mono text-xs mb-4">{error}</p>
        <button
          type="button"
          onClick={loadAllData}
          className="nb-btn-dark px-3 py-1.5 rounded-[3px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw size={13} /> Retry Connection
        </button>
      </div>
    );
  }

  const connectRepoDrawerJsx = isAdding ? (
    <div
      className="p-5 rounded-[4px] border nb-shadow"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-strong)',
      }}
    >
      <div className="flex items-start justify-between gap-4 mb-3">
        <div>
          <span
            className="font-mono text-[10px] font-bold uppercase tracking-widest"
            style={{ color: 'var(--accent-gold)' }}
          >
            WEBHOOK REGISTRATION
          </span>
          <h3 className="font-display font-black uppercase text-base mt-0.5">
            Connect a GitHub Repository
          </h3>
          <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
            Enter the full <code className="text-[11px]">owner/repository</code> path to monitor incoming Pull Requests automatically.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setIsAdding(false);
            setSubmitError(null);
            setNewRepoName('');
          }}
          className="p-1.5 rounded-[3px] border cursor-pointer"
          style={{
            borderColor: 'var(--border-default)',
            color: 'var(--text-muted)',
          }}
          aria-label="Close form"
        >
          <X size={14} />
        </button>
      </div>

      <form onSubmit={handleConnect} className="space-y-3">
        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            ref={connectInputRef}
            type="text"
            placeholder="owner/repository (e.g. facebook/react)"
            value={newRepoName}
            onChange={(e) => setNewRepoName(e.target.value)}
            className="flex-1 px-3 py-2 text-sm rounded-[3px] border outline-none font-mono"
            style={{
              backgroundColor: 'var(--bg-inset)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-primary)',
            }}
            required
            autoFocus
          />
          <button
            type="submit"
            disabled={submitting}
            className="nb-btn-gold px-4 py-2 rounded-[3px] text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            {submitting ? 'Connecting…' : '+ Connect Repo'}
          </button>
        </div>
        {submitError && (
          <p className="text-xs font-mono" style={{ color: 'var(--danger-fg)' }}>
            {submitError}
          </p>
        )}
      </form>
    </div>
  ) : null;

  return (
    <div className="space-y-8">
      {/* =================================================================
          HOME HERO SPLIT (Exact Neo-Brutalist 2-Column Editorial Layout)
          ================================================================= */}
      {activeTab === 'home' && (
        <section className="grid grid-cols-1 xl:grid-cols-[1.12fr_0.94fr] gap-8 items-start">
          {/* LEFT COLUMN: Headline, CTAs, and Mustard-Gold Dropzone */}
          <div className="space-y-5">
            {/* Eyebrow Line */}
            <div className="flex items-center gap-3 flex-wrap">
              <span
                className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-widest"
                style={{ color: 'var(--text-secondary)' }}
              >
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: 'var(--accent-mint)' }}
                />
                PR PILOT • GEMINI AI ENGINE
              </span>

              <span
                className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-[2px] border border-[#141414] font-mono text-[10px] font-bold uppercase"
                style={{
                  backgroundColor: 'var(--accent-gold)',
                  color: '#141414',
                }}
              >
                <GitPullRequest size={11} />
                {(stats?.totalReviews ?? allReviews.length).toLocaleString()} PRS REVIEWED
              </span>
            </div>

            {/* Bold Display Headline */}
            <h1 className="font-display font-black uppercase tracking-tight leading-[0.95] text-4xl sm:text-[44px]">
              EVERY PULL REQUEST.
              <br />
              REVIEWED IN{' '}
              <span className="nb-tilt-highlight">SECONDS.</span>
            </h1>

            {/* Subtitle */}
            <p className="text-sm sm:text-[15px] max-w-xl leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              Diffs. Bugs. Security. Performance.{' '}
              <strong style={{ color: 'var(--text-primary)' }}>
                All analyzed directly by Gemini Flash
              </strong>
              , posting structured line-by-line reviews to your GitHub pull requests.
            </p>

            {/* Dual CTAs */}
            <div className="flex items-center gap-3 flex-wrap pt-0.5">
              <button
                type="button"
                onClick={openConnectDrawer}
                className="nb-btn-gold px-4 py-2 rounded-[3px] text-xs font-bold flex items-center gap-2 cursor-pointer"
              >
                <Plus size={14} strokeWidth={2.5} />
                <span>Connect repository</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('playground')}
                className="nb-btn-dark px-4 py-2 rounded-[3px] text-xs font-semibold flex items-center gap-2 cursor-pointer"
              >
                <Terminal size={14} />
                <span>Open Playground</span>
              </button>
            </div>

            {/* GOLD DIAGONAL-STRIPED DROPZONE BOX */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`bg-gold-striped border-[1.5px] border-[#141414] rounded-[4px] p-5 sm:p-6 nb-shadow-gold transition-transform ${
                isDragging ? 'scale-[1.01] ring-2 ring-[#ebe9e0]' : ''
              }`}
            >
              <input
                ref={dropFileInputRef}
                type="file"
                accept=".diff,.patch,.txt,.js,.jsx,.ts,.tsx,.py,.go,.java,.rs,.json,.md"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) processDroppedFile(file);
                  e.target.value = '';
                }}
              />

              {/* Top row inside dropzone */}
              <div className="flex items-start justify-between gap-4">
                <button
                  type="button"
                  onClick={() => dropFileInputRef.current?.click()}
                  className="w-14 h-14 rounded-[4px] bg-[#f6f4ec] border-[1.5px] border-[#141414] nb-shadow-ink flex items-center justify-center text-[#141414] hover:bg-white transition-colors cursor-pointer"
                  title="Choose diff or source file"
                >
                  <Plus size={24} strokeWidth={2.2} />
                </button>

                <span className="px-2.5 py-1 rounded-[2px] bg-[#f6f4ec] border border-[#141414] font-mono text-[10px] font-bold uppercase tracking-wider text-[#141414]">
                  UNIVERSAL DIFF DROP
                </span>
              </div>

              {/* Dropzone Headline */}
              <div className="mt-5">
                <h2 className="font-display font-black uppercase text-xl sm:text-2xl tracking-tight text-[#141414]">
                  {isDragging ? 'RELEASE TO ANALYZE PATCH' : 'DROP ANY DIFF OR FILE'}
                </h2>
                <p className="text-xs sm:text-sm font-medium text-[#141414]/85 mt-1">
                  We&apos;ll format it into a patch and inspect every added line.
                </p>
              </div>

              {/* Dropzone Footer Controls */}
              <div className="mt-5 flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => dropFileInputRef.current?.click()}
                    className="px-4 py-2 rounded-[3px] bg-[#141414] hover:bg-[#262626] text-[#f2f0e8] text-xs font-bold border border-[#141414] cursor-pointer transition-colors"
                  >
                    Choose file
                  </button>

                  <button
                    type="button"
                    onClick={handlePasteDiff}
                    className="px-3.5 py-2 rounded-[3px] bg-[#f6f4ec] hover:bg-white text-[#141414] text-xs font-bold border border-[#141414] flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    <ClipboardPaste size={13} />
                    <span>Paste</span>
                    <span className="nb-kbd-light">Ctrl</span>
                    <span className="nb-kbd-light">V</span>
                  </button>
                </div>

                <span className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#141414]/85">
                  <span className="w-2 h-2 rounded-full border border-[#141414] bg-[#7de395]" />
                  INSTANT GEMINI ANALYSIS
                </span>
              </div>

              {dropMessage && (
                <p className="mt-3 font-mono text-[11px] font-semibold text-[#141414]">
                  {dropMessage}
                </p>
              )}
            </div>
          </div>

          {/* RIGHT COLUMN: Powered Banner + 2-Column Bento Telemetry & Capabilities + Gold Strip */}
          <div className="space-y-4">
            {/* Top Banner Card */}
            <div className="nb-card px-4 py-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className="w-7 h-7 rounded-[3px] border flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: 'var(--bg-inset)',
                    borderColor: 'var(--border-strong)',
                    color: 'var(--accent-gold)',
                  }}
                >
                  <Sparkles size={14} />
                </span>
                <div className="flex items-center gap-2 min-w-0 flex-wrap">
                  <span className="font-mono text-[11px] font-bold uppercase tracking-wider">
                    POWERED BY GEMINI FLASH
                  </span>
                  <span className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                    · Multi-model failover &amp; strict JSON schema
                  </span>
                </div>
              </div>
            </div>

            {/* Section Label */}
            <div
              className="font-mono text-[10px] font-semibold uppercase tracking-widest pt-1"
              style={{ color: 'var(--text-muted)' }}
            >
              TELEMETRY &amp; CAPABILITIES
            </div>

            {/* 2x4 Bento Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* 1. Connected Repos */}
              <button
                type="button"
                onClick={() =>
                  reposSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                }
                className="nb-card-interactive p-3.5 text-left flex items-center justify-between gap-3 cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="w-9 h-9 rounded-[4px] border border-[#141414] flex items-center justify-center shrink-0 text-[#141414]"
                    style={{ backgroundColor: '#6eb4ff' }}
                  >
                    <FolderGit2 size={17} />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold flex items-center gap-1.5">
                      <span>Repositories</span>
                      <span className="font-mono text-[11px]" style={{ color: 'var(--accent-gold)' }}>
                        {repos.length}
                      </span>
                    </div>
                    <div className="text-[11px] truncate" style={{ color: 'var(--text-secondary)' }}>
                      {activeReposCount} active webhook pipelines
                    </div>
                  </div>
                </div>
                <ArrowRight size={14} className="shrink-0" style={{ color: 'var(--text-muted)' }} />
              </button>

              {/* 2. PRs Reviewed */}
              <button
                type="button"
                onClick={() => setActiveTab('activity')}
                className="nb-card-interactive p-3.5 text-left flex items-center justify-between gap-3 cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="w-9 h-9 rounded-[4px] border border-[#141414] flex items-center justify-center shrink-0 text-[#141414]"
                    style={{ backgroundColor: '#7de395' }}
                  >
                    <GitPullRequest size={17} />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold flex items-center gap-1.5">
                      <span>PRs Reviewed</span>
                      <span className="font-mono text-[11px]" style={{ color: 'var(--accent-mint)' }}>
                        {stats?.totalReviews || 0}
                      </span>
                    </div>
                    <div className="text-[11px] truncate" style={{ color: 'var(--text-secondary)' }}>
                      Automated Gemini code audits
                    </div>
                  </div>
                </div>
                <ArrowRight size={14} className="shrink-0" style={{ color: 'var(--text-muted)' }} />
              </button>

              {/* 3. Avg Turnaround */}
              <button
                type="button"
                onClick={() => setActiveTab('activity')}
                className="nb-card-interactive p-3.5 text-left flex items-center justify-between gap-3 cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="w-9 h-9 rounded-[4px] border border-[#141414] flex items-center justify-center shrink-0 text-[#141414]"
                    style={{ backgroundColor: '#e4c052' }}
                  >
                    <Zap size={17} />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold flex items-center gap-1.5">
                      <span>Avg Turnaround</span>
                      <span className="font-mono text-[11px]" style={{ color: 'var(--accent-gold)' }}>
                        {stats?.averageTurnaroundTimeSec || 0}s
                      </span>
                    </div>
                    <div className="text-[11px] truncate" style={{ color: 'var(--text-secondary)' }}>
                      End-to-end diff analysis speed
                    </div>
                  </div>
                </div>
                <ArrowRight size={14} className="shrink-0" style={{ color: 'var(--text-muted)' }} />
              </button>

              {/* 4. Issues Caught */}
              <button
                type="button"
                onClick={() => setActiveTab('activity')}
                className="nb-card-interactive p-3.5 text-left flex items-center justify-between gap-3 cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="w-9 h-9 rounded-[4px] border border-[#141414] flex items-center justify-center shrink-0 text-[#141414]"
                    style={{ backgroundColor: '#ff6b6b' }}
                  >
                    <Shield size={17} />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold flex items-center gap-1.5">
                      <span>Issues Caught</span>
                      <span className="font-mono text-[11px]" style={{ color: 'var(--danger-fg)' }}>
                        {issuesTotal}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono truncate" style={{ color: 'var(--text-secondary)' }}>
                      {highTotal}H · {medTotal}M · {lowTotal}L severity
                    </div>
                  </div>
                </div>
                <ArrowRight size={14} className="shrink-0" style={{ color: 'var(--text-muted)' }} />
              </button>

              {/* 5. AI Diff Playground */}
              <button
                type="button"
                onClick={() => setActiveTab('playground')}
                className="nb-card-interactive p-3.5 text-left flex items-center justify-between gap-3 cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="w-9 h-9 rounded-[4px] border border-[#141414] flex items-center justify-center shrink-0 text-[#141414]"
                    style={{ backgroundColor: '#c084fc' }}
                  >
                    <Sparkles size={17} />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold">AI Playground</div>
                    <div className="text-[11px] truncate" style={{ color: 'var(--text-secondary)' }}>
                      Test raw git patches live
                    </div>
                  </div>
                </div>
                <ArrowRight size={14} className="shrink-0" style={{ color: 'var(--text-muted)' }} />
              </button>

              {/* 6. Security Audit Sample */}
              <button
                type="button"
                onClick={handleOpenSecuritySample}
                className="nb-card-interactive p-3.5 text-left flex items-center justify-between gap-3 cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="w-9 h-9 rounded-[4px] border border-[#141414] flex items-center justify-center shrink-0 text-[#141414]"
                    style={{ backgroundColor: '#fb923c' }}
                  >
                    <Terminal size={17} />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold">Security Sample</div>
                    <div className="text-[11px] truncate" style={{ color: 'var(--text-secondary)' }}>
                      Load SQLi &amp; JWT leak test patch
                    </div>
                  </div>
                </div>
                <ArrowRight size={14} className="shrink-0" style={{ color: 'var(--text-muted)' }} />
              </button>

              {/* 7. Activity Audit Log */}
              <button
                type="button"
                onClick={() => setActiveTab('activity')}
                className="nb-card-interactive p-3.5 text-left flex items-center justify-between gap-3 cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="w-9 h-9 rounded-[4px] border border-[#141414] flex items-center justify-center shrink-0 text-[#141414]"
                    style={{ backgroundColor: '#38bdf8' }}
                  >
                    <History size={17} />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold">Activity Feed</div>
                    <div className="text-[11px] truncate" style={{ color: 'var(--text-secondary)' }}>
                      Browse {allReviews.length} review records
                    </div>
                  </div>
                </div>
                <ArrowRight size={14} className="shrink-0" style={{ color: 'var(--text-muted)' }} />
              </button>

              {/* 8. Dashed Connect Repo Slot (matches "+ Your brand here") */}
              <button
                type="button"
                onClick={openConnectDrawer}
                className="p-3.5 rounded-[4px] border border-dashed text-left flex items-center justify-between gap-3 transition-colors cursor-pointer hover:bg-[var(--bg-surface)]"
                style={{ borderColor: 'var(--border-strong)' }}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="w-9 h-9 rounded-[4px] border border-dashed flex items-center justify-center shrink-0"
                    style={{ borderColor: 'var(--border-strong)', color: 'var(--text-secondary)' }}
                  >
                    <Plus size={16} />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold">Add Repository</div>
                    <div className="text-[11px] truncate" style={{ color: 'var(--text-secondary)' }}>
                      Connect owner/repo webhook
                    </div>
                  </div>
                </div>
                <ArrowRight size={14} className="shrink-0" style={{ color: 'var(--text-muted)' }} />
              </button>
            </div>

            {/* Bottom Gold Action Strip (matches bottom yellow slot block) */}
            <div className="pt-1 space-y-1.5">
              <div
                className="font-mono text-[10px] font-semibold uppercase tracking-widest"
                style={{ color: 'var(--text-muted)' }}
              >
                SYNTHETIC PR SIMULATOR
              </div>
              <div className="bg-gold-striped border-[1.5px] border-[#141414] rounded-[4px] px-4 py-3 nb-shadow-gold flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-display font-black uppercase text-xs text-[#141414]">
                    {repos.length > 0 ? `TEST PR ON ${repos[0].name}` : 'SIMULATE AN AI PR REVIEW'}
                  </div>
                  <div className="text-[11px] font-medium text-[#141414]/80 truncate">
                    Trigger live Gemini diff inspection with sample vulnerabilities
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleQuickSimulate}
                  disabled={isSimulatingQuick}
                  className="px-3 py-1.5 rounded-[3px] bg-[#141414] text-[#f2f0e8] hover:bg-[#262626] text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
                >
                  {isSimulatingQuick ? (
                    <>
                      <Loader2 size={12} className="animate-spin" />
                      <span>Running…</span>
                    </>
                  ) : (
                    <>
                      <Play size={12} />
                      <span>Simulate</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* =================================================================
          SECONDARY TAB HEADER STATS (when viewing ?tab=repos explicitly)
          ================================================================= */}
      {activeTab === 'repos' && (
        <StatsSummary stats={stats} totalRepos={repos.length} />
      )}

      {/* =================================================================
          WORKSPACE TABS & SECTION CONTENT
          ================================================================= */}
      <div ref={reposSectionRef} className="space-y-5">
        {/* Crisp Neo-Brutalist Navigation Tabs */}
        <div
          className="flex items-center justify-between border-b gap-4 flex-wrap"
          style={{ borderColor: 'var(--border-default)' }}
        >
          <div className="flex items-center gap-1 sm:gap-2 overflow-x-auto">
            <button
              type="button"
              onClick={() => setActiveTab('home')}
              className="pb-3 px-3 text-xs font-mono font-bold uppercase tracking-wider flex items-center gap-2 border-b-2 transition-colors cursor-pointer whitespace-nowrap"
              style={{
                borderColor: activeTab === 'home' ? 'var(--accent-gold)' : 'transparent',
                color: activeTab === 'home' ? 'var(--text-primary)' : 'var(--text-muted)',
              }}
            >
              <FolderGit2 size={14} />
              Connected Repos ({repos.length})
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('activity')}
              className="pb-3 px-3 text-xs font-mono font-bold uppercase tracking-wider flex items-center gap-2 border-b-2 transition-colors cursor-pointer whitespace-nowrap"
              style={{
                borderColor: activeTab === 'activity' ? 'var(--accent-gold)' : 'transparent',
                color: activeTab === 'activity' ? 'var(--text-primary)' : 'var(--text-muted)',
              }}
            >
              <History size={14} />
              Review Activity ({allReviews.length})
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('playground')}
              className="pb-3 px-3 text-xs font-mono font-bold uppercase tracking-wider flex items-center gap-2 border-b-2 transition-colors cursor-pointer whitespace-nowrap"
              style={{
                borderColor: activeTab === 'playground' ? 'var(--accent-gold)' : 'transparent',
                color: activeTab === 'playground' ? 'var(--text-primary)' : 'var(--text-muted)',
              }}
            >
              <Sparkles size={14} style={{ color: 'var(--accent-gold)' }} />
              AI Playground
            </button>
          </div>

          <button
            type="button"
            onClick={loadAllData}
            className="pb-3 font-mono text-[11px] uppercase tracking-wider flex items-center gap-1.5 hover:underline cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
            title="Refresh dashboard"
          >
            <RefreshCw size={12} />
            Refresh
          </button>
        </div>

        {/* REPOSITORIES LIST (shown on both 'home' and 'repos' tabs) */}
        {(activeTab === 'home' || activeTab === 'repos') && (
          <div className="space-y-4">
            {/* Search, Filter & Add Controls */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2 flex-1 max-w-md">
                <div
                  className="flex items-center gap-2 px-3 py-2 rounded-[3px] border w-full text-xs"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-default)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <Search size={14} style={{ color: 'var(--text-muted)' }} />
                  <input
                    type="text"
                    placeholder="Filter repositories..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full bg-transparent outline-none font-mono text-xs"
                  />
                </div>

                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="text-xs font-mono px-3 py-2 rounded-[3px] border font-semibold outline-none cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-default)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <option value="all">ALL</option>
                  <option value="active">ACTIVE</option>
                  <option value="paused">PAUSED</option>
                </select>
              </div>

              {!isAdding && (
                <button
                  type="button"
                  onClick={() => setIsAdding(true)}
                  className="nb-btn-gold px-3.5 py-2 rounded-[3px] text-xs font-bold flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
                >
                  <Plus size={14} strokeWidth={2.5} />
                  Connect Repository
                </button>
              )}
            </div>

            {/* Inline Connect Repo Drawer */}
            {connectRepoDrawerJsx}

            {/* Repo Cards */}
            {filteredRepos.length === 0 ? (
              <div
                className="p-10 rounded-[4px] border border-dashed text-center"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-strong)',
                }}
              >
                <FolderGit2
                  size={30}
                  className="mx-auto mb-2.5 opacity-60"
                  style={{ color: 'var(--accent-gold)' }}
                />
                <p className="font-display font-bold uppercase text-sm">
                  {searchQuery
                    ? 'No repositories match your filter'
                    : 'No repositories connected yet'}
                </p>
                <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
                  Connect an <code className="text-[11px]">owner/repo</code> to activate automated Gemini AI code reviews.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3">
                {filteredRepos.map((repo) => (
                  <RepoCard
                    key={repo._id || repo.id}
                    repo={repo}
                    onRepoUpdated={handleRepoUpdated}
                    onRepoDeleted={handleRepoDeleted}
                    onReviewSimulated={handleReviewSimulated}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* GLOBAL REVIEW ACTIVITY FEED */}
        {activeTab === 'activity' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div
                className="flex items-center gap-2 px-3 py-2 rounded-[3px] border w-full max-w-md text-xs"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-default)',
                  color: 'var(--text-primary)',
                }}
              >
                <Search size={14} style={{ color: 'var(--text-muted)' }} />
                <input
                  type="text"
                  placeholder="Filter reviews by PR title or repo..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full bg-transparent outline-none font-mono text-xs"
                />
              </div>
            </div>

            {filteredReviews.length === 0 ? (
              <div
                className="p-10 rounded-[4px] border border-dashed text-center text-xs font-mono"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-strong)',
                  color: 'var(--text-secondary)',
                }}
              >
                NO REVIEWS FOUND. OPEN A PR OR CLICK SIMULATE ON ANY REPOSITORY.
              </div>
            ) : (
              <div className="nb-card overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr
                      className="border-b font-mono text-[11px] uppercase tracking-wider"
                      style={{
                        backgroundColor: 'var(--bg-elevated)',
                        borderColor: 'var(--border-default)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      <th className="py-2.5 px-4">Repository</th>
                      <th className="py-2.5 px-4">Pull Request</th>
                      <th className="py-2.5 px-4">Date</th>
                      <th className="py-2.5 px-4">Issues Found</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredReviews.map((review) => {
                      const rName = review.repoName || review.repoId?.name || 'repo';
                      return (
                        <ReviewRow
                          key={review._id || review.id}
                          review={review}
                          repoName={rName}
                          showRepoBadge={true}
                        />
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* INTERACTIVE AI PLAYGROUND */}
        {activeTab === 'playground' && <Playground />}
      </div>
    </div>
  );
}
