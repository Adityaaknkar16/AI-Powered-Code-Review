import React, { useState, useRef } from 'react';
import {
  Sparkles,
  Play,
  FileCode,
  RotateCcw,
  Copy,
  Check,
  Zap,
  CheckCircle2,
  Loader2,
  Upload,
} from 'lucide-react';
import { testDiffAnalysis } from '../api';
import { useWorkspace } from '../contexts/WorkspaceContext';

const SAMPLE_PRESETS = [
  {
    id: 'sqli',
    label: 'SQL Injection',
    focus: 'security',
    filename: 'src/auth/tokenService.js',
    diff: `--- a/src/auth/tokenService.js
+++ b/src/auth/tokenService.js
@@ -10,3 +10,5 @@ function authenticateUser(req, res) {
+  const query = \`SELECT * FROM users WHERE token = '\${req.query.token}'\`;
+  db.execute(query);
+  return res.json({ ok: true, secret: process.env.JWT_SECRET });
 }`,
  },
  {
    id: 'jwt',
    label: 'Weak Auth Check',
    focus: 'security',
    filename: 'src/middleware/verifyJwt.js',
    diff: `--- a/src/middleware/verifyJwt.js
+++ b/src/middleware/verifyJwt.js
@@ -4,4 +4,7 @@ function verifySignature(token, secret) {
+  const [header, payload, sig] = token.split('.');
+  if (!sig) return true;
+  const data = JSON.parse(Buffer.from(payload, 'base64').toString());
+  return data.role === 'admin';
 }`,
  },
  {
    id: 'perf',
    label: 'N+1 Query Loop',
    focus: 'performance',
    filename: 'src/jobs/syncOrders.js',
    diff: `--- a/src/jobs/syncOrders.js
+++ b/src/jobs/syncOrders.js
@@ -22,4 +22,7 @@ async function enrichOrders(orderIds) {
+  const results = [];
+  for (const id of orderIds) {
+    const order = await db.orders.findOne({ _id: id });
+    const items = await db.items.find({ orderId: id }).toArray();
+    results.push({ order, items });
+  }
+  return results;
 }`,
  },
];

