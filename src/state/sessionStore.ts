/**
 * Loaded Session content: Timeline Items, Summary, per-item expansion, and lazily-loaded
 * content (data-model.md §C). US1 sets the snapshot and toggles accordions; US2 adds the
 * lazy load of subagent transcripts + spilled tool results on first expand (FR-025); later
 * phases add incremental tail deltas (US3) and filter/search state (US4).
 */
import { create } from 'zustand';
import type {
  FiringKind,
  OpenSessionResult,
  SessionDelta,
  SessionSummary,
  SummaryPatch,
  TimelineItem,
} from '@shared/types';
import { loadAgentRun, loadToolResult } from '../ipc/client';
import { searchItems, type SearchMatch } from '../search/search';
import { useSelectionStore } from './selectionStore';

/** Default: every category visible; successful hooks are hidden separately (FR-022/023). */
const ALL_VISIBLE: Record<FiringKind, boolean> = {
  skill: true,
  agent: true,
  instruction: true,
  hook: true,
  tool: true,
  conversation: true,
};

/** Merge an incremental SummaryPatch into the current Summary (FR-018, SC-005). */
export function patchSummary(summary: SessionSummary, patch: SummaryPatch): SessionSummary {
  const skills = summary.skills.map((s) => ({ ...s }));
  for (const ps of patch.skills) {
    const existing = skills.find((s) => s.name === ps.name);
    if (existing) existing.turnCount += ps.turnCountDelta;
    else skills.push({ name: ps.name, turnCount: ps.turnCountDelta, firstItemId: ps.firstItemId });
  }

  const byName = { ...summary.toolCalls.byName };
  for (const [name, n] of Object.entries(patch.toolCalls.byNameDelta)) {
    byName[name] = (byName[name] ?? 0) + n;
  }
  const byKind = { ...summary.instructions.byKind };
  for (const [kind, n] of Object.entries(patch.instructions.byKindDelta)) {
    byKind[kind] = (byKind[kind] ?? 0) + n;
  }

  return {
    skills,
    agents: {
      count: summary.agents.count + patch.agentRuns.length,
      runs: [...summary.agents.runs, ...patch.agentRuns],
    },
    toolCalls: {
      total: summary.toolCalls.total + patch.toolCalls.totalDelta,
      byName,
      firstItemId: summary.toolCalls.firstItemId ?? patch.toolCalls.firstItemId,
    },
    instructions: {
      byKind,
      firstItemId: summary.instructions.firstItemId ?? patch.instructions.firstItemId,
    },
    hooks: {
      successCount: summary.hooks.successCount + patch.hooks.successDelta,
      errorCount: summary.hooks.errorCount + patch.hooks.errorDelta,
      firstErrorItemId: summary.hooks.firstErrorItemId ?? patch.hooks.firstErrorItemId,
    },
  };
}

/** Per-lazy-item load state, surfaced to the row renderers via LazyContext. */
export type LazyState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'loaded-items'; items: TimelineItem[] }
  | { status: 'loaded-text'; text: string }
  | { status: 'unavailable' };

/** Collect every expandable item id (depth-first) — for expand-all / collapse-all (FR-015). */
function collectExpandableIds(items: TimelineItem[], out: string[] = []): string[] {
  for (const item of items) {
    if (item.expandable) out.push(item.id);
    if (item.children?.length) collectExpandableIds(item.children, out);
  }
  return out;
}

interface SessionState {
  items: TimelineItem[];
  summary: SessionSummary | null;
  endOffset: number;
  skippedLines: number;
  expanded: Record<string, boolean>;
  lazy: Record<string, LazyState>;
  loading: boolean;

  // Filter + search state (FR-022, FR-023, FR-024).
  categoryFilters: Record<FiringKind, boolean>;
  hideSuccessfulHooks: boolean;
  searchQuery: string;
  matches: SearchMatch[];
  matchIndex: number;

  setLoading: (loading: boolean) => void;
  setSnapshot: (result: OpenSessionResult) => void;
  applyDelta: (delta: SessionDelta) => void;
  toggleExpand: (id: string) => void;
  setExpanded: (id: string, expanded: boolean) => void;
  setAllExpanded: (expanded: boolean) => void;
  loadLazy: (item: TimelineItem) => Promise<void>;
  toggleCategory: (kind: FiringKind) => void;
  setHideSuccessfulHooks: (hide: boolean) => void;
  setSearchQuery: (q: string) => void;
  nextMatch: () => void;
  prevMatch: () => void;
  reset: () => void;
}

