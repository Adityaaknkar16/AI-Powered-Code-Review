import React, { useState } from 'react';
import { AlertCircle, AlertTriangle, Info, Copy, Check } from 'lucide-react';

function FormattedComment({ text }) {
  const parts = (text || '').split(/(```[\s\S]*?```|`[^`]+`|\*\*[^*]+\*\*)/g);

  return (
    <div className="text-sm leading-relaxed" style={{ color: 'var(--text-primary)' }}>
      {parts.map((part, index) => {
        if (part.startsWith('```') && part.endsWith('```')) {
          const codeContent = part.slice(3, -3).replace(/^[a-z]+\n/i, '');
          return (
            <pre
              key={index}
              className="my-2.5 p-3 rounded-[3px] font-mono text-xs overflow-x-auto border"
              style={{
                backgroundColor: 'var(--bg-inset)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            >
              <code>{codeContent}</code>
            </pre>
          );
        }
        if (part.startsWith('`') && part.endsWith('`')) {
          return <code key={index}>{part.slice(1, -1)}</code>;
        }
        if (part.startsWith('**') && part.endsWith('**')) {
          return (
            <strong key={index} className="font-bold">
              {part.slice(2, -2)}
            </strong>
          );
        }
        return <span key={index}>{part}</span>;
      })}
    </div>
  );
}

export default function CommentCard({ comment, isLast }) {
  const [copied, setCopied] = useState(false);

  const getSeverityConfig = (severity = 'low') => {
    switch (severity.toLowerCase()) {
      case 'high':
        return {
          icon: <AlertCircle size={13} />,
          label: 'HIGH SEVERITY',
          color: 'var(--danger-fg)',
          bg: 'var(--danger-bg)',
          border: 'var(--danger-border)',
        };
      case 'medium':
        return {
          icon: <AlertTriangle size={13} />,
          label: 'MEDIUM WARNING',
          color: 'var(--warning-fg)',
          bg: 'var(--warning-bg)',
          border: 'var(--warning-border)',
        };
      default:
        return {
          icon: <Info size={13} />,
          label: 'LOW / NOTE',
          color: 'var(--text-secondary)',
          bg: 'var(--bg-elevated)',
          border: 'var(--border-strong)',
        };
    }
  };

  const config = getSeverityConfig(comment.severity);

  const handleCopy = () => {
    navigator.clipboard.writeText(
      `Line ${comment.line} [${comment.severity.toUpperCase()}]: ${comment.comment}`
    );
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      className={`px-4 py-4 border-x ${
        isLast ? 'border-b rounded-b-[4px]' : 'border-b'
      } transition-colors`}
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-default)',
      }}
    >
      <div className="flex items-center justify-between gap-2 mb-2.5 flex-wrap">
        <div className="flex items-center gap-2">
          <span
            className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-[2px] border"
            style={{
              backgroundColor: 'var(--bg-inset)',
              borderColor: 'var(--border-strong)',
              color: 'var(--accent-gold)',
            }}
          >
            LINE {comment.line}
          </span>
          <span
            className="flex items-center gap-1 px-2 py-0.5 rounded-[2px] font-mono text-[10px] font-bold border uppercase tracking-wider"
            style={{
              backgroundColor: config.bg,
              borderColor: config.border,
              color: config.color,
            }}
          >
            {config.icon}
            {config.label}
          </span>
        </div>

        <button
          type="button"
          onClick={handleCopy}
          className="px-2 py-1 rounded-[2px] border font-mono text-[11px] flex items-center gap-1 cursor-pointer transition-colors"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--border-default)',
            color: 'var(--text-secondary)',
          }}
          title="Copy comment to clipboard"
        >
          {copied ? (
            <Check size={12} style={{ color: 'var(--accent-mint)' }} />
          ) : (
            <Copy size={12} />
          )}
          <span>{copied ? 'COPIED' : 'COPY'}</span>
        </button>
      </div>

      <FormattedComment text={comment.comment} />
    </div>
  );
}
