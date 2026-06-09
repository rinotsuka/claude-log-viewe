import { utimesSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { listProjects } from '../../electron/log/logRoot';
import { listSessions } from '../../electron/log/sessions';
import {
  ALPHA_DIR,
  ALPHA_ID,
  ALPHA2_ID,
  BETA_ID,
  CLV_ID,
  EMPTY_ID,
  FIXTURE_ROOT,
  NOCWD_ID,
  PLAIN_SESSION,
  RICH_SESSION,
  TRUNCATED_SESSION,
  WIDGET_A_ID,
  WIDGET_B_ID,
} from '../fixtures/paths';

// Pin mtimes so "most-recently-modified" is deterministic regardless of checkout order.
beforeAll(() => {
  const at = (iso: string) => new Date(iso).getTime() / 1000;
  utimesSync(PLAIN_SESSION, at('2026-06-08T08:30:00Z'), at('2026-06-08T08:30:00Z'));
  utimesSync(TRUNCATED_SESSION, at('2026-06-08T09:30:00Z'), at('2026-06-08T09:30:00Z'));
  utimesSync(RICH_SESSION, at('2026-06-08T10:30:00Z'), at('2026-06-08T10:30:00Z'));
});

describe('projects:list', () => {
  const projects = listProjects(FIXTURE_ROOT);
  const ids = projects.map((p) => p.id);

  it('returns one Project per subdirectory with the full encoded id', () => {
    expect(ids).toContain(ALPHA_ID);
    expect(ids).toContain(ALPHA2_ID);
    expect(ids).toContain(BETA_ID);
    expect(ids).toContain(EMPTY_ID);
  });

  it('keeps near-identically-named projects distinct (edge case)', () => {
    expect(ALPHA_ID).not.toEqual(ALPHA2_ID);
    expect(ids.filter((id) => id === ALPHA_ID || id === ALPHA2_ID)).toHaveLength(2);
  });

  it('reports session counts (empty project → 0)', () => {
    expect(projects.find((p) => p.id === ALPHA_ID)?.sessionCount).toBe(3);
    expect(projects.find((p) => p.id === EMPTY_ID)?.sessionCount).toBe(0);
  });

  it('decodes a display path while keeping the encoded id as the key', () => {
    const alpha = projects.find((p) => p.id === ALPHA_ID)!;
    expect(alpha.decodedPath.startsWith('/Users/alice/product')).toBe(true);
  });

  it('derives folderName + cwd from the newest session (FR-001/003)', () => {
    const clv = projects.find((p) => p.id === CLV_ID)!;
    expect(clv.cwd).toBe('/Users/alice/product/claude-log-viewer');
    expect(clv.folderName).toBe('claude-log-viewer'); // hyphens preserved (SC-001)
  });

  it('never lets a folderName contain a path separator (SC-002)', () => {
    for (const p of projects) {
      expect(p.folderName).not.toContain('/');
      expect(p.folderName.length).toBeGreaterThan(0);
    }
  });

  it('falls back to a non-empty folderName when no cwd is recorded (SC-004)', () => {
    const nocwd = projects.find((p) => p.id === NOCWD_ID)!;
    expect(nocwd.cwd).toBeNull();
    expect(nocwd.folderName).toBe('nocwd'); // basename(decodedPath)
  });

  it('keeps same-basename projects distinct via cwd/id (FR-004, SC-003)', () => {
    const a = projects.find((p) => p.id === WIDGET_A_ID)!;
    const b = projects.find((p) => p.id === WIDGET_B_ID)!;
    expect(a.folderName).toBe('widget');
    expect(b.folderName).toBe('widget');
    expect(a.cwd).not.toEqual(b.cwd); // full paths disambiguate
    expect(a.id).not.toEqual(b.id);
  });
});

describe('sessions:list', () => {
  it('marks the most-recently-modified session as active (FR-003, FR-004)', () => {
    const { sessions, activeSessionId } = listSessions(ALPHA_DIR);
    expect(sessions).toHaveLength(3);
    expect(activeSessionId).toBe('rich-session');
  });

  it('attaches the companion directory when present, null otherwise', () => {
    const { sessions } = listSessions(ALPHA_DIR);
    const rich = sessions.find((s) => s.id === 'rich-session')!;
    const plain = sessions.find((s) => s.id === 'plain-session')!;
    expect(rich.companionDir).not.toBeNull();
    expect(plain.companionDir).toBeNull();
  });
});
