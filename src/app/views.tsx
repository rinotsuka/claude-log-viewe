/**
 * The renderer's main controller (T031): wires project/session selection → `session:open`
 * → stores → the Summary-above-Timeline view, plus the empty/error state (FR-031). Owns the
 * left-menu + main-pane shell and the imperative timeline ref that Summary chips jump
 * through (FR-009, SC-002).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { LogRootError, Project, SessionMeta, TimelineItem } from '@shared/types';
import {
  listProjects,
  listSessions,
  openSession,
  onActiveChanged,
  onLogRootError,
  onSessionDelta,
  onSessionNewFile,
  setFollow,
} from '../ipc/client';
import { useSelectionStore } from '../state/selectionStore';
import { useSessionStore } from '../state/sessionStore';
import { LeftMenu } from '../components/LeftMenu';
import { SessionSummary } from '../components/SessionSummary';
import { FiringTimeline, type TimelineHandle } from '../components/FiringTimeline';
import { FilterBar } from '../components/FilterBar';
import { LazyProvider } from '../components/rows';
import { Settings } from '../components/Settings';

export function MainView(): JSX.Element {
  const [projects, setProjects] = useState<Project[]>([]);
  const [sessions, setSessions] = useState<SessionMeta[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [logRootError, setLogRootError] = useState<LogRootError | null>(null);
  const [showSettings, setShowSettings] = useState(false);

  const selectedProjectId = useSelectionStore((s) => s.selectedProjectId);
  const selectedSessionId = useSelectionStore((s) => s.selectedSessionId);
  const selectedPromptUuid = useSelectionStore((s) => s.selectedPromptUuid);
  const selectionMode = useSelectionStore((s) => s.selectionMode);
  const liveFollowEnabled = useSelectionStore((s) => s.liveFollowEnabled);
  const selectProject = useSelectionStore((s) => s.selectProject);
  const selectSession = useSelectionStore((s) => s.selectSession);
  const selectPrompt = useSelectionStore((s) => s.selectPrompt);
  const followActive = useSelectionStore((s) => s.followActive);
  const setLiveFollowEnabled = useSelectionStore((s) => s.setLiveFollowEnabled);

  const setSnapshot = useSessionStore((s) => s.setSnapshot);
  const setLoading = useSessionStore((s) => s.setLoading);
  const resetSession = useSessionStore((s) => s.reset);
  const promptsBySession = useSessionStore((s) => s.promptsBySession);
  const expandedSessions = useSessionStore((s) => s.expandedSessions);
  const toggleSessionExpanded = useSessionStore((s) => s.toggleSessionExpanded);
  const expandAllSessions = useSessionStore((s) => s.expandAllSessions);
  const collapseAllSessions = useSessionStore((s) => s.collapseAllSessions);

  const refreshProjects = (): void => {
    setLogRootError(null); // clear stale error; an invalid root re-emits logRoot:error
    void listProjects().then((r) => setProjects(r.projects));
  };

  // Initial project list + log-root error subscription (FR-031, SC-008).
  useEffect(() => {
    refreshProjects();
    const off = onLogRootError(({ error }) => setLogRootError(error));
    return off;
  }, []);

  // Live-follow event subscriptions (FR-018, FR-020, FR-021). Subscribed once; callbacks
  // read the latest selection from the store so they never go stale.
  useEffect(() => {
    const offDelta = onSessionDelta((d) => {
      if (d.sessionId === useSelectionStore.getState().selectedSessionId) {
        useSessionStore.getState().applyDelta(d);
      }
    });
    const offNew = onSessionNewFile(({ projectId, session }) => {
      if (projectId !== useSelectionStore.getState().selectedProjectId) return;
      setSessions((prev) => (prev.some((s) => s.id === session.id) ? prev : [session, ...prev]));
    });
    const offActive = onActiveChanged(({ projectId, activeSessionId }) => {
      if (projectId !== useSelectionStore.getState().selectedProjectId) return;
      setActiveSessionId(activeSessionId);
      const sel = useSelectionStore.getState();
      // Re-point only in auto-follow; a manual selection is never overridden (FR-021).
      if (sel.selectionMode === 'auto-follow') sel.selectSession(activeSessionId, 'auto-follow');
    });
    return () => {
      offDelta();
      offNew();
      offActive();
    };
  }, []);

  const handleToggleFollow = (enabled: boolean): void => {
    setLiveFollowEnabled(enabled);
    const sid = useSelectionStore.getState().selectedSessionId;
    if (sid) void setFollow(sid, enabled);
  };

  // Project change → list sessions, mark active, auto-open the Active Session.
  useEffect(() => {
    if (!selectedProjectId) {
      setSessions([]);
      setActiveSessionId(null);
      return;
    }
    let cancelled = false;
    void listSessions(selectedProjectId).then((res) => {
      if (cancelled) return;
      setSessions(res.sessions);
      setActiveSessionId(res.activeSessionId);
      if (selectionMode === 'auto-follow' && res.activeSessionId) {
        selectSession(res.activeSessionId, 'auto-follow');
      }
    });
    return () => {
      cancelled = true;
    };
    // selectionMode intentionally excluded: re-listing on mode flips is undesirable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedProjectId]);

  // Selected session change → open it (snapshot into the session store).
  useEffect(() => {
    if (!selectedProjectId || !selectedSessionId) {
      resetSession();
      return;
    }
    let cancelled = false;
    setLoading(true);
    void openSession(selectedProjectId, selectedSessionId, liveFollowEnabled).then((res) => {
      if (!cancelled) setSnapshot(res);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedProjectId, selectedSessionId]);

  return (
    <div className="app-shell">
      <aside className="left-menu" aria-label="Projects and sessions">
        <LeftMenu
          projects={projects}
          sessions={sessions}
          selectedProjectId={selectedProjectId}
          selectedSessionId={selectedSessionId}
          selectedPromptUuid={selectedPromptUuid}
          activeSessionId={activeSessionId}
          liveFollowEnabled={liveFollowEnabled}
          promptsBySession={promptsBySession}
          expandedSessions={expandedSessions}
          onSelectProject={selectProject}
          onSelectSession={(id) => selectSession(id)}
          onToggleSession={(id) => {
            if (selectedProjectId) void toggleSessionExpanded(selectedProjectId, id);
          }}
          onSelectPrompt={(sessionId, promptUuid) => selectPrompt(sessionId, promptUuid)}
          onExpandAll={() => {
            if (selectedProjectId)
              void expandAllSessions(
                selectedProjectId,
                sessions.map((s) => s.id),
              );
          }}
          onCollapseAll={collapseAllSessions}
          onToggleFollow={handleToggleFollow}
          onFollowActive={() => followActive(activeSessionId)}
          onOpenSettings={() => setShowSettings(true)}
        />
      </aside>
      <main className="main-pane">
        {showSettings ? (
          <Settings onClose={() => setShowSettings(false)} onLogRootChanged={refreshProjects} />
        ) : logRootError || projects.length === 0 ? (
          <EmptyState error={logRootError} />
        ) : !selectedSessionId ? (
          <div className="placeholder">Select a session to view its firings.</div>
        ) : (
          <SessionView />
        )}
      </main>
    </div>
  );
}

function SessionView(): JSX.Element {
  const items = useSessionStore((s) => s.items);
  const summary = useSessionStore((s) => s.summary);
  const selectedPromptUuid = useSelectionStore((s) => s.selectedPromptUuid);
  const skippedLines = useSessionStore((s) => s.skippedLines);
  const expanded = useSessionStore((s) => s.expanded);
  const loading = useSessionStore((s) => s.loading);
  const lazy = useSessionStore((s) => s.lazy);
  const toggleExpand = useSessionStore((s) => s.toggleExpand);
  const setExpanded = useSessionStore((s) => s.setExpanded);
  const setAllExpanded = useSessionStore((s) => s.setAllExpanded);
  const loadLazy = useSessionStore((s) => s.loadLazy);

  const categoryFilters = useSessionStore((s) => s.categoryFilters);
  const hideSuccessfulHooks = useSessionStore((s) => s.hideSuccessfulHooks);
  const searchQuery = useSessionStore((s) => s.searchQuery);
  const matches = useSessionStore((s) => s.matches);
  const matchIndex = useSessionStore((s) => s.matchIndex);
  const toggleCategory = useSessionStore((s) => s.toggleCategory);
  const setHideSuccessfulHooks = useSessionStore((s) => s.setHideSuccessfulHooks);
  const setSearchQuery = useSessionStore((s) => s.setSearchQuery);
  const nextMatch = useSessionStore((s) => s.nextMatch);
  const prevMatch = useSessionStore((s) => s.prevMatch);

  const timelineRef = useRef<TimelineHandle>(null);

  const lazyApi = useMemo(
    () => ({
      stateFor: (id: string) => lazy[id] ?? { status: 'idle' as const },
      load: (item: TimelineItem) => void loadLazy(item),
    }),
    [lazy, loadLazy],
  );

  const filter = useMemo(
    () => ({ categories: categoryFilters, hideSuccessfulHooks }),
    [categoryFilters, hideSuccessfulHooks],
  );
  const currentMatch = matches[matchIndex];

  // Jump to the current search match whenever it changes (FR-024, SC-006).
  useEffect(() => {
    if (currentMatch) timelineRef.current?.scrollToItem(currentMatch.itemId);
  }, [currentMatch]);

  if (loading && !summary) return <div className="placeholder">Loading session…</div>;
  if (!summary) return <div className="placeholder">No session loaded.</div>;

  return (
    <div className="session-view">
      <SessionSummary
        summary={summary}
        skippedLines={skippedLines}
        onJump={(id) => timelineRef.current?.scrollToItem(id)}
      />
      <FilterBar
        onExpandAll={() => setAllExpanded(true)}
        onCollapseAll={() => setAllExpanded(false)}
        categoryFilters={categoryFilters}
        onToggleCategory={toggleCategory}
        hideSuccessfulHooks={hideSuccessfulHooks}
        onToggleHideHooks={setHideSuccessfulHooks}
        searchQuery={searchQuery}
        onSearch={setSearchQuery}
        matchCount={matches.length}
        matchIndex={matchIndex}
        onNextMatch={nextMatch}
        onPrevMatch={prevMatch}
      />
      <LazyProvider value={lazyApi}>
        <FiringTimeline
          ref={timelineRef}
          items={items}
          expanded={expanded}
          filter={filter}
          scopePromptUuid={selectedPromptUuid}
          highlightItemId={currentMatch?.itemId}
          onToggle={toggleExpand}
          onExpand={(id) => setExpanded(id, true)}
        />
      </LazyProvider>
    </div>
  );
}

function EmptyState({ error }: { error: LogRootError | null }): JSX.Element {
  return (
    <div className="empty-state placeholder">
      <h2>No projects to show</h2>
      {error ? (
        <p className="is-error">{error.message}</p>
      ) : (
        <p>The log root has no projects yet. Open Settings to point at a different location.</p>
      )}
    </div>
  );
}
