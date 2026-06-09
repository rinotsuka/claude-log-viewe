import { describe, expect, it } from 'vitest';
import { loadAgentRunItems } from '../../electron/log/agentRun';
import { readAgentTranscript } from '../../electron/log/companion';
import { RICH_COMPANION } from '../fixtures/paths';

describe('Agent Run join via agentId (FR-017, D11)', () => {
  it('joins an Agent tool_use to its subagents/agent-<id>.jsonl transcript', () => {
    const entries = readAgentTranscript(RICH_COMPANION, 'aaaa1111');
    expect(entries).not.toBeNull();
    expect(entries!.length).toBeGreaterThan(0);
    const items = loadAgentRunItems(RICH_COMPANION, 'aaaa1111');
    expect(items).not.toBeNull();
    expect(items!.length).toBeGreaterThan(0);
    // The transcript's assistant turn is rendered as a conversation item.
    expect(items!.some((i) => i.content.kind === 'conversation')).toBe(true);
  });

  it('returns null for a missing transcript (missing-transcript edge case)', () => {
    expect(readAgentTranscript(RICH_COMPANION, 'bbbb2222')).toBeNull();
    expect(loadAgentRunItems(RICH_COMPANION, 'bbbb2222')).toBeNull();
  });

  it('returns null when there is no companion directory', () => {
    expect(loadAgentRunItems(null, 'aaaa1111')).toBeNull();
  });

  it('rejects unsafe agent ids (path-traversal guard)', () => {
    expect(readAgentTranscript(RICH_COMPANION, '../../etc/passwd')).toBeNull();
  });
});
