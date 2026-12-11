import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  GitBranch,
  GitPullRequest,
  Sparkles,
  Plus,
  History,
  FolderGit2,
  Sun,
  Moon,
  ArrowRight,
  X,
  Home,
} from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';
import { useWorkspace } from '../contexts/WorkspaceContext';

export default function CommandPaletteModal({ isOpen, onClose, repos = [], reviews = [] }) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef(null);
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();
  const { triggerConnectRepo } = useWorkspace();

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      const timer = setTimeout(() => inputRef.current?.focus(), 20);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();

    const quickActions = [
      {
        id: 'action-home',
        group: 'NAVIGATION',
        label: 'Dashboard Overview',
        hint: 'Home workspace & dropzone',
        icon: <Home size={14} />,
        badgeColor: '#e4c052',
        onSelect: () => navigate('/'),
      },
      {
        id: 'action-playground',
        group: 'NAVIGATION',
        label: 'AI Diff Playground',
        hint: 'Paste or drop a patch for Gemini analysis',
        icon: <Sparkles size={14} />,
        badgeColor: '#a78bfa',
        onSelect: () => navigate('/?tab=playground'),
      },
      {
        id: 'action-activity',
        group: 'NAVIGATION',
        label: 'Review Activity Feed',
        hint: 'Inspect all automated PR audits',
        icon: <History size={14} />,
        badgeColor: '#7de395',
        onSelect: () => navigate('/?tab=activity'),
      },
      {
        id: 'action-connect',
        group: 'ACTIONS',
        label: 'Connect New Repository',
        hint: 'Register owner/repo for PR webhooks',
        icon: <Plus size={14} />,
        badgeColor: '#6eb4ff',
        onSelect: () => {
          navigate('/?tab=repos');
          triggerConnectRepo();
        },
      },
      {
        id: 'action-theme',
        group: 'ACTIONS',
        label: theme === 'dark' ? 'Switch to Paper Light Mode' : 'Switch to Studio Dark Mode',
        hint: 'Toggle color theme',
        icon: theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />,
        badgeColor: '#f59e0b',
        onSelect: () => toggleTheme(),
      },
    ];

    const repoItems = repos.map((r) => ({
      id: `repo-${r._id || r.id}`,
      group: 'REPOSITORIES',
      label: r.name,
      hint: `${r.prsReviewed ?? 0} reviews · ${r.settings?.reviewFocus || 'full'} focus`,
      icon: <GitBranch size={14} />,
      badgeColor: r.isActive !== false ? '#7de395' : '#706e67',
      onSelect: () => navigate(`/repo/${encodeURIComponent(r.name)}`),
    }));

    const reviewItems = reviews.slice(0, 12).map((rev) => {
      const rName = rev.repoName || rev.repoId?.name || 'repo';
      const id = rev._id || rev.id;
      return {
        id: `review-${id}`,
        group: 'RECENT REVIEWS',
        label: `#${rev.pullNumber} ${rev.title || rev.prTitle || 'Pull Request'}`,
        hint: `${rName} · ${rev.issueSummary || '0 issues'}`,
        icon: <GitPullRequest size={14} />,
        badgeColor: '#6eb4ff',
        onSelect: () => navigate(`/repo/${encodeURIComponent(rName)}/review/${id}`),
      };
    });

    const combined = [...quickActions, ...repoItems, ...reviewItems];
    if (!q) return combined.slice(0, 10);

    return combined
      .filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          item.hint.toLowerCase().includes(q) ||
          item.group.toLowerCase().includes(q)
      )
      .slice(0, 12);
  }, [query, repos, reviews, theme, navigate, toggleTheme, triggerConnectRepo]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  const handleKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (items.length ? (prev + 1) % items.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (items.length ? (prev - 1 + items.length) % items.length : 0));
    } else if (e.key === 'Enter' && items[selectedIndex]) {
      e.preventDefault();
      items[selectedIndex].onSelect();
      onClose();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4"
      style={{ backgroundColor: 'rgba(10, 10, 10, 0.72)' }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-[4px] border overflow-hidden nb-shadow-gold"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-strong)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input Bar */}
        <div
          className="flex items-center gap-3 px-4 py-3 border-b"
          style={{
            backgroundColor: 'var(--bg-inset)',
            borderColor: 'var(--border-default)',
          }}
        >
          <Search size={16} style={{ color: 'var(--accent-gold)' }} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Search repos, pull request reviews, or commands..."
            className="flex-1 bg-transparent outline-none text-sm font-medium"
            style={{ color: 'var(--text-primary)' }}
          />
          <button
            type="button"
            onClick={onClose}
            className="nb-kbd cursor-pointer flex items-center gap-1"
            title="Close (Esc)"
          >
            <span>ESC</span>
            <X size={10} />
          </button>
        </div>

        {/* Results */}
        <div className="max-h-[380px] overflow-y-auto p-2 space-y-1">
          {items.length === 0 ? (
            <div className="py-10 text-center text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
              NO MATCHES FOUND FOR &ldquo;{query}&rdquo;
            </div>
          ) : (
            items.map((item, idx) => {
              const isSelected = idx === selectedIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => {
                    item.onSelect();
                    onClose();
                  }}
                  className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-[3px] text-left transition-colors cursor-pointer border"
                  style={{
                    backgroundColor: isSelected ? 'var(--bg-elevated)' : 'transparent',
                    borderColor: isSelected ? 'var(--border-strong)' : 'transparent',
                  }}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="w-6 h-6 rounded-[3px] flex items-center justify-center shrink-0 border border-[#141414] text-[#141414]"
                      style={{ backgroundColor: item.badgeColor }}
                    >
                      {item.icon}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                        {item.label}
                      </div>
                      <div className="text-[11px] font-mono truncate" style={{ color: 'var(--text-muted)' }}>
                        {item.group} · {item.hint}
                      </div>
                    </div>
                  </div>
                  <ArrowRight
                    size={14}
                    className="shrink-0 transition-transform"
                    style={{
                      color: isSelected ? 'var(--accent-gold)' : 'var(--text-muted)',
                      transform: isSelected ? 'translateX(2px)' : 'none',
                    }}
                  />
                </button>
              );
            })
          )}
        </div>

        {/* Footer Hints */}
        <div
          className="px-4 py-2 border-t flex items-center justify-between text-[10px] font-mono"
          style={{
            backgroundColor: 'var(--bg-canvas)',
            borderColor: 'var(--border-default)',
            color: 'var(--text-muted)',
          }}
        >
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1">
              <span className="nb-kbd">↑</span>
              <span className="nb-kbd">↓</span>
              navigate
            </span>
            <span className="flex items-center gap-1">
              <span className="nb-kbd">↵</span>
              open
            </span>
          </div>
          <span className="flex items-center gap-1">
            <FolderGit2 size={11} />
            {repos.length} repos · {reviews.length} reviews
          </span>
        </div>
      </div>
    </div>
  );
}
