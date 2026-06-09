import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseJsonl } from '../../electron/log/parser';
import {
  buildTimeline,
  classifyFirings,
  itemId,
  listInjectionItems,
} from '../../electron/log/classify';
import { RICH_SESSION } from '../fixtures/paths';

const entries = parseJsonl(readFileSync(RICH_SESSION, 'utf8')).entries;
const byKind = (k: string) => classifyFirings(entries).filter((f) => f.kind === k);

describe('classifyFirings (Entry/Injection → Firing kind)', () => {
  it('counts skill firings per attribution turn', () => {
    const skills = byKind('skill');
    expect(skills.map((f) => f.label)).toEqual([
      'grill-with-docs',
      'grill-with-docs',
      'code-review',
    ]);
  });

  it('classifies Agent tool_use as agent, plain tools as tool', () => {
    expect(byKind('agent').map((f) => f.label)).toEqual(['Explore', 'Plan']);
    expect(byKind('tool').map((f) => f.label)).toEqual(['Bash', 'Read']);
  });

  it('classifies injections, mapping hook kinds to a status', () => {
    expect(byKind('instruction').map((f) => f.label)).toEqual(['skill_listing', 'nested_memory']);
    const hooks = byKind('hook');
    expect(hooks.map((f) => f.status)).toEqual(['success', 'blocking_error']);
  });
});

describe('buildTimeline (accordion units)', () => {
  const items = buildTimeline(entries);

  it('produces top-level items in chronological order with deterministic ids', () => {
    expect(items.map((i) => i.id)).toEqual([
      itemId.turn('u1'),
      itemId.injection('inj-skills'),
      itemId.injection('inj-mem'),
      itemId.turn('s1'),
      itemId.turn('s2'),
      itemId.tool('tu-bash-1'),
      itemId.hook('hook-ok'),
      itemId.agent('tu-agent-1'),
      itemId.tool('tu-spill-1'),
      itemId.turn('s5'),
      itemId.agent('tu-agent-2'),
      itemId.hook('hook-err'),
    ]);
    expect(items.every((i, n) => i.order === n)).toBe(true);
    expect(items.every((i) => i.expanded === false)).toBe(true); // FR-015
  });

  it('expands list-type injections to one child row per listed item (FR-014)', () => {
    const skillListing = items.find((i) => i.id === itemId.injection('inj-skills'))!;
    expect(skillListing.children?.map((c) => c.headline)).toEqual([
      'grill-with-docs',
      'code-review',
    ]);
    expect(listInjectionItems({ type: 'skill_listing', names: ['a', 'b'], skillCount: 2 })).toEqual(
      ['a', 'b'],
    );
  });

  it('marks agent transcripts and spilled tool results as lazy (FR-025)', () => {
    const agent1 = items.find((i) => i.id === itemId.agent('tu-agent-1'))!;
    expect(agent1.lazy).toEqual({ kind: 'agentTranscript', agentId: 'aaaa1111' });
    const spill = items.find((i) => i.id === itemId.tool('tu-spill-1'))!;
    expect(spill.lazy).toEqual({ kind: 'spillover', toolUseId: 'tu-spill-1' });
    if (spill.content.kind === 'tool') expect(spill.content.result?.spilled).toBe(true);
  });

  it('resolves a plain tool result inline', () => {
    const bash = items.find((i) => i.id === itemId.tool('tu-bash-1'))!;
    if (bash.content.kind === 'tool') {
      expect(bash.content.result?.spilled).toBe(false);
      expect(bash.content.result?.text).toContain('login.ts');
    }
  });
});
