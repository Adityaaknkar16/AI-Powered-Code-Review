import React, { createContext, useContext, useState, useCallback } from 'react';

const WorkspaceContext = createContext();

export function useWorkspace() {
  const context = useContext(WorkspaceContext);
  if (!context) {
    throw new Error('useWorkspace must be used within WorkspaceProvider');
  }
  return context;
}

/**
 * Ensures dropped or pasted text is formatted as a unified git diff
 * so the backend Gemini analyzer processes every added line cleanly.
 */
export function normalizeToUnifiedDiff(rawText, filename = 'snippet.js') {
  const trimmed = (rawText || '').trim();
  if (!trimmed) return '';

  const looksLikeDiff =
    trimmed.startsWith('diff --git') ||
    trimmed.includes('\n--- ') ||
    trimmed.startsWith('--- ') ||
    /^@@\s+-\d+/m.test(trimmed) ||
    trimmed.split('\n').some((line) => line.startsWith('+') && !line.startsWith('+++'));

  if (looksLikeDiff) {
    return trimmed;
  }

  const lines = rawText.replace(/\r\n/g, '\n').split('\n');
  const addedLines = lines.map((line) => `+${line}`).join('\n');
  return `--- a/${filename}\n+++ b/${filename}\n@@ -1,0 +1,${lines.length} @@\n${addedLines}`;
}

export function WorkspaceProvider({ children }) {
  const [playgroundDiff, setPlaygroundDiff] = useState('');
  const [playgroundFocus, setPlaygroundFocus] = useState('full');
  const [playgroundSourceLabel, setPlaygroundSourceLabel] = useState('');
  const [isCommandOpen, setIsCommandOpen] = useState(false);
  const [pendingConnect, setPendingConnect] = useState(false);

  const stageDiffForPlayground = useCallback((rawText, { filename = 'pasted_code.js', focus } = {}) => {
    const normalized = normalizeToUnifiedDiff(rawText, filename);
    setPlaygroundDiff(normalized);
    if (focus) {
      setPlaygroundFocus(focus);
    }
    setPlaygroundSourceLabel(filename);
    return normalized;
  }, []);

  const triggerConnectRepo = useCallback(() => {
    setPendingConnect(true);
  }, []);

  const consumePendingConnect = useCallback(() => {
    setPendingConnect(false);
  }, []);

  const resetWorkspace = useCallback(() => {
    setPlaygroundDiff('');
    setPlaygroundFocus('full');
    setPlaygroundSourceLabel('');
    setIsCommandOpen(false);
    setPendingConnect(false);
  }, []);

  return (
    <WorkspaceContext.Provider
      value={{
        playgroundDiff,
        setPlaygroundDiff,
        playgroundFocus,
        setPlaygroundFocus,
        playgroundSourceLabel,
        setPlaygroundSourceLabel,
        stageDiffForPlayground,
        isCommandOpen,
        setIsCommandOpen,
        pendingConnect,
        triggerConnectRepo,
        consumePendingConnect,
        resetWorkspace,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}
