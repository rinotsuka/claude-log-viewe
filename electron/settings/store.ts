/**
 * Settings persistence via electron-store (D8). Stores JSON in Electron's `userData`
 * directory; survives restarts (FR-030, SC-007). The store is constructed lazily so this
 * module can be imported in non-Electron contexts (tests) without touching `app`.
 */
import os from 'node:os';
import path from 'node:path';
import Store from 'electron-store';
import type { Settings } from '@shared/types';

export const DEFAULT_SETTINGS: Settings = {
  logRoot: path.join(os.homedir(), '.claude', 'projects'),
  followByDefault: true,
  theme: 'dark',
  fontSize: 13,
};

const SCHEMA = {
  logRoot: { type: 'string' },
  followByDefault: { type: 'boolean' },
  theme: { type: 'string', enum: ['light', 'dark'] },
  fontSize: { type: 'number', minimum: 8, maximum: 32 },
} as const;

let store: Store<Settings> | null = null;

function getStore(): Store<Settings> {
  if (!store) {
    store = new Store<Settings>({
      name: 'settings',
      defaults: DEFAULT_SETTINGS,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      schema: SCHEMA as any,
      clearInvalidConfig: true,
    });
  }
  return store;
}

/** Read the merged, persisted settings (defaults applied). */
export function getSettings(): Settings {
  const s = getStore();
  return {
    logRoot: s.get('logRoot', DEFAULT_SETTINGS.logRoot),
    followByDefault: s.get('followByDefault', DEFAULT_SETTINGS.followByDefault),
    theme: s.get('theme', DEFAULT_SETTINGS.theme),
    fontSize: s.get('fontSize', DEFAULT_SETTINGS.fontSize),
  };
}

/** Merge + persist a partial update; returns the new full settings. */
export function setSettings(patch: Partial<Settings>): Settings {
  const s = getStore();
  if (patch.logRoot !== undefined) s.set('logRoot', patch.logRoot);
  if (patch.followByDefault !== undefined) s.set('followByDefault', patch.followByDefault);
  if (patch.theme !== undefined) s.set('theme', patch.theme);
  if (patch.fontSize !== undefined) s.set('fontSize', patch.fontSize);
  return getSettings();
}

export function getLogRoot(): string {
  // Test seam: an explicit env override lets E2E point at a fixture log root without
  // mutating the persisted setting (harmless in production, where the var is unset).
  return process.env['CLV_LOG_ROOT'] || getSettings().logRoot;
}

/** Test seam: reset the cached store (used after mocking electron in unit tests). */
export function __resetStoreForTests(): void {
  store = null;
}
