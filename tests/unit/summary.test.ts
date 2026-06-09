import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseJsonl } from '../../electron/log/parser';
import { buildTimeline, itemId } from '../../electron/log/classify';
import { buildSummary } from '../../electron/log/summary';
import { RICH_SESSION } from '../fixtures/paths';

const entries = parseJsonl(readFileSync(RICH_SESSION, 'utf8')).entries;
const items = buildTimeline(entries);
const summary = buildSummary(entries, items);

describe('buildSummary (Firings → Session Summary counts)', () => {
  it('counts skill turns via attributionSkill with jump targets (FR-007, FR-009)', () => {
    expect(summary.skills).toEqual([
      { name: 'grill-with-docs', turnCount: 2, firstItemId: itemId.turn('s1') },
      { name: 'code-review', turnCount: 1, firstItemId: itemId.turn('s5') },
    ]);
  });

  it('counts agent runs and exposes their join keys (FR-017)', () => {
    expect(summary.agents.count).toBe(2);
    expect(summary.agents.runs.map((r) => r.agentId)).toEqual(['aaaa1111', 'bbbb2222']);
    expect(summary.agents.runs.map((r) => r.subagentType)).toEqual(['Explore', 'Plan']);
    expect(summary.agents.runs[0].firstItemId).toBe(itemId.agent('tu-agent-1'));
  });

  it('counts tool calls by name, excluding Agent/Skill invocations', () => {
    expect(summary.toolCalls.total).toBe(2);
    expect(summary.toolCalls.byName).toEqual({ Bash: 1, Read: 1 });
    expect(summary.toolCalls.firstItemId).toBe(itemId.tool('tu-bash-1'));
  });

  it('counts injected instruction kinds', () => {
    expect(summary.instructions.byKind).toEqual({ skill_listing: 1, nested_memory: 1 });
  });

  it('flags hook errors distinctly from successes (FR-008)', () => {
    expect(summary.hooks.successCount).toBe(1);
    expect(summary.hooks.errorCount).toBe(1);
    expect(summary.hooks.firstErrorItemId).toBe(itemId.hook('hook-err'));
  });
});
