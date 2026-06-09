/**
 * Aggregate Firings/Items into the Session Summary (FR-006..009). Each summary item
 * carries the `firstItemId` of its first Timeline occurrence so a click jumps there in a
 * single action (FR-009, SC-002). Pure + Electron-free (tested under Vitest).
 */
import type { Entry, SessionSummary, SummaryPatch, TimelineItem } from '@shared/types';

/** Map each Entry uuid → the id of its first top-level Timeline Item (for jump-to). */
function firstItemByEntry(items: TimelineItem[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const item of items) {
    if (!map.has(item.sourceEntryUuid)) map.set(item.sourceEntryUuid, item.id);
  }
  return map;
}

export function buildSummary(entries: Entry[], items: TimelineItem[]): SessionSummary {
  const firstItem = firstItemByEntry(items);

  // --- Skills: turn counts via attributionSkill (FR-007, FR-016) -------------
  const skillOrder: string[] = [];
  const skillCount = new Map<string, number>();
  const skillFirstEntry = new Map<string, string>();
  for (const entry of entries) {
    if (entry.type !== 'assistant' || !entry.attributionSkill) continue;
    const name = entry.attributionSkill;
    if (!skillCount.has(name)) {
      skillCount.set(name, 0);
      skillFirstEntry.set(name, entry.uuid);
      skillOrder.push(name);
    }
    skillCount.set(name, (skillCount.get(name) ?? 0) + 1);
  }
  const skills = skillOrder.map((name) => ({
    name,
    turnCount: skillCount.get(name) ?? 0,
    firstItemId: firstItem.get(skillFirstEntry.get(name) ?? '') ?? '',
  }));

  // --- Agents / Tools / Instructions / Hooks: from the built items -----------
  const agentRuns: SessionSummary['agents']['runs'] = [];
  const byName: Record<string, number> = {};
  let toolTotal = 0;
  let toolFirstItemId: string | undefined;
  const byKind: Record<string, number> = {};
  let instrFirstItemId: string | undefined;
  let hookSuccess = 0;
  let hookError = 0;
  let firstErrorItemId: string | undefined;

  for (const item of items) {
    const c = item.content;
    if (c.kind === 'agent') {
      agentRuns.push({
        agentId: c.agentId,
        subagentType: c.subagentType,
        description: c.description,
        firstItemId: item.id,
      });
    } else if (c.kind === 'tool') {
      toolTotal += 1;
      byName[c.name] = (byName[c.name] ?? 0) + 1;
      if (!toolFirstItemId) toolFirstItemId = item.id;
    } else if (c.kind === 'instruction') {
      byKind[c.injectionType] = (byKind[c.injectionType] ?? 0) + 1;
      if (!instrFirstItemId) instrFirstItemId = item.id;
    } else if (c.kind === 'hook') {
      if (c.status === 'success') {
        hookSuccess += 1;
      } else {
        hookError += 1;
        if (!firstErrorItemId) firstErrorItemId = item.id;
      }
    }
  }

  return {
    skills,
    agents: { count: agentRuns.length, runs: agentRuns },
    toolCalls: { total: toolTotal, byName, firstItemId: toolFirstItemId },
    instructions: { byKind, firstItemId: instrFirstItemId },
    hooks: { successCount: hookSuccess, errorCount: hookError, firstErrorItemId },
  };
}

/**
 * Build an incremental Summary patch for a tail delta (FR-018). `newItems` are the items
 * parsed from newly-appended bytes; `newEntries` the entries behind them (for skill turns).
 */
export function buildSummaryPatch(newEntries: Entry[], newItems: TimelineItem[]): SummaryPatch {
  const sub = buildSummary(newEntries, newItems);
  return {
    skills: sub.skills.map((s) => ({
      name: s.name,
      turnCountDelta: s.turnCount,
      firstItemId: s.firstItemId,
    })),
    agentRuns: sub.agents.runs,
    toolCalls: {
      totalDelta: sub.toolCalls.total,
      byNameDelta: sub.toolCalls.byName,
      firstItemId: sub.toolCalls.firstItemId,
    },
    instructions: {
      byKindDelta: sub.instructions.byKind,
      firstItemId: sub.instructions.firstItemId,
    },
    hooks: {
      successDelta: sub.hooks.successCount,
      errorDelta: sub.hooks.errorCount,
      firstErrorItemId: sub.hooks.firstErrorItemId,
    },
  };
}
