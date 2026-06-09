import { mkdirSync, rmSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// Mock Electron so electron-store persists into a throwaway userData dir under Node.
const { TMP } = vi.hoisted(() => ({
  TMP: `${process.env.TMPDIR ?? '/tmp'}/clv-settings-${process.pid}`,
}));
vi.mock('electron', () => ({
  app: {
    getPath: () => TMP,
    getName: () => 'clv-test',
    getVersion: () => '0.0.0',
    name: 'clv-test',
  },
}));

import { getSettings, setSettings, __resetStoreForTests } from '../../electron/settings/store';
import { validateLogRootPath } from '../../electron/log/logRoot';

beforeAll(() => mkdirSync(TMP, { recursive: true }));
afterAll(() => rmSync(TMP, { recursive: true, force: true }));

describe('settings persistence (FR-030, SC-007)', () => {
  it('returns persisted values after a simulated restart', () => {
    setSettings({
      theme: 'light',
      fontSize: 18,
      followByDefault: false,
      logRoot: '/tmp/custom-root',
    });
    // Simulate an app restart: drop the in-memory store so it re-reads from disk.
    __resetStoreForTests();
    const s = getSettings();
    expect(s.theme).toBe('light');
    expect(s.fontSize).toBe(18);
    expect(s.followByDefault).toBe(false);
    expect(s.logRoot).toBe('/tmp/custom-root');
  });
});

describe('logRoot:set validation (FR-028)', () => {
  it('returns a typed LogRootError for an invalid path', () => {
    expect(validateLogRootPath('/no/such/path/here')).toEqual({
      kind: 'missing',
      message: expect.stringContaining('does not exist'),
    });
  });

  it('accepts an existing readable directory', () => {
    expect(validateLogRootPath(TMP)).toBeNull();
  });
});
