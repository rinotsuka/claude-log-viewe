/**
 * Project/session selection + follow mode (data-model.md §C). `auto-follow` tracks the
 * Active Session; a manual pick pins `manual` until the user opts back into following
 * (FR-005, FR-021). `liveFollowEnabled` (initialised from `followByDefault`) is the on/off
 * tail toggle (FR-018/019); the auto↔manual transitions land in US3 (T050).
 */
import { create } from 'zustand';

export type SelectionMode = 'auto-follow' | 'manual';

interface SelectionState {
  selectedProjectId: string | null;
  selectedSessionId: string | null;
  selectionMode: SelectionMode;
  liveFollowEnabled: boolean;

  selectProject: (projectId: string) => void;
  /** Pick a session. An explicit user pick switches to `manual` and pins it (FR-005). */
  selectSession: (sessionId: string, mode?: SelectionMode) => void;
  /** Re-enter auto-follow (jump to the Active Session). */
  followActive: (activeSessionId: string | null) => void;
  setLiveFollowEnabled: (enabled: boolean) => void;
}

export const useSelectionStore = create<SelectionState>((set) => ({
  selectedProjectId: null,
  selectedSessionId: null,
  selectionMode: 'auto-follow',
  liveFollowEnabled: true,

  selectProject: (projectId) =>
    set((s) =>
      s.selectedProjectId === projectId
        ? s // re-selecting the same project keeps the open session (no blank flash)
        : { selectedProjectId: projectId, selectedSessionId: null, selectionMode: 'auto-follow' },
    ),

  selectSession: (sessionId, mode = 'manual') =>
    set({ selectedSessionId: sessionId, selectionMode: mode }),

  followActive: (activeSessionId) =>
    set({ selectedSessionId: activeSessionId, selectionMode: 'auto-follow' }),

  setLiveFollowEnabled: (enabled) => set({ liveFollowEnabled: enabled }),
}));
