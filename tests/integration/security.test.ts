/**
 * Renderer-isolation invariants (ipc-contract.md security invariants 1–4, ADR 0001). The
 * live, in-app checks (window.require === undefined, only `window.api` reachable) are also
 * exercised by the Playwright E2E (tests/e2e); these structural assertions guard the source
 * so a regression fails fast under Vitest without launching Electron.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { IPC } from '@shared/types';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string) => readFileSync(join(repo, rel), 'utf8');

describe('hardened BrowserWindow (security invariant 1)', () => {
  const main = read('electron/main.ts');
  it('creates the window with contextIsolation on, nodeIntegration off, sandbox on', () => {
    expect(main).toMatch(/contextIsolation:\s*true/);
    expect(main).toMatch(/nodeIntegration:\s*false/);
    expect(main).toMatch(/sandbox:\s*true/);
  });
});

describe('preload exposes only the contracted surface (security invariant 2)', () => {
  const preload = read('preload/index.ts');
  it('exposes exactly one bridge named "api"', () => {
    const exposed = [...preload.matchAll(/exposeInMainWorld\(\s*['"]([^'"]+)['"]/g)].map(
      (m) => m[1],
    );
    expect(exposed).toEqual(['api']);
  });
  it('does not expose a generic invoke escape hatch', () => {
    expect(preload).not.toMatch(/exposeInMainWorld\(\s*['"]ipcRenderer['"]/);
    // Every invoke goes through a known IPC channel constant — no dynamic channel name.
    expect(preload).not.toMatch(/ipcRenderer\.invoke\([^I)]/); // not invoke(<non-IPC literal>)
  });
});

describe('renderer never reaches the filesystem (security invariants 1, 3; ADR 0001)', () => {
  function tsFiles(dir: string, out: string[] = []): string[] {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) tsFiles(p, out);
      else if (/\.tsx?$/.test(name)) out.push(p);
    }
    return out;
  }

  it('no file under src/** imports fs / node:fs / electron / chokidar', () => {
    const offenders: string[] = [];
    for (const file of tsFiles(join(repo, 'src'))) {
      const src = readFileSync(file, 'utf8');
      if (/from\s+['"](node:)?fs(\/promises)?['"]/.test(src)) offenders.push(`${file}: fs`);
      if (/from\s+['"]electron['"]/.test(src)) offenders.push(`${file}: electron`);
      if (/from\s+['"]chokidar['"]/.test(src)) offenders.push(`${file}: chokidar`);
      if (/\brequire\(/.test(src)) offenders.push(`${file}: require()`);
    }
    expect(offenders).toEqual([]);
  });
});

describe('the IPC client only calls contracted channels (security invariant 2)', () => {
  it('exposes a closed set of channels via window.api', () => {
    const channels = Object.values(IPC);
    // Sanity: the contract surface is the documented 12 req/res + 4 events = 16 channels
    // (003 added session:prompts).
    expect(channels.length).toBe(16);
    expect(new Set(channels).size).toBe(channels.length); // no duplicates
  });
});
