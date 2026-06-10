import { describe, expect, it } from 'vitest';
import { buildSessionSnapshot, parseFullLog } from '../../electron/log/openSession';
import { readFileSync } from 'node:fs';
import { MULTI_SESSION, PLAIN_SESSION, RICH_SESSION, TRUNCATED_SESSION } from '../fixtures/paths';

describe('session:open snapshot', () => {
  it('returns a Summary whose counts match the underlying log', () => {
    const { summary, items, skippedLines } = buildSessionSnapshot(RICH_SESSION);
    expect(skippedLines).toBe(0);
    expect(items.length).toBe(12);
    expect(summary.skills.map((s) => [s.name, s.turnCount])).toEqual([
      ['grill-with-docs', 2],
      ['code-review', 1],
    ]);
    expect(summary.agents.count).toBe(2);
    expect(summary.toolCalls.byName).toEqual({ Bash: 1, Read: 1 });
    expect(summary.hooks).toMatchObject({ successCount: 1, errorCount: 1 });
  });

  it('tolerates a truncated final line: renders the rest, skippedLines ≥ 1 (FR-027)', () => {
    const open = () => buildSessionSnapshot(TRUNCATED_SESSION);
    expect(open).not.toThrow();
    const { items, skippedLines, endOffset } = open();
    expect(skippedLines).toBeGreaterThanOrEqual(1);
    expect(items.length).toBe(2); // the two complete entries still render
    // endOffset stops before the partial line so the tail can re-read it once completed.
    expect(endOffset).toBeLessThan(readFileSync(TRUNCATED_SESSION).byteLength);
  });

  it('opens a session with no companion directory (edge case)', () => {
    const { items, skippedLines } = buildSessionSnapshot(PLAIN_SESSION);
    expect(skippedLines).toBe(0);
    expect(items.length).toBe(2);
  });

  it('keeps a complete final line that lacks a trailing newline', () => {
    const r = parseFullLog('{"uuid":"a","type":"user"}\n{"uuid":"b","type":"assistant"}');
    expect(r.entries.map((e) => e.uuid)).toEqual(['a', 'b']);
    expect(r.skippedLines).toBe(0);
  });

  // --- 003: prompt list + per-item promptUuid (FR-004/005/013) ----------------
  it('returns the prompt list and tags every item with its roundtrip promptUuid', () => {
    const { items, prompts, summary } = buildSessionSnapshot(MULTI_SESSION);
    expect(prompts.map((p) => p.uuid)).toEqual(['preamble', 'm-pa', 'm-pb', 'm-pc']);

    expect(items.every((i) => typeof i.promptUuid === 'string')).toBe(true);
    expect(items.find((i) => i.id === 'turn:m-pa')?.promptUuid).toBe('m-pa');
    expect(items.find((i) => i.id === 'tool:m-tu-bash')?.promptUuid).toBe('m-pa');
    expect(items.find((i) => i.id === 'turn:m-b1')?.promptUuid).toBe('m-pb');
    expect(items.find((i) => i.id === 'turn:m-c1')?.promptUuid).toBe('m-pc');

    // The four init injections precede the first real prompt → "preamble".
    const preamble = items.filter((i) => i.promptUuid === 'preamble');
    expect(preamble).toHaveLength(4);
    expect(preamble.every((i) => i.firingKind === 'instruction')).toBe(true);

    // firstItemId still points at the leaf (jump-to behavior unchanged, FR-013).
    expect(summary.skills.find((s) => s.name === 'code-review')?.firstItemId).toBe('turn:m-a1');
  });

  it('tags a single-prompt session entirely under that prompt (no preamble)', () => {
    const { items, prompts } = buildSessionSnapshot(RICH_SESSION);
    expect(prompts.filter((p) => !p.isPreamble).map((p) => p.uuid)).toEqual(['u1']);
    expect(items.every((i) => i.promptUuid === 'u1')).toBe(true); // u1 is the first entry
  });
});
