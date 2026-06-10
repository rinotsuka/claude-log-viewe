/**
 * Prompt-boundary detection + extraction (003, research D3/D4/D5/D6/D10). Pure functions
 * over Entry[], tested Electron-free under Vitest. The MULTI fixture holds a preamble of
 * init injections followed by three real prompts: A (text → skill+agent+tool), B
 * (image-only → no leaf), C (firing-less Q&A), with tool_result-only `user` entries
 * mid-roundtrip that must NOT count as boundaries.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Entry } from '@shared/types';
import { parseJsonl } from '../../electron/log/parser';
import { assignPromptUuids, extractPrompts, isRealUserPrompt } from '../../electron/log/grouping';
import { buildTimeline } from '../../electron/log/classify';
import { MULTI_SESSION } from '../fixtures/paths';

const entries = parseJsonl(readFileSync(MULTI_SESSION, 'utf8')).entries;
const byUuid = (uuid: string): Entry => entries.find((e) => e.uuid === uuid)!;

describe('isRealUserPrompt (research D3/D4)', () => {
  it('is true for a user entry with a text block', () => {
    expect(isRealUserPrompt(byUuid('m-pa'))).toBe(true);
    expect(isRealUserPrompt(byUuid('m-pc'))).toBe(true);
  });

  it('is true for an image-only user entry (no text block, still a boundary)', () => {
    expect(isRealUserPrompt(byUuid('m-pb'))).toBe(true);
  });

  it('is false for a tool_result-only (synthetic) user entry', () => {
    expect(isRealUserPrompt(byUuid('m-pa-tr1'))).toBe(false);
    expect(isRealUserPrompt(byUuid('m-pa-tr2'))).toBe(false);
  });

  it('is false for assistant / attachment entries', () => {
    expect(isRealUserPrompt(byUuid('m-a1'))).toBe(false);
    expect(isRealUserPrompt(byUuid('m-inj-skills'))).toBe(false);
  });
});

describe('extractPrompts (research D5/D6/D10)', () => {
  const prompts = extractPrompts(entries);

  it('collects exactly the real prompts in order, plus a leading preamble child', () => {
    expect(prompts.map((p) => p.uuid)).toEqual(['preamble', 'm-pa', 'm-pb', 'm-pc']);
    expect(prompts.map((p) => p.order)).toEqual([0, 1, 2, 3]);
    expect(prompts[0].isPreamble).toBe(true);
    expect(prompts.slice(1).every((p) => !p.isPreamble)).toBe(true);
  });

  it('summarizes prompts: leading text, or a kind label for image-only input', () => {
    expect(prompts.find((p) => p.uuid === 'm-pa')!.summary).toContain('Refactor the login flow');
    expect(prompts.find((p) => p.uuid === 'm-pc')!.summary).toContain('getSession');
    expect(prompts.find((p) => p.uuid === 'm-pb')!.summary.toLowerCase()).toContain('image');
  });

  it('counts the roundtrip firings per prompt (firingSummary, D6)', () => {
    const a = prompts.find((p) => p.uuid === 'm-pa')!;
    expect(a.firingSummary).toEqual({ skill: 1, agent: 1, tool: 1, instruction: 0, hook: 0 });
    const c = prompts.find((p) => p.uuid === 'm-pc')!;
    expect(c.firingSummary).toEqual({ skill: 0, agent: 0, tool: 0, instruction: 0, hook: 0 });
    const pre = prompts.find((p) => p.isPreamble)!;
    expect(pre.firingSummary?.instruction).toBe(4); // 4 init injections
  });

  it('returns empty for a session with no shown entries', () => {
    expect(extractPrompts([])).toEqual([]);
  });

  it('falls back gracefully when a session has no real prompt (preamble only)', () => {
    const synthetic: Entry[] = [
      byUuid('m-inj-skills'),
      byUuid('m-pa-tr1'), // tool_result-only → not a boundary
    ];
    const out = extractPrompts(synthetic);
    expect(out.every((p) => p.isPreamble)).toBe(true); // no real prompt → at most a preamble
    expect(out.filter((p) => !p.isPreamble)).toHaveLength(0);
  });
});

describe('assignPromptUuids (research D5)', () => {
  const items = assignPromptUuids(entries, buildTimeline(entries));
  const promptOf = (id: string) => items.find((i) => i.id === id)?.promptUuid;

  it('tags preamble items with the "preamble" sentinel', () => {
    expect(promptOf('inj:m-inj-skills')).toBe('preamble');
    expect(promptOf('inj:m-inj-mem')).toBe('preamble');
  });

  it('tags every item of a roundtrip with its originating prompt uuid', () => {
    expect(promptOf('turn:m-pa')).toBe('m-pa');
    expect(promptOf('turn:m-a1')).toBe('m-pa'); // skill turn
    expect(promptOf('tool:m-tu-bash')).toBe('m-pa');
    expect(promptOf('agent:m-tu-agent')).toBe('m-pa');
    expect(promptOf('turn:m-a4')).toBe('m-pa'); // still A, before prompt B
    expect(promptOf('turn:m-b1')).toBe('m-pb');
    expect(promptOf('turn:m-pc')).toBe('m-pc');
    expect(promptOf('turn:m-c1')).toBe('m-pc');
  });

  it('leaves every item tagged (no item without a promptUuid)', () => {
    expect(items.every((i) => typeof i.promptUuid === 'string')).toBe(true);
  });

  it('falls back to "preamble" for all items when no real prompt exists', () => {
    const synthetic = [byUuid('m-inj-skills'), byUuid('m-a1')];
    const tagged = assignPromptUuids(synthetic, buildTimeline(synthetic));
    expect(tagged.every((i) => i.promptUuid === 'preamble')).toBe(true);
  });
});
