import { describe, expect, it } from 'vitest';
import { buildSessionSnapshot, parseFullLog } from '../../electron/log/openSession';
import { readFileSync } from 'node:fs';
import { PLAIN_SESSION, RICH_SESSION, TRUNCATED_SESSION } from '../fixtures/paths';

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
});
