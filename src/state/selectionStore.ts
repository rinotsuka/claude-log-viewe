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
  /**
   * The side-menu prompt-scope axis (003, research D7). `null` = the whole session (uuid)
   * is selected → the Timeline shows every roundtrip (integrated view). A prompt uuid =
   * that one roundtrip is selected → the Timeline is scoped to it.
   */
  selectedPromptUuid: string | null;
  selectionMode: SelectionMode;
  liveFollowEnabled: boolean;

  selectProject: (projectId: string) => void;
  /**
   * Pick a session (uuid heading). An explicit user pick switches to `manual` and pins it
   * (FR-005), and clears the prompt scope so the whole session shows (FR-004).
   */
  selectSession: (sessionId: string, mode?: SelectionMode) => void;
  /** Pick a prompt child: open its session (manual) and scope the Timeline to it (FR-005). */
  selectPrompt: (sessionId: string, promptUuid: string) => void;
  /** Re-enter auto-follow (jump to the Active Session); clears the prompt scope. */
  followActive: (activeSessionId: string | null) => void;
  setLiveFollowEnabled: (enabled: boolean) => void;
}

export const useSelectionStore = create<SelectionState>((set) => ({
  selectedProjectId: null,
  selectedSessionId: null,
  selectedPromptUuid: null,
  selectionMode: 'auto-follow',
  liveFollowEnabled: true,

  selectProject: (projectId) =>
    set((s) =>
      s.selectedProjectId === projectId
        ? s // re-selecting the same project keeps the open session (no blank flash)
        : {
            selectedProjectId: projectId,
            selectedSessionId: null,
            selectedPromptUuid: null,
            selectionMode: 'auto-follow',
          },
    ),

  selectSession: (sessionId, mode = 'manual') =>
    set({ selectedSessionId: sessionId, selectedPromptUuid: null, selectionMode: mode }),

  selectPrompt: (sessionId, promptUuid) =>
    set({ selectedSessionId: sessionId, selectedPromptUuid: promptUuid, selectionMode: 'manual' }),

  followActive: (activeSessionId) =>
    set({
      selectedSessionId: activeSessionId,
      selectedPromptUuid: null,
      selectionMode: 'auto-follow',
    }),

  setLiveFollowEnabled: (enabled) => set({ liveFollowEnabled: enabled }),
}));
