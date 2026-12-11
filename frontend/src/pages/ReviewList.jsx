import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  getRepoReviews,
  simulateReview,
  getConnectedRepos,
  connectRepo,
} from '../api';
import ReviewRow from '../components/ReviewRow';
import {
  ChevronLeft,
  Search,
  Play,
  Loader2,
  Filter,
  ShieldAlert,
  AlertTriangle,
  Info,
  ExternalLink,
  GitPullRequest,
} from 'lucide-react';

export default function ReviewList() {
  const { repoName } = useParams();
  const decodedRepoName = decodeURIComponent(repoName);

  const [reviews, setReviews] = useState([]);
  const [repoObj, setRepoObj] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [isSimulating, setIsSimulating] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [severityFilter, setSeverityFilter] = useState('all');

  useEffect(() => {
    loadData();
  }, [decodedRepoName]);

  const loadData = async () => {
    try {
      setLoading(true);
      setError(null);
      const [reviewData, repos] = await Promise.all([
        getRepoReviews(decodedRepoName),
        getConnectedRepos().catch(() => []),
      ]);
      setReviews(reviewData || []);
      const found = repos.find(
        (r) => r.name.toLowerCase() === decodedRepoName.toLowerCase()
      );
      setRepoObj(found || null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleSimulate = async () => {
    setActionError(null);
    let targetId = repoObj?._id || repoObj?.id || reviews[0]?.repoId?._id;
    if (!targetId) {
      try {
        setIsSimulating(true);
        const newRepo = await connectRepo(decodedRepoName);
        setRepoObj(newRepo);
        targetId = newRepo._id || newRepo.id;
      } catch (err) {
        setIsSimulating(false);
        setActionError(`Could not connect repository: ${err.message}`);
        return;
      }
    }
    if (!targetId) return;
    try {
      setIsSimulating(true);
      const newRev = await simulateReview(targetId);
      setReviews((prev) => [newRev, ...prev]);
    } catch (err) {
      setActionError(`Simulation failed: ${err.message}`);
    } finally {
      setIsSimulating(false);
    }
  };

  let totalHigh = 0;
  let totalMedium = 0;
  let totalLow = 0;

  reviews.forEach((review) => {
    const s = review.summaryStats;
    if (s) {
      totalHigh += s.highCount || 0;
      totalMedium += s.mediumCount || 0;
      totalLow += s.lowCount || 0;
    }
  });

  const totalIssues = totalHigh + totalMedium + totalLow;

  const filteredReviews = reviews.filter((review) => {
    const title = (review.title || review.prTitle || '').toLowerCase();
    const author = (review.sender || '').toLowerCase();
    const num = String(review.pullNumber || '');
    const q = searchQuery.toLowerCase();
    const matchesSearch = title.includes(q) || author.includes(q) || num.includes(q);

    if (!matchesSearch) return false;

    const high = review.summaryStats?.highCount || 0;
    const med = review.summaryStats?.mediumCount || 0;
    const low = review.summaryStats?.lowCount || 0;

    if (severityFilter === 'high') return high > 0;
    if (severityFilter === 'medium') return med > 0;
    if (severityFilter === 'clean') return high === 0 && med === 0 && low === 0;

    return true;
  });

  if (loading) {
    return (
      <div className="space-y-4">
        <div
          className="h-24 rounded-[4px] border animate-pulse"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}
        />
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-16 rounded-[4px] border animate-pulse"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}
          />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div
        className="p-4 rounded-[4px] border font-mono text-xs"
        style={{
          backgroundColor: 'var(--danger-bg)',
          borderColor: 'var(--danger-border)',
          color: 'var(--danger-fg)',
        }}
      >
        Failed to load reviews: {error}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <Link
            to="/"
            className="inline-flex items-center gap-1 font-mono text-[11px] font-bold uppercase tracking-wider mb-2 hover:underline"
            style={{ color: 'var(--accent-gold)' }}
          >
            <ChevronLeft size={14} />
            Back to Repositories
          </Link>

          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="font-display font-black uppercase text-2xl sm:text-3xl tracking-tight">
              {decodedRepoName}
            </h1>
            <a
              href={`https://github.com/${decodedRepoName}`}
              target="_blank"
              rel="noopener noreferrer"
              className="nb-btn-dark px-2.5 py-1 rounded-[3px] font-mono text-[11px] font-semibold inline-flex items-center gap-1 hover:no-underline"
              title="Open repository on GitHub"
            >
              <ExternalLink size={12} />
              GitHub
            </a>
          </div>

          <p className="font-mono text-xs mt-1.5" style={{ color: 'var(--text-secondary)' }}>
            {reviews.length} pull {reviews.length === 1 ? 'request' : 'requests'} reviewed ·{' '}
            {totalIssues} {totalIssues === 1 ? 'issue' : 'issues'} detected
          </p>
        </div>

        <button
          type="button"
          onClick={handleSimulate}
          disabled={isSimulating}
          className="nb-btn-gold px-4 py-2 rounded-[3px] text-xs font-bold uppercase tracking-wider flex items-center gap-2 self-start sm:self-center cursor-pointer disabled:opacity-50"
        >
          {isSimulating ? (
            <>
              <Loader2 size={14} className="animate-spin" />
              Analyzing New PR…
            </>
          ) : (
            <>
              <Play size={14} />
              Simulate PR Review
            </>
          )}
        </button>
      </div>

      {/* Action Error */}
      {actionError && (
        <div
          className="p-3 rounded-[4px] border font-mono text-xs flex items-center justify-between gap-3"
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

      {/* Severity Scorecard */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="nb-card p-3.5">
          <span
            className="font-mono text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5"
            style={{ color: 'var(--text-muted)' }}
          >
            <GitPullRequest size={12} style={{ color: 'var(--accent-mint)' }} /> Total Reviews
          </span>
          <p className="font-display font-black text-2xl mt-1.5">{reviews.length}</p>
        </div>

        <div className="nb-card p-3.5">
          <span
            className="font-mono text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5"
            style={{ color: 'var(--danger-fg)' }}
          >
            <ShieldAlert size={12} /> High Severity
          </span>
          <p
            className="font-display font-black text-2xl mt-1.5"
            style={{ color: 'var(--danger-fg)' }}
          >
            {totalHigh}
          </p>
        </div>

        <div className="nb-card p-3.5">
          <span
            className="font-mono text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5"
            style={{ color: 'var(--warning-fg)' }}
          >
            <AlertTriangle size={12} /> Medium Warnings
          </span>
          <p
            className="font-display font-black text-2xl mt-1.5"
            style={{ color: 'var(--warning-fg)' }}
          >
            {totalMedium}
          </p>
        </div>

        <div className="nb-card p-3.5">
          <span
            className="font-mono text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5"
            style={{ color: 'var(--text-secondary)' }}
          >
            <Info size={12} /> Low / Style
          </span>
          <p className="font-display font-black text-2xl mt-1.5">{totalLow}</p>
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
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
            placeholder="Search pull requests, #number, or authors..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-transparent outline-none font-mono text-xs"
          />
        </div>

        <div className="flex items-center gap-2">
          <Filter size={14} style={{ color: 'var(--text-muted)' }} />
          <select
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            className="text-xs font-mono px-3 py-2 rounded-[3px] border font-semibold outline-none cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-default)',
              color: 'var(--text-primary)',
            }}
          >
            <option value="all">ALL SEVERITIES</option>
            <option value="high">HIGH ISSUES ONLY</option>
            <option value="medium">MEDIUM ISSUES ONLY</option>
            <option value="clean">CLEAN / 0 ISSUES</option>
          </select>
        </div>
      </div>

      {/* Reviews Table */}
      {filteredReviews.length === 0 ? (
        <div
          className="p-10 rounded-[4px] border border-dashed text-center font-mono text-xs"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-strong)',
            color: 'var(--text-secondary)',
          }}
        >
          {searchQuery || severityFilter !== 'all'
            ? 'NO PULL REQUEST REVIEWS MATCH YOUR CURRENT FILTER.'
            : 'NO REVIEWS YET. CLICK "SIMULATE PR REVIEW" ABOVE OR OPEN A PR ON GITHUB.'}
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
                <th className="py-2.5 px-4">Pull Request</th>
                <th className="py-2.5 px-4">Date</th>
                <th className="py-2.5 px-4">Issues</th>
              </tr>
            </thead>
            <tbody>
              {filteredReviews.map((review) => (
                <ReviewRow
                  key={review._id || review.id}
                  review={review}
                  repoName={decodedRepoName}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
