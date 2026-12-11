import React from 'react';
import { GitPullRequest, Zap, ShieldAlert, FolderGit2 } from 'lucide-react';

export default function StatsSummary({ stats, totalRepos = 0 }) {
  if (!stats) return null;

  const high = stats.issueTypes?.high || 0;
  const medium = stats.issueTypes?.medium || 0;
  const low = stats.issueTypes?.low || 0;
  const totalIssues = high + medium + low;

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-2">
      {/* Repositories */}
      <div className="nb-card p-4">
        <div className="flex items-center justify-between">
          <span
            className="font-mono text-[10px] font-bold uppercase tracking-wider"
            style={{ color: 'var(--text-muted)' }}
          >
            Repositories
          </span>
          <span
            className="w-7 h-7 rounded-[3px] border border-[#141414] flex items-center justify-center text-[#141414]"
            style={{ backgroundColor: '#6eb4ff' }}
          >
            <FolderGit2 size={14} />
          </span>
        </div>
        <p className="font-display font-black text-2xl mt-2">{totalRepos}</p>
        <p className="text-[11px] font-mono mt-1" style={{ color: 'var(--text-secondary)' }}>
          Active CI pipelines
        </p>
      </div>

      {/* Total PRs Reviewed */}
      <div className="nb-card p-4">
        <div className="flex items-center justify-between">
          <span
            className="font-mono text-[10px] font-bold uppercase tracking-wider"
            style={{ color: 'var(--text-muted)' }}
          >
            PRs Reviewed
          </span>
          <span
            className="w-7 h-7 rounded-[3px] border border-[#141414] flex items-center justify-center text-[#141414]"
            style={{ backgroundColor: 'var(--accent-mint)' }}
          >
            <GitPullRequest size={14} />
          </span>
        </div>
        <p className="font-display font-black text-2xl mt-2">{stats.totalReviews || 0}</p>
        <p className="text-[11px] font-mono mt-1" style={{ color: 'var(--text-secondary)' }}>
          Automated Gemini audits
        </p>
      </div>

      {/* Avg Speed */}
      <div className="nb-card p-4">
        <div className="flex items-center justify-between">
          <span
            className="font-mono text-[10px] font-bold uppercase tracking-wider"
            style={{ color: 'var(--text-muted)' }}
          >
            Avg Turnaround
          </span>
          <span
            className="w-7 h-7 rounded-[3px] border border-[#141414] flex items-center justify-center text-[#141414]"
            style={{ backgroundColor: 'var(--accent-gold)' }}
          >
            <Zap size={14} />
          </span>
        </div>
        <p className="font-display font-black text-2xl mt-2">
          {stats.averageTurnaroundTimeSec || 0}s
        </p>
        <p className="text-[11px] font-mono mt-1" style={{ color: 'var(--text-secondary)' }}>
          Mean review latency
        </p>
      </div>

      {/* Issues Breakdown */}
      <div className="nb-card p-4">
        <div className="flex items-center justify-between">
          <span
            className="font-mono text-[10px] font-bold uppercase tracking-wider"
            style={{ color: 'var(--text-muted)' }}
          >
            Issues ({totalIssues})
          </span>
          <span
            className="w-7 h-7 rounded-[3px] border border-[#141414] flex items-center justify-center text-[#141414]"
            style={{ backgroundColor: '#ff6b6b' }}
          >
            <ShieldAlert size={14} />
          </span>
        </div>
        <div className="flex items-center gap-1.5 mt-3 flex-wrap font-mono text-[11px] font-bold">
          <span
            className="px-2 py-0.5 rounded-[2px] border"
            style={{
              backgroundColor: 'var(--danger-bg)',
              borderColor: 'var(--danger-border)',
              color: 'var(--danger-fg)',
            }}
          >
            {high} H
          </span>
          <span
            className="px-2 py-0.5 rounded-[2px] border"
            style={{
              backgroundColor: 'var(--warning-bg)',
              borderColor: 'var(--warning-border)',
              color: 'var(--warning-fg)',
            }}
          >
            {medium} M
          </span>
          <span
            className="px-2 py-0.5 rounded-[2px] border"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-secondary)',
            }}
          >
            {low} L
          </span>
        </div>
      </div>
    </div>
  );
}
