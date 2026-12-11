import React from 'react';
import { useNavigate } from 'react-router-dom';
import { GitPullRequest, AlertCircle, AlertTriangle, Info, CheckCircle2 } from 'lucide-react';

function IssuesDisplay({ review }) {
  const stats = review.summaryStats;
  if (stats) {
    const high = stats.highCount || 0;
    const medium = stats.mediumCount || 0;
    const low = stats.lowCount || 0;

    if (high === 0 && medium === 0 && low === 0) {
      return (
        <span
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[2px] border border-[#141414] font-mono text-[10px] font-bold uppercase"
          style={{
            backgroundColor: 'var(--accent-mint)',
            color: '#141414',
          }}
        >
          <CheckCircle2 size={11} />
          CLEAN
        </span>
      );
    }

    return (
      <div className="flex gap-1.5 items-center flex-wrap font-mono text-[11px] font-semibold">
        {high > 0 && (
          <span
            className="flex items-center gap-1 px-2 py-0.5 rounded-[2px] border"
            style={{
              backgroundColor: 'var(--danger-bg)',
              borderColor: 'var(--danger-border)',
              color: 'var(--danger-fg)',
            }}
          >
            <AlertCircle size={11} />
            {high} HIGH
          </span>
        )}
        {medium > 0 && (
          <span
            className="flex items-center gap-1 px-2 py-0.5 rounded-[2px] border"
            style={{
              backgroundColor: 'var(--warning-bg)',
              borderColor: 'var(--warning-border)',
              color: 'var(--warning-fg)',
            }}
          >
            <AlertTriangle size={11} />
            {medium} MED
          </span>
        )}
        {low > 0 && (
          <span
            className="flex items-center gap-1 px-2 py-0.5 rounded-[2px] border"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-secondary)',
            }}
          >
            <Info size={11} />
            {low} LOW
          </span>
        )}
      </div>
    );
  }

  const summary = review.issueSummary;
  if (!summary || summary.toLowerCase().includes('0 issues')) {
    return (
      <span
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[2px] border border-[#141414] font-mono text-[10px] font-bold uppercase"
        style={{ backgroundColor: 'var(--accent-mint)', color: '#141414' }}
      >
        <CheckCircle2 size={11} />
        CLEAN
      </span>
    );
  }

  return (
    <span className="font-mono text-xs" style={{ color: 'var(--text-secondary)' }}>
      {summary}
    </span>
  );
}

export default function ReviewRow({ review, repoName, showRepoBadge = false }) {
  const navigate = useNavigate();
  const effectiveRepo = repoName || review.repoName || review.repoId?.name || 'repo';
  const encodedRepo = encodeURIComponent(effectiveRepo);
  const reviewId = review._id || review.id;
  const title = review.title || review.prTitle;

  return (
    <tr
      onClick={() => navigate(`/repo/${encodedRepo}/review/${reviewId}`)}
      className="border-b cursor-pointer transition-colors"
      style={{ borderColor: 'var(--border-default)' }}
      onMouseEnter={(e) => {
        e.currentTarget.style.backgroundColor = 'var(--bg-elevated)';
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.backgroundColor = 'transparent';
      }}
    >
      {showRepoBadge && (
        <td className="py-3 px-4 text-xs whitespace-nowrap">
          <span
            className="px-2 py-0.5 rounded-[2px] border font-mono text-[11px] font-semibold"
            style={{
              backgroundColor: 'var(--bg-inset)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-secondary)',
            }}
          >
            {effectiveRepo}
          </span>
        </td>
      )}

      <td className="py-3 px-4">
        <div className="flex items-center gap-2.5 flex-wrap">
          <GitPullRequest
            size={15}
            className="shrink-0"
            style={{ color: 'var(--accent-mint)' }}
          />
          <span
            className="font-mono text-xs font-bold px-1.5 py-0.5 rounded-[2px] border"
            style={{
              backgroundColor: 'var(--bg-inset)',
              borderColor: 'var(--border-default)',
              color: 'var(--accent-gold)',
            }}
          >
            #{review.pullNumber}
          </span>
          <span className="font-semibold text-sm" style={{ color: 'var(--text-primary)' }}>
            {title}
          </span>
          {review.sender && (
            <span className="font-mono text-[11px] hidden md:inline" style={{ color: 'var(--text-muted)' }}>
              @{review.sender}
            </span>
          )}
        </div>
      </td>

      <td
        className="py-3 px-4 font-mono text-xs whitespace-nowrap"
        style={{ color: 'var(--text-muted)' }}
      >
        {review.date}
      </td>

      <td className="py-3 px-4">
        <IssuesDisplay review={review} />
      </td>
    </tr>
  );
}
