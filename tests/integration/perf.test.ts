/**
 * Performance budget for the main-process snapshot build (SC-004): parsing + classification
 * + summary aggregation for a session on the order of tens of thousands of Entries must be
 * fast enough that the Summary + initial Timeline appear well within 3 s (the renderer only
 * virtual-scrolls the visible rows, FR-026). We budget < 2 s for the data work, leaving head-
 * room for IPC + first paint.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { buildSessionSnapshot } from '../../electron/log/openSession';

const N = 30_000;
let dir: string;
let file: string;

function generate(n: number): string {
  const lines: string[] = [];
  for (let i = 0; i < n; i++) {
    const mod = i % 5;
    if (mod === 0) {
      lines.push(
        JSON.stringify({
          uuid: `u${i}`,
          parentUuid: null,
          type: 'user',
          timestamp: '2026-06-08T10:00:00.000Z',
          message: { role: 'user', content: [{ type: 'text', text: `question ${i}` }] },
        }),
      );
    } else if (mod === 1) {
      lines.push(
        JSON.stringify({
          uuid: `a${i}`,
          parentUuid: `u${i - 1}`,
          type: 'assistant',
          attributionSkill: 'grill-with-docs',
          timestamp: '2026-06-08T10:00:00.000Z',
          message: {
            role: 'assistant',
            content: [
              { type: 'thinking', thinking: `reasoning ${i}` },
              { type: 'text', text: `answer ${i}` },
            ],
          },
        }),
      );
    } else if (mod === 2) {
      lines.push(
        JSON.stringify({
          uuid: `t${i}`,
          parentUuid: `a${i - 1}`,
          type: 'assistant',
          timestamp: '2026-06-08T10:00:00.000Z',
          message: {
            role: 'assistant',
            content: [
              { type: 'tool_use', id: `tu${i}`, name: 'Bash', input: { command: `echo ${i}` } },
            ],
          },
        }),
      );
    } else if (mod === 3) {
      lines.push(
        JSON.stringify({
          uuid: `r${i}`,
          parentUuid: `t${i - 1}`,
          type: 'user',
          timestamp: '2026-06-08T10:00:00.000Z',
          message: {
            role: 'user',
            content: [{ type: 'tool_result', tool_use_id: `tu${i - 1}`, content: `out ${i}` }],
          },
        }),
      );
    } else {
      lines.push(
        JSON.stringify({
          uuid: `h${i}`,
          parentUuid: null,
          type: 'attachment',
          timestamp: '2026-06-08T10:00:00.000Z',
          attachment: {
            type: 'hook_success',
            hookName: 'fmt',
            hookEvent: 'PostToolUse',
            toolUseID: `tu${i}`,
          },
        }),
      );
    }
  }
  return lines.join('\n') + '\n';
}

describe(`performance: ${N}-entry session (SC-004, FR-026)`, () => {
  beforeAllSetup();
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  function beforeAllSetup(): void {
    dir = mkdtempSync(join(tmpdir(), 'clv-perf-'));
    file = join(dir, 'big.jsonl');
    writeFileSync(file, generate(N));
  }

  it('builds the snapshot (parse + classify + summary) under 2 s', () => {
    const t0 = performance.now();
    const snap = buildSessionSnapshot(file);
    const ms = performance.now() - t0;
    // eslint-disable-next-line no-console
    console.log(
      `[perf] ${N} entries → ${snap.items.length} items in ${ms.toFixed(0)}ms (skipped ${snap.skippedLines})`,
    );
    expect(snap.skippedLines).toBe(0);
    expect(snap.items.length).toBeGreaterThan(N / 2);
    expect(ms).toBeLessThan(2000);
  });
});
