import { mkdtempSync, writeFileSync, appendFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SessionFollower, type TailEmitter } from '../../electron/log/tail';
import { assignPromptUuids, extractNewPrompts } from '../../electron/log/grouping';
import { buildTimeline } from '../../electron/log/classify';
import { parseJsonl } from '../../electron/log/parser';
import type { Entry, SessionMeta } from '@shared/types';

const deltaJsonl = (entries: object[]): string =>
  entries.map((e) => JSON.stringify(e)).join('\n') + '\n';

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

// The handlers tail emitter composes assignPromptUuids + extractNewPrompts over a delta's
// appended entries (D9). These assert that composition directly (no Electron window needed).
describe('tail delta prompt grouping (003 D9, FR-010, SC-006)', () => {
  it('surfaces a new real prompt as newPrompts and tags its new leaves', () => {
    // A delta whose bytes start mid-roundtrip (a tool_result continuing the prior prompt)
    // then introduce a brand-new real prompt + its answer.
    const entries = parseJsonl(
      deltaJsonl([
        {
          uuid: 'd-tr',
          parentUuid: null,
          type: 'user',
          message: {
            role: 'user',
            content: [{ type: 'tool_result', tool_use_id: 'x', content: 'ok' }],
          },
        },
        {
          uuid: 'd-p',
          parentUuid: 'd-tr',
          type: 'user',
          message: { role: 'user', content: [{ type: 'text', text: 'Next question.' }] },
        },
        {
          uuid: 'd-a',
          parentUuid: 'd-p',
          type: 'assistant',
          message: { role: 'assistant', content: [{ type: 'text', text: 'The answer.' }] },
        },
      ]),
    ).entries;

    const items = assignPromptUuids(entries, buildTimeline(entries), 'prev-prompt');
    // The continuing tool_result yields no leaf; the new prompt + answer tag to d-p.
    expect(items.find((i) => i.id === 'turn:d-p')?.promptUuid).toBe('d-p');
    expect(items.find((i) => i.id === 'turn:d-a')?.promptUuid).toBe('d-p');

    const newPrompts = extractNewPrompts(entries, 5);
    expect(newPrompts.map((p) => p.uuid)).toEqual(['d-p']);
    expect(newPrompts[0].order).toBe(5); // order continues from the known prompt count
  });

  it('tags a delta that only continues the prior roundtrip (no new prompt)', () => {
    const entries = parseJsonl(
      deltaJsonl([
        {
          uuid: 'd-a2',
          parentUuid: null,
          type: 'assistant',
          message: { role: 'assistant', content: [{ type: 'text', text: 'Still working on it.' }] },
        },
      ]),
    ).entries;

    const items = assignPromptUuids(entries, buildTimeline(entries), 'prev-prompt');
    expect(items.every((i) => i.promptUuid === 'prev-prompt')).toBe(true);
    expect(extractNewPrompts(entries, 3)).toHaveLength(0);
  });
});
