import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { getReviewDetail } from '../api';
import CommentCard from '../components/CommentCard';
import {
  ChevronLeft,
  FileCode,
  CheckCircle,
  ExternalLink,
  Copy,
  Check,
  ShieldAlert,
  AlertTriangle,
  Info,
  Search,
  Zap,
  GitCommit,
  User,
} from 'lucide-react';

function isSafeHttpUrl(url) {
  return typeof url === 'string' && /^https?:\/\//i.test(url.trim());
}

export default function ReviewDetail() {
  const { repoName, reviewId } = useParams();
  const decodedRepoName = decodeURIComponent(repoName);

  const [review, setReview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedFile, setSelectedFile] = useState('ALL');
  const [severityFilter, setSeverityFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedReport, setCopiedReport] = useState(false);

  useEffect(() => {
    async function loadDetail() {
      try {
        setLoading(true);
        const data = await getReviewDetail(reviewId);
        setReview(data);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }
    loadDetail();
  }, [reviewId]);

  if (loading) {
    return (
      <div className="space-y-4">
        <div
          className="h-12 rounded-[4px] w-1/2 border animate-pulse"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}
        />
        <div
          className="h-52 rounded-[4px] border animate-pulse"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}
        />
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
        Failed to load review: {error}
      </div>
    );
  }

  if (!review) return null;

  const pullNumber = review.pullNumber;
  const title = review.title || review.prTitle;
  const date = review.date;
  const comments = review.comments || [];
  const highCount =
    review.summaryStats?.highCount ||
    comments.filter((c) => c.severity === 'high').length;
  const mediumCount =
    review.summaryStats?.mediumCount ||
    comments.filter((c) => c.severity === 'medium').length;
  const lowCount =
    review.summaryStats?.lowCount ||
    comments.filter((c) => c.severity === 'low').length;
  const totalIssues = highCount + mediumCount + lowCount;

  const allCommentsByFile = comments.reduce((acc, comment) => {
    if (!acc[comment.file]) acc[comment.file] = [];
    acc[comment.file].push(comment);
    return acc;
  }, {});

  const allFiles = Object.keys(allCommentsByFile);

  const filteredComments = comments.filter((c) => {
    if (selectedFile !== 'ALL' && c.file !== selectedFile) return false;
    if (severityFilter !== 'all' && c.severity.toLowerCase() !== severityFilter)
      return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const matchComment = (c.comment || '').toLowerCase().includes(q);
      const matchFile = (c.file || '').toLowerCase().includes(q);
      if (!matchComment && !matchFile) return false;
    }
    return true;
  });

  const displayCommentsByFile = filteredComments.reduce((acc, comment) => {
    if (!acc[comment.file]) acc[comment.file] = [];
    acc[comment.file].push(comment);
    return acc;
  }, {});

  const displayFiles = Object.keys(displayCommentsByFile);

  const handleCopyFullReport = () => {
    let report = `# AI Code Review Summary: ${decodedRepoName} #${pullNumber}\n\n`;
    report += `**PR Title:** ${title}\n`;
    report += `**Author:** @${review.sender || 'developer'} | **Commit:** \`${
      review.commitSha || 'latest'
    }\` | **Date:** ${date}\n`;
    report += `**Issues Summary:** ${highCount} High, ${mediumCount} Medium, ${lowCount} Low\n\n`;
    report += `## Detailed Findings\n\n`;

    if (comments.length === 0) {
      report += `[PASSED] No issues detected. Code is clean and approved.\n`;
    } else {
      comments.forEach((c) => {
        report += `### File: \`${c.file}\` (Line ${
          c.line
        }) - **[${c.severity.toUpperCase()}]**\n`;
        report += `${c.comment}\n\n`;
      });
    }

    navigator.clipboard.writeText(report);
    setCopiedReport(true);
    setTimeout(() => setCopiedReport(false), 2000);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <Link
          to={`/repo/${encodeURIComponent(repoName)}`}
          className="inline-flex items-center gap-1 font-mono text-[11px] font-bold uppercase tracking-wider mb-3 hover:underline"
          style={{ color: 'var(--accent-gold)' }}
        >
          <ChevronLeft size={14} />
          Back to {decodedRepoName}
        </Link>

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <span
                className="font-mono text-sm font-bold px-2 py-0.5 rounded-[3px] border border-[#141414]"
                style={{ backgroundColor: 'var(--accent-gold)', color: '#141414' }}
              >
                #{pullNumber}
              </span>
              <h1 className="font-display font-black text-2xl tracking-tight">
                {title}
              </h1>
            </div>

            <div
              className="flex items-center gap-3 mt-2.5 flex-wrap font-mono text-xs"
              style={{ color: 'var(--text-secondary)' }}
            >
              {review.sender && (
                <span className="flex items-center gap-1">
                  <User size={13} />@{review.sender}
                </span>
              )}
              {review.commitSha && (
                <span className="flex items-center gap-1">
                  <GitCommit size={13} />
                  {review.commitSha.slice(0, 7)}
                </span>
              )}
              <span>·</span>
              <span>{date}</span>
              {review.turnaroundTimeMs && (
                <>
                  <span>·</span>
                  <span
                    className="flex items-center gap-1 font-bold"
                    style={{ color: 'var(--accent-mint)' }}
                  >
                    <Zap size={13} />
                    {Math.round(review.turnaroundTimeMs / 100) / 10}s speed
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2.5 self-start md:self-center">
            {isSafeHttpUrl(review.prUrl) && (
              <a
                href={review.prUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="nb-btn-dark px-3.5 py-2 rounded-[3px] text-xs font-semibold flex items-center gap-1.5 hover:no-underline"
              >
                <ExternalLink size={13} />
                View on GitHub
              </a>
            )}

            <button
              type="button"
              onClick={handleCopyFullReport}
              className="nb-btn-gold px-4 py-2 rounded-[3px] text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
            >
              {copiedReport ? <Check size={13} /> : <Copy size={13} />}
              {copiedReport ? 'Copied Report' : 'Copy Report'}
            </button>
          </div>
        </div>
      </div>

      {/* Summary Scorecard */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="nb-card p-3.5">
          <span
            className="font-mono text-[10px] font-bold uppercase tracking-wider"
            style={{ color: 'var(--text-muted)' }}
          >
            Total Issues
          </span>
          <p className="font-display font-black text-2xl mt-1.5">{totalIssues}</p>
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
            {highCount}
          </p>
        </div>

        <div className="nb-card p-3.5">
          <span
            className="font-mono text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5"
            style={{ color: 'var(--warning-fg)' }}
          >
            <AlertTriangle size={12} /> Medium
          </span>
          <p
            className="font-display font-black text-2xl mt-1.5"
            style={{ color: 'var(--warning-fg)' }}
          >
            {mediumCount}
          </p>
        </div>

        <div className="nb-card p-3.5">
          <span
            className="font-mono text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5"
            style={{ color: 'var(--text-secondary)' }}
          >
            <Info size={12} /> Low / Style
          </span>
          <p className="font-display font-black text-2xl mt-1.5">{lowCount}</p>
        </div>
      </div>

      {/* Filters */}
      {comments.length > 0 && (
        <div className="space-y-3">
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
                placeholder="Search comments or file paths..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-transparent outline-none font-mono text-xs"
              />
            </div>

            <div className="flex items-center gap-1.5 flex-wrap font-mono text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setSeverityFilter('all')}
                className="px-2.5 py-1.5 rounded-[3px] border cursor-pointer"
                style={
                  severityFilter === 'all'
                    ? {
                        backgroundColor: 'var(--accent-gold)',
                        borderColor: '#141414',
                        color: '#141414',
                      }
                    : {
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-default)',
                        color: 'var(--text-secondary)',
                      }
                }
              >
                ALL ({comments.length})
              </button>

              <button
                type="button"
                onClick={() => setSeverityFilter('high')}
                className="px-2.5 py-1.5 rounded-[3px] border cursor-pointer"
                style={{
                  backgroundColor:
                    severityFilter === 'high' ? 'var(--danger-bg)' : 'var(--bg-surface)',
                  borderColor:
                    severityFilter === 'high'
                      ? 'var(--danger-border)'
                      : 'var(--border-default)',
                  color:
                    severityFilter === 'high'
                      ? 'var(--danger-fg)'
                      : 'var(--text-secondary)',
                }}
              >
                HIGH ({highCount})
              </button>

              <button
                type="button"
                onClick={() => setSeverityFilter('medium')}
                className="px-2.5 py-1.5 rounded-[3px] border cursor-pointer"
                style={{
                  backgroundColor:
                    severityFilter === 'medium' ? 'var(--warning-bg)' : 'var(--bg-surface)',
                  borderColor:
                    severityFilter === 'medium'
                      ? 'var(--warning-border)'
                      : 'var(--border-default)',
                  color:
                    severityFilter === 'medium'
                      ? 'var(--warning-fg)'
                      : 'var(--text-secondary)',
                }}
              >
                MEDIUM ({mediumCount})
              </button>

              <button
                type="button"
                onClick={() => setSeverityFilter('low')}
                className="px-2.5 py-1.5 rounded-[3px] border cursor-pointer"
                style={{
                  backgroundColor:
                    severityFilter === 'low' ? 'var(--bg-elevated)' : 'var(--bg-surface)',
                  borderColor:
                    severityFilter === 'low'
                      ? 'var(--border-strong)'
                      : 'var(--border-default)',
                  color: 'var(--text-secondary)',
                }}
              >
                LOW ({lowCount})
              </button>
            </div>
          </div>

          {allFiles.length > 1 && (
            <div className="flex items-center gap-1.5 flex-wrap pt-1">
              <span
                className="font-mono text-[10px] font-bold uppercase mr-1"
                style={{ color: 'var(--text-muted)' }}
              >
                Files:
              </span>
              <button
                type="button"
                onClick={() => setSelectedFile('ALL')}
                className="px-2.5 py-1 rounded-[2px] text-[11px] font-mono font-semibold border cursor-pointer"
                style={
                  selectedFile === 'ALL'
                    ? {
                        backgroundColor: 'var(--accent-cream)',
                        borderColor: '#141414',
                        color: 'var(--accent-cream-ink)',
                      }
                    : {
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-default)',
                        color: 'var(--text-secondary)',
                      }
                }
              >
                ALL FILES ({allFiles.length})
              </button>
              {allFiles.map((file) => (
                <button
                  key={file}
                  type="button"
                  onClick={() => setSelectedFile(file)}
                  className="px-2.5 py-1 rounded-[2px] text-[11px] font-mono border truncate max-w-xs cursor-pointer"
                  style={
                    selectedFile === file
                      ? {
                          backgroundColor: 'var(--accent-cream)',
                          borderColor: '#141414',
                          color: 'var(--accent-cream-ink)',
                        }
                      : {
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-default)',
                          color: 'var(--text-secondary)',
                        }
                  }
                  title={file}
                >
                  {file.split('/').pop()} ({allCommentsByFile[file].length})
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Main Findings */}
      {comments.length === 0 ? (
        <div className="nb-card p-10 text-center space-y-2">
          <span
            className="inline-flex p-3 rounded-[4px] border border-[#141414] mb-1"
            style={{ backgroundColor: 'var(--accent-mint)', color: '#141414' }}
          >
            <CheckCircle size={28} />
          </span>
          <h3 className="font-display font-black uppercase text-base">
            No issues found
          </h3>
          <p className="text-xs max-w-md mx-auto" style={{ color: 'var(--text-secondary)' }}>
            Gemini AI reviewed all additions in this pull request and found 0 security or correctness issues.
          </p>
        </div>
      ) : displayFiles.length === 0 ? (
        <div
          className="p-8 rounded-[4px] border border-dashed text-center font-mono text-xs"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-strong)',
            color: 'var(--text-secondary)',
          }}
        >
          NO REVIEW COMMENTS MATCH THE SELECTED FILTERS.
        </div>
      ) : (
        <div className="space-y-5">
          {displayFiles.map((filename) => (
            <div key={filename}>
              <div
                className="flex items-center gap-2 px-4 py-2.5 rounded-t-[4px] border font-mono text-xs font-bold"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-default)',
                  color: 'var(--text-primary)',
                }}
              >
                <FileCode size={14} style={{ color: 'var(--accent-gold)' }} />
                <span className="truncate">{filename}</span>
                <span
                  className="ml-auto px-2 py-0.5 rounded-[2px] font-mono text-[10px] border"
                  style={{
                    backgroundColor: 'var(--bg-inset)',
                    color: 'var(--text-secondary)',
                    borderColor: 'var(--border-strong)',
                  }}
                >
                  {displayCommentsByFile[filename].length}{' '}
                  {displayCommentsByFile[filename].length === 1 ? 'ISSUE' : 'ISSUES'}
                </span>
              </div>

              <div className="space-y-0">
                {displayCommentsByFile[filename].map((comment, index) => (
                  <CommentCard
                    key={index}
                    comment={comment}
                    isLast={index === displayCommentsByFile[filename].length - 1}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
