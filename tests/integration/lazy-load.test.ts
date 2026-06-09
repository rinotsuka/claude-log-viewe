import { describe, expect, it } from 'vitest';
import { loadAgentRunItems } from '../../electron/log/agentRun';
import { readToolResultSpillover } from '../../electron/log/companion';
import { buildSessionSnapshot } from '../../electron/log/openSession';
import { PLAIN_SESSION, RICH_COMPANION } from '../fixtures/paths';

// These exercise the functions behind the agentRun:load / toolResult:load handlers
// (ipc-contract.md checklist) without spinning up Electron IPC.

describe('agentRun:load', () => {
  it('returns transcript Items for a present agentId, found:false when absent', () => {
    expect(loadAgentRunItems(RICH_COMPANION, 'aaaa1111')).not.toBeNull(); // found:true
    expect(loadAgentRunItems(RICH_COMPANION, 'bbbb2222')).toBeNull(); // found:false
  });
});

describe('toolResult:load', () => {
  it('returns spilled text when present, found:false when absent', () => {
    const text = readToolResultSpillover(RICH_COMPANION, 'tu-spill-1');
    expect(text).toContain('getSession');
    expect(readToolResultSpillover(RICH_COMPANION, 'does-not-exist')).toBeNull();
  });
});

describe('a session with no companion directory', () => {
  it('still opens, and lazy loads resolve to unavailable', () => {
    const snap = buildSessionSnapshot(PLAIN_SESSION);
    expect(snap.items.length).toBeGreaterThan(0);
    expect(loadAgentRunItems(null, 'whatever')).toBeNull();
    expect(readToolResultSpillover(null, 'whatever')).toBeNull();
  });
});