export const useSessionStore = create<SessionState>((set, get) => ({
  items: [],
  summary: null,
  endOffset: 0,
  skippedLines: 0,
  expanded: {},
  lazy: {},
  loading: false,

  categoryFilters: { ...ALL_VISIBLE },
  hideSuccessfulHooks: true,
  searchQuery: '',
  matches: [],
  matchIndex: 0,

  setLoading: (loading) => set({ loading }),

  setSnapshot: (result) =>
    set((s) => ({
      items: result.items,
      summary: result.summary,
      endOffset: result.endOffset,
      skippedLines: result.skippedLines,
      expanded: {},
      lazy: {},
      loading: false,
      // Keep filters across sessions; recompute matches against the new items.
      matches: s.searchQuery ? searchItems(result.items, s.searchQuery) : [],
      matchIndex: 0,
    })),

  // Append a tail delta's new Items and patch Summary counts without re-parsing (FR-018).
  applyDelta: (delta) =>
    set((s) => {
      const items = [...s.items, ...delta.items];
      return {
        items,
        endOffset: delta.endOffset,
        skippedLines: s.skippedLines + delta.skippedLines,
        summary: s.summary ? patchSummary(s.summary, delta.summaryPatch) : s.summary,
        matches: s.searchQuery ? searchItems(items, s.searchQuery) : s.matches,
      };
    }),

  toggleExpand: (id) => set((s) => ({ expanded: { ...s.expanded, [id]: !s.expanded[id] } })),

  setExpanded: (id, expanded) => set((s) => ({ expanded: { ...s.expanded, [id]: expanded } })),

  setAllExpanded: (expanded) => {
    if (!expanded) {
      set({ expanded: {} });
      return;
    }
    const all: Record<string, boolean> = {};
    for (const id of collectExpandableIds(get().items)) all[id] = true;
    set({ expanded: all });
  },

  // Fetch lazy content on first expand and cache it; render "unavailable" on found:false.
  loadLazy: async (item) => {
    const ref = item.lazy;
    if (!ref) return;
    const current = get().lazy[item.id];
    if (current && current.status !== 'idle') return; // already loading or loaded
    const sessionId = useSelectionStore.getState().selectedSessionId;
    if (!sessionId) return;

    set((s) => ({ lazy: { ...s.lazy, [item.id]: { status: 'loading' } } }));
    const put = (state: LazyState) => set((s) => ({ lazy: { ...s.lazy, [item.id]: state } }));
    try {
      if (ref.kind === 'agentTranscript') {
        const res = await loadAgentRun(sessionId, ref.agentId);
        put(res.found ? { status: 'loaded-items', items: res.items } : { status: 'unavailable' });
      } else {
        const res = await loadToolResult(sessionId, ref.toolUseId);
        put(res.found ? { status: 'loaded-text', text: res.text } : { status: 'unavailable' });
      }
    } catch {
      put({ status: 'unavailable' });
    }
  },

  toggleCategory: (kind) =>
    set((s) => ({ categoryFilters: { ...s.categoryFilters, [kind]: !s.categoryFilters[kind] } })),

  setHideSuccessfulHooks: (hide) => set({ hideSuccessfulHooks: hide }),

  setSearchQuery: (q) =>
    set((s) => ({ searchQuery: q, matches: searchItems(s.items, q), matchIndex: 0 })),

  nextMatch: () =>
    set((s) => (s.matches.length ? { matchIndex: (s.matchIndex + 1) % s.matches.length } : s)),

  prevMatch: () =>
    set((s) =>
      s.matches.length
        ? { matchIndex: (s.matchIndex - 1 + s.matches.length) % s.matches.length }
        : s,
    ),

  reset: () =>
    set({
      items: [],
      summary: null,
      endOffset: 0,
      skippedLines: 0,
      expanded: {},
      lazy: {},
      loading: false,
      searchQuery: '',
      matches: [],
      matchIndex: 0,
    }),
}));
