import { mkdtempSync, writeFileSync, appendFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SessionFollower, type TailEmitter } from '../../electron/log/tail';
import type { Entry, SessionMeta } from '@shared/types';

function waitFor(cond: () => boolean, timeout = 12_000, step = 40): Promise<void> {
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    const timer = setInterval(() => {
      if (cond()) {
        clearInterval(timer);
        resolve();
      } else if (Date.now() - t0 > timeout) {
        clearInterval(timer);
        reject(new Error('waitFor timed out'));
      }
    }, step);
  });
}

const line = (uuid: string) =>
  JSON.stringify({
    uuid,
    parentUuid: null,
    type: 'user',
    message: { role: 'user', content: [{ type: 'text', text: uuid }] },
  }) + '\n';

let dir: string;
let follower: SessionFollower;
const deltas: { sessionId: string; entries: Entry[] }[] = [];
const newFiles: { projectId: string; session: SessionMeta }[] = [];

const emitter: TailEmitter = {
  delta: (sessionId, entries) => deltas.push({ sessionId, entries }),
  newFile: (projectId, session) => newFiles.push({ projectId, session }),
  activeChanged: () => undefined,
};

beforeEach(async () => {
  deltas.length = 0;
  newFiles.length = 0;
  dir = mkdtempSync(join(tmpdir(), 'clv-follow-'));
  const mainLogPath = join(dir, 'session.jsonl');
  writeFileSync(mainLogPath, line('seed'));
  follower = new SessionFollower(
    {
      projectId: 'proj',
      sessionId: 'session',
      projectDir: dir,
      mainLogPath,
      startOffset: Buffer.byteLength(line('seed')),
    },
    emitter,
    { usePolling: true, interval: 30 },
  );
  // Wait for the initial scan so appends are seen as changes, not baseline (avoids a race).
  await follower.whenReady();
});

afterEach(() => {
  follower.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('live following (FR-018, FR-020)', () => {
  it('emits session:delta with only the newly-appended entries', { timeout: 20_000 }, async () => {
    appendFileSync(join(dir, 'session.jsonl'), line('new-1'));
    await waitFor(() => deltas.length > 0);
    const all = deltas.flatMap((d) => d.entries.map((e) => e.uuid));
    expect(all).toContain('new-1');
    expect(all).not.toContain('seed'); // only new entries, never re-sent
  });

  it(
    'emits session:newFile when a brand-new .jsonl appears in the project',
    { timeout: 20_000 },
    async () => {
      writeFileSync(join(dir, 'fresh.jsonl'), line('x'));
      await waitFor(() => newFiles.length > 0);
      expect(newFiles[0].session.id).toBe('fresh');
      expect(newFiles[0].projectId).toBe('proj');
    },
  );
});
