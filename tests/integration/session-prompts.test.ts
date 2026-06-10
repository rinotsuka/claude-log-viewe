/**
 * `session:prompts` lazy prompt listing (003, contracts; SC-001/SC-004/FR-012). The handler
 * parses one session's main log and returns `extractPrompts(entries)` only — it never opens
 * the Timeline. Tested through the underlying `buildSessionPrompts` (same pattern as
 * session-open.test.ts testing `buildSessionSnapshot`).
 */
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { buildSessionPrompts } from '../../electron/log/openSession';
import { MULTI_SESSION, PLAIN_SESSION, RICH_SESSION } from '../fixtures/paths';

describe('buildSessionPrompts (session:prompts)', () => {
  it('lists a session’s real prompts in order with a leading preamble (SC-001)', () => {
    const prompts = buildSessionPrompts(MULTI_SESSION);
    expect(prompts.map((p) => p.uuid)).toEqual(['preamble', 'm-pa', 'm-pb', 'm-pc']);
    // Synthetic tool_result-only users (m-pa-tr1/2) never appear as prompts (SC-004).
    expect(prompts.some((p) => p.uuid.includes('tr'))).toBe(false);
  });

  it('counts exactly the real prompts (rich session: one text prompt, rest synthetic)', () => {
    const prompts = buildSessionPrompts(RICH_SESSION);
    // u1 is the only real user prompt; u2..u5 are tool_result-only. No preamble (u1 is first).
    expect(prompts.filter((p) => !p.isPreamble).map((p) => p.uuid)).toEqual(['u1']);
  });

  it('handles a plain session (single prompt, no companion)', () => {
    expect(buildSessionPrompts(PLAIN_SESSION).map((p) => p.uuid)).toEqual(['p1']);
  });

  it('returns [] without crashing for a session with no real prompt (FR-012)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'clv-prompts-'));
    tmp.push(dir);
    const file = join(dir, 'noprompt.jsonl');
    writeFileSync(
      file,
      [
        {
          uuid: 'x1',
          parentUuid: null,
          type: 'assistant',
          message: {
            role: 'assistant',
            content: [{ type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'ls' } }],
          },
        },
        {
          uuid: 'x2',
          parentUuid: 'x1',
          type: 'user',
          message: {
            role: 'user',
            content: [{ type: 'tool_result', tool_use_id: 't1', content: 'ok' }],
          },
        },
      ]
        .map((e) => JSON.stringify(e))
        .join('\n') + '\n',
    );
    const prompts = buildSessionPrompts(file);
    expect(prompts.filter((p) => !p.isPreamble)).toHaveLength(0);
  });
});

const tmp: string[] = [];
afterAll(() => {
  for (const d of tmp) rmSync(d, { recursive: true, force: true });
});
