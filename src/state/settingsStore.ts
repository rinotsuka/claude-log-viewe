/**
 * Renderer mirror of the persisted Settings (data-model.md §C). Loaded via `settings:get`,
 * updated via `settings:set` / `logRoot:set`. Appearance is applied live on every change
 * (FR-029); persistence + restart survival is handled in the main process (FR-030, SC-007).
 */
import { create } from 'zustand';
import type { SetLogRootResult, Settings } from '@shared/types';
import { getSettings, setLogRoot, setSettings } from '../ipc/client';
import { applyAppearance } from '../app/appearance';

interface SettingsState {
  settings: Settings | null;
  load: () => Promise<Settings>;
  update: (patch: Partial<Settings>) => Promise<void>;
  changeLogRoot: (path: string) => Promise<SetLogRootResult>;
}

export const useSettingsStore = create<SettingsState>((set) => ({
  settings: null,

  load: async () => {
    const s = await getSettings();
    applyAppearance(s.theme, s.fontSize);
    set({ settings: s });
    return s;
  },

  update: async (patch) => {
    const s = await setSettings(patch);
    applyAppearance(s.theme, s.fontSize);
    set({ settings: s });
  },

  changeLogRoot: async (path) => {
    const res = await setLogRoot(path);
    if (res.ok) {
      const s = await getSettings();
      set({ settings: s });
    }
    return res;
  },
}));
