import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  GitBranch,
  CheckCircle,
  XCircle,
  Trash2,
  Play,
  Shield,
  Cpu,
  FileText,
  Eye,
  Loader2,
  ArrowRight,
  Sliders,
} from 'lucide-react';
import { updateRepoSettings, deleteRepo, simulateReview } from '../api';

export default function RepoCard({ repo, onRepoUpdated, onRepoDeleted, onReviewSimulated }) {
  const [showSettings, setShowSettings] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [isSimulating, setIsSimulating] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [actionError, setActionError] = useState(null);

  const [focus, setFocus] = useState(repo.settings?.reviewFocus || 'full');
  const [minSeverity, setMinSeverity] = useState(repo.settings?.minSeverity || 'low');
  const [isActive, setIsActive] = useState(repo.isActive !== false);

  useEffect(() => {
    setFocus(repo.settings?.reviewFocus || 'full');
    setMinSeverity(repo.settings?.minSeverity || 'low');
    setIsActive(repo.isActive !== false);
  }, [repo.isActive, repo.settings?.reviewFocus, repo.settings?.minSeverity]);

  const encodedName = encodeURIComponent(repo.name);
  const repoId = repo._id || repo.id;

  const getFocusBadge = (f) => {
    switch (f) {
      case 'security':
        return { label: 'Security', color: '#ff6b6b', icon: <Shield size={11} /> };
      case 'performance':
        return { label: 'Performance', color: '#e4c052', icon: <Cpu size={11} /> };
      case 'style':
        return { label: 'Style', color: '#6eb4ff', icon: <FileText size={11} /> };
      default:
        return { label: 'Full Review', color: '#c084fc', icon: <Eye size={11} /> };
    }
  };

  const focusInfo = getFocusBadge(repo.settings?.reviewFocus || 'full');

  const handleSaveSettings = async (e) => {
    e?.preventDefault?.();
    try {
      setIsUpdating(true);
      setActionError(null);
      const updated = await updateRepoSettings(repoId, {
        reviewFocus: focus,
        minSeverity,
        isActive,
      });
      setShowSettings(false);
      if (onRepoUpdated) onRepoUpdated(updated);
    } catch (err) {
      setActionError(`Failed to save settings: ${err.message}`);
    } finally {
      setIsUpdating(false);
    }
  };

  const handleToggleActive = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      setIsUpdating(true);
      setActionError(null);
      const updated = await updateRepoSettings(repoId, {
        isActive: !isActive,
      });
      setIsActive(!isActive);
      if (onRepoUpdated) onRepoUpdated(updated);
    } catch (err) {
      setActionError(`Failed to update status: ${err.message}`);
    } finally {
      setIsUpdating(false);
    }
  };

  const handleDelete = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!window.confirm(`Are you sure you want to disconnect ${repo.name}?`)) return;

    try {
      setIsDeleting(true);
      setActionError(null);
      await deleteRepo(repoId);
      if (onRepoDeleted) onRepoDeleted(repoId);
    } catch (err) {
      setActionError(`Failed to disconnect: ${err.message}`);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleSimulate = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      setIsSimulating(true);
      setActionError(null);
      const newRev = await simulateReview(repoId);
      if (onReviewSimulated) onReviewSimulated(newRev);
      if (onRepoUpdated) {
        onRepoUpdated({ ...repo, prsReviewed: (repo.prsReviewed || 0) + 1 });
      }
    } catch (err) {
      setActionError(`Simulation failed: ${err.message}`);
    } finally {
      setIsSimulating(false);
    }
  };

  return (
    <div className="nb-card-interactive">
      <div className="p-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          {/* Main Repo Info */}
          <Link
            to={`/repo/${encodedName}`}
            className="flex-1 min-w-0 flex items-start gap-3.5 hover:no-underline group"
          >
            <span
              className="w-9 h-9 rounded-[4px] border border-[#141414] flex items-center justify-center shrink-0 text-[#141414] mt-0.5"
              style={{ backgroundColor: focusInfo.color }}
            >
              <GitBranch size={17} />
            </span>

            <div className="min-w-0">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h3
                  className="font-mono font-bold text-sm sm:text-base group-hover:underline truncate"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {repo.name}
                </h3>

                {/* Active / Paused Toggle Pill */}
                <button
                  type="button"
                  onClick={handleToggleActive}
                  disabled={isUpdating}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[2px] font-mono text-[10px] font-bold uppercase border cursor-pointer transition-opacity hover:opacity-85"
                  style={
                    isActive
                      ? {
                          backgroundColor: 'var(--accent-mint)',
                          borderColor: '#141414',
                          color: '#141414',
                        }
                      : {
                          backgroundColor: 'var(--bg-inset)',
                          borderColor: 'var(--border-strong)',
                          color: 'var(--text-muted)',
                        }
                  }
                  title="Click to toggle active status"
                >
                  {isActive ? (
                    <>
                      <CheckCircle size={10} />
                      ACTIVE
                    </>
                  ) : (
                    <>
                      <XCircle size={10} />
                      PAUSED
                    </>
                  )}
                </button>
              </div>

              <div
                className="flex items-center gap-3 mt-1.5 flex-wrap font-mono text-[11px]"
                style={{ color: 'var(--text-secondary)' }}
              >
                <span>
                  {repo.prsReviewed ?? 0} {repo.prsReviewed === 1 ? 'review' : 'reviews'}
                </span>
                <span>·</span>
                <span className="inline-flex items-center gap-1">
                  {focusInfo.icon}
                  {focusInfo.label}
                </span>
                <span>·</span>
                <span>
                  min:{' '}
                  <strong className="uppercase" style={{ color: 'var(--text-primary)' }}>
                    {repo.settings?.minSeverity || 'low'}
                  </strong>
                </span>
              </div>
            </div>
          </Link>

          {/* Action Buttons */}
          <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
            <button
              type="button"
              onClick={handleSimulate}
              disabled={isSimulating}
              className="nb-btn-dark px-3 py-1.5 rounded-[3px] text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              title="Trigger a test automated review on this repo"
            >
              {isSimulating ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <Play size={13} style={{ color: 'var(--accent-gold)' }} />
              )}
              <span>Test Review</span>
            </button>

            <button
              type="button"
              onClick={() => setShowSettings(!showSettings)}
              className="p-2 rounded-[3px] border cursor-pointer transition-colors"
              style={
                showSettings
                  ? {
                      backgroundColor: 'var(--accent-gold)',
                      borderColor: '#141414',
                      color: '#141414',
                    }
                  : {
                      backgroundColor: 'var(--bg-inset)',
                      borderColor: 'var(--border-strong)',
                      color: 'var(--text-secondary)',
                    }
              }
              title="Configure Review Focus & Rules"
              aria-label="Repository settings"
            >
              <Sliders size={14} />
            </button>

            <button
              type="button"
              onClick={handleDelete}
              disabled={isDeleting}
              className="p-2 rounded-[3px] border cursor-pointer transition-colors hover:text-[#ff6b6b]"
              style={{
                backgroundColor: 'var(--bg-inset)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-secondary)',
              }}
              title="Disconnect repository"
              aria-label="Disconnect repository"
            >
              {isDeleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
            </button>

            <Link
              to={`/repo/${encodedName}`}
              className="p-2 rounded-[3px] border transition-colors hover:no-underline"
              style={{
                backgroundColor: 'var(--bg-inset)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-primary)',
              }}
              title="Open repository reviews"
            >
              <ArrowRight size={14} />
            </Link>
          </div>
        </div>

        {/* Action Error Notice */}
        {actionError && (
          <div
            className="mt-3 p-2.5 rounded-[3px] border font-mono text-xs flex items-center justify-between gap-2"
            style={{
              backgroundColor: 'var(--danger-bg)',
              borderColor: 'var(--danger-border)',
              color: 'var(--danger-fg)',
            }}
          >
            <span>{actionError}</span>
            <button
              type="button"
              onClick={() => setActionError(null)}
              className="underline cursor-pointer shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Collapsible Settings Drawer */}
        {showSettings && (
          <div
            className="mt-4 pt-4 border-t"
            style={{ borderColor: 'var(--border-default)' }}
          >
            <form onSubmit={handleSaveSettings} className="space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <span className="font-mono text-[11px] font-bold uppercase tracking-wider">
                  Repository Rules
                </span>
                <span className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Tailors Gemini&apos;s inspection prompt
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    className="block font-mono text-[11px] font-semibold uppercase mb-1"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Review Focus Area
                  </label>
                  <select
                    value={focus}
                    onChange={(e) => setFocus(e.target.value)}
                    className="w-full text-xs font-mono px-3 py-2 rounded-[3px] border outline-none cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-inset)',
                      borderColor: 'var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <option value="full">Full Review (Bugs, Security, Perf, Style)</option>
                    <option value="security">Security Only (Injections, Auth, Leaks)</option>
                    <option value="performance">Performance Only (Complexity, Memory, I/O)</option>
                    <option value="style">Style Only (Readability, Naming, Lint)</option>
                  </select>
                </div>

                <div>
                  <label
                    className="block font-mono text-[11px] font-semibold uppercase mb-1"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Minimum Severity Threshold
                  </label>
                  <select
                    value={minSeverity}
                    onChange={(e) => setMinSeverity(e.target.value)}
                    className="w-full text-xs font-mono px-3 py-2 rounded-[3px] border outline-none cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-inset)',
                      borderColor: 'var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <option value="low">Low + Above (Report all issues)</option>
                    <option value="medium">Medium + Above (Warnings &amp; Critical)</option>
                    <option value="high">High Only (Critical Blockers Only)</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowSettings(false)}
                  className="nb-btn-dark px-3 py-1.5 rounded-[3px] text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isUpdating}
                  className="nb-btn-gold px-3.5 py-1.5 rounded-[3px] text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {isUpdating ? 'Saving…' : 'Save Rules'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