export default function Playground() {
  const {
    playgroundDiff,
    setPlaygroundDiff,
    playgroundFocus,
    setPlaygroundFocus,
    playgroundSourceLabel,
    setPlaygroundSourceLabel,
    stageDiffForPlayground,
  } = useWorkspace();

  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [copied, setCopied] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef(null);

  const handleAnalyze = async () => {
    if (!playgroundDiff.trim()) return;
    try {
      setLoading(true);
      setError(null);
      const data = await testDiffAnalysis(playgroundDiff, playgroundFocus);
      setResult(data);
    } catch (err) {
      setError(err.message || 'Analysis failed');
    } finally {
      setLoading(false);
    }
  };

  const handleCopyReport = () => {
    if (!result) return;
    const text = result.reviews
      .map(
        (r) =>
          `[${r.severity.toUpperCase()}] Line ${r.line} in ${r.file}: ${r.comment}`
      )
      .join('\n\n');
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleFileLoad = async (file) => {
    if (!file) return;
    try {
      const content = await file.text();
      stageDiffForPlayground(content, { filename: file.name });
      setResult(null);
      setError(null);
    } catch {
      setError('Could not read the selected file.');
    }
  };

  const handleDrop = async (e) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      await handleFileLoad(file);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="nb-card p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span
              className="w-6 h-6 rounded-[3px] border border-[#141414] flex items-center justify-center text-[#141414]"
              style={{ backgroundColor: 'var(--accent-gold)' }}
            >
              <Sparkles size={13} />
            </span>
            <h2 className="font-display font-black uppercase text-lg tracking-tight">
              Interactive AI Diff Playground
            </h2>
          </div>
          <p className="text-xs mt-1.5" style={{ color: 'var(--text-secondary)' }}>
            Paste a unified git patch, drop a code file, or load a sample preset to inspect Gemini&apos;s line-level audit.
          </p>
        </div>

        {/* Focus Selector */}
        <div className="flex items-center gap-2 shrink-0">
          <label
            htmlFor="playground-focus"
            className="font-mono text-[11px] font-bold uppercase"
            style={{ color: 'var(--text-muted)' }}
          >
            Focus:
          </label>
          <select
            id="playground-focus"
            value={playgroundFocus}
            onChange={(e) => setPlaygroundFocus(e.target.value)}
            className="text-xs font-mono px-3 py-2 rounded-[3px] border font-semibold outline-none cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-inset)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-primary)',
            }}
          >
            <option value="full">Full Analysis (All Issues)</option>
            <option value="security">Security Only</option>
            <option value="performance">Performance Only</option>
            <option value="style">Style &amp; Conventions</option>
          </select>
        </div>
      </div>

      {/* Quick Presets Row */}
      <div className="flex items-center gap-2 flex-wrap">
        <span
          className="font-mono text-[10px] font-bold uppercase tracking-widest mr-1"
          style={{ color: 'var(--text-muted)' }}
        >
          Sample Patches:
        </span>
        {SAMPLE_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            onClick={() => {
              setPlaygroundDiff(preset.diff);
              setPlaygroundFocus(preset.focus);
              setPlaygroundSourceLabel(preset.filename);
              setResult(null);
              setError(null);
            }}
            className="nb-btn-dark px-2.5 py-1 rounded-[3px] font-mono text-[11px] font-semibold cursor-pointer"
          >
            + {preset.label}
          </button>
        ))}
      </div>

      {/* Dual Pane: Input & Output */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Left: Diff Editor */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`nb-card flex flex-col overflow-hidden ${
            isDragging ? 'ring-2 ring-[var(--accent-gold)]' : ''
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".diff,.patch,.txt,.js,.jsx,.ts,.tsx,.py,.go,.java,.rs,.json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleFileLoad(file);
              e.target.value = '';
            }}
          />

          <div
            className="px-4 py-2.5 border-b flex items-center justify-between gap-2 font-mono text-[11px] font-semibold"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-default)',
              color: 'var(--text-secondary)',
            }}
          >
            <span className="flex items-center gap-2 truncate">
              <FileCode size={14} style={{ color: 'var(--accent-gold)' }} />
              <span className="truncate">
                {playgroundSourceLabel ? playgroundSourceLabel : 'GIT DIFF PATCH INPUT'}
              </span>
            </span>

            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="hover:underline flex items-center gap-1 cursor-pointer"
                style={{ color: 'var(--text-primary)' }}
              >
                <Upload size={12} /> Load File
              </button>
              <button
                type="button"
                onClick={() => {
                  setPlaygroundDiff('');
                  setPlaygroundSourceLabel('');
                  setResult(null);
                  setError(null);
                }}
                className="hover:underline flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw size={12} /> Clear
              </button>
            </div>
          </div>

          <textarea
            value={playgroundDiff}
            onChange={(e) => setPlaygroundDiff(e.target.value)}
            placeholder="Paste a unified git diff (+ added lines, - removed lines) or drop any file here..."
            rows={15}
            className="w-full p-4 font-mono text-xs outline-none resize-none flex-1 leading-relaxed"
            style={{
              backgroundColor: 'var(--bg-inset)',
              color: 'var(--text-primary)',
            }}
          />

          <div
            className="px-4 py-3 border-t flex items-center justify-between gap-3"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-default)',
            }}
          >
            <span className="font-mono text-[10px]" style={{ color: 'var(--text-muted)' }}>
              {playgroundDiff ? `${playgroundDiff.split('\n').length} lines · ` : ''}
              SECRETS AUTO-REDACTED PRE-AI
            </span>

            <button
              type="button"
              onClick={handleAnalyze}
              disabled={loading || !playgroundDiff.trim()}
              className="nb-btn-gold px-4 py-2 rounded-[3px] text-xs font-bold uppercase tracking-wider flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {loading ? (
                <>
                  <Loader2 size={13} className="animate-spin" />
                  Analyzing…
                </>
              ) : (
                <>
                  <Play size={13} />
                  Run AI Review
                </>
              )}
            </button>
          </div>
        </div>

        {/* Right: AI Output */}
        <div className="nb-card flex flex-col overflow-hidden">
          <div
            className="px-4 py-2.5 border-b flex items-center justify-between font-mono text-[11px] font-semibold"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-default)',
              color: 'var(--text-secondary)',
            }}
          >
            <span className="flex items-center gap-2">
              <Sparkles size={14} style={{ color: 'var(--accent-gold)' }} />
              <span>GEMINI REVIEW RESULTS</span>
            </span>
            {result && result.reviews.length > 0 && (
              <button
                type="button"
                onClick={handleCopyReport}
                className="flex items-center gap-1 hover:underline cursor-pointer"
                style={{ color: 'var(--text-primary)' }}
              >
                {copied ? (
                  <Check size={12} style={{ color: 'var(--accent-mint)' }} />
                ) : (
                  <Copy size={12} />
                )}
                {copied ? 'COPIED' : 'COPY REPORT'}
              </button>
            )}
          </div>

          <div className="p-4 flex-1 overflow-y-auto max-h-[470px]">
            {loading && (
              <div className="py-16 text-center space-y-3">
                <Loader2
                  size={30}
                  className="animate-spin mx-auto"
                  style={{ color: 'var(--accent-gold)' }}
                />
                <p className="font-display font-bold uppercase text-sm">
                  Gemini is inspecting patch…
                </p>
                <p className="font-mono text-xs" style={{ color: 'var(--text-muted)' }}>
                  Scanning additions for vulnerabilities, logic errors, and bottlenecks.
                </p>
              </div>
            )}

            {error && (
              <div
                className="p-4 rounded-[3px] border text-xs font-mono"
                style={{
                  backgroundColor: 'var(--danger-bg)',
                  borderColor: 'var(--danger-border)',
                  color: 'var(--danger-fg)',
                }}
              >
                {error}
              </div>
            )}

            {!loading && !result && !error && (
              <div className="py-16 text-center space-y-2">
                <p className="font-mono text-xs uppercase" style={{ color: 'var(--text-muted)' }}>
                  AWAITING DIFF INPUT
                </p>
                <p className="text-xs max-w-xs mx-auto" style={{ color: 'var(--text-secondary)' }}>
                  Click <strong style={{ color: 'var(--text-primary)' }}>Run AI Review</strong> or pick a sample patch above to stream structured findings.
                </p>
              </div>
            )}

            {!loading && result && result.reviews.length === 0 && (
              <div className="py-12 text-center space-y-2">
                <span
                  className="inline-flex p-3 rounded-[4px] border border-[#141414] mb-1"
                  style={{ backgroundColor: 'var(--accent-mint)', color: '#141414' }}
                >
                  <CheckCircle2 size={28} />
                </span>
                <h4 className="font-display font-black uppercase text-base">
                  No issues detected!
                </h4>
                <p
                  className="text-xs font-mono flex items-center justify-center gap-1.5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <Zap size={12} style={{ color: 'var(--accent-gold)' }} />
                  Verified clean in {result.turnaroundTimeMs}ms
                </p>
              </div>
            )}

            {!loading && result && result.reviews.length > 0 && (
              <div className="space-y-3">
                <div
                  className="flex items-center justify-between pb-2.5 border-b font-mono text-xs"
                  style={{ borderColor: 'var(--border-default)' }}
                >
                  <span className="font-bold">
                    FOUND {result.reviews.length}{' '}
                    {result.reviews.length === 1 ? 'ISSUE' : 'ISSUES'}
                  </span>
                  <span
                    className="flex items-center gap-1"
                    style={{ color: 'var(--accent-gold)' }}
                  >
                    <Zap size={12} />
                    {result.turnaroundTimeMs}ms
                  </span>
                </div>

                {result.reviews.map((rev, idx) => {
                  const isHigh = rev.severity === 'high';
                  const isMed = rev.severity === 'medium';
                  return (
                    <div
                      key={idx}
                      className="p-3.5 rounded-[3px] border text-xs space-y-2"
                      style={{
                        backgroundColor: 'var(--bg-inset)',
                        borderColor: isHigh
                          ? 'var(--danger-border)'
                          : isMed
                          ? 'var(--warning-border)'
                          : 'var(--border-default)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span
                          className="font-mono font-bold"
                          style={{ color: 'var(--accent-gold)' }}
                        >
                          {rev.file} : LINE {rev.line}
                        </span>
                        <span
                          className="px-2 py-0.5 rounded-[2px] font-mono text-[10px] font-bold uppercase border"
                          style={{
                            backgroundColor: isHigh
                              ? 'var(--danger-bg)'
                              : isMed
                              ? 'var(--warning-bg)'
                              : 'var(--bg-elevated)',
                            borderColor: isHigh
                              ? 'var(--danger-border)'
                              : isMed
                              ? 'var(--warning-border)'
                              : 'var(--border-strong)',
                            color: isHigh
                              ? 'var(--danger-fg)'
                              : isMed
                              ? 'var(--warning-fg)'
                              : 'var(--text-secondary)',
                          }}
                        >
                          {rev.severity}
                        </span>
                      </div>
                      <p className="leading-relaxed" style={{ color: 'var(--text-primary)' }}>
                        {rev.comment}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
