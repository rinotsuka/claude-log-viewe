/**
 * Entry/Injection → Firing + TimelineItem classification (data-model.md §B; FR-010..016).
 *
 * Top-level Timeline Items are the things that fired/ran — Skills (via attribution turns),
 * Agents, Injections, tool calls — with ordinary user/assistant turns interleaved in
 * chronological position (CONTEXT.md "Firing Timeline"). List-type Injections expand to one
 * child row per listed item (FR-014). Pure + Electron-free so it runs under Vitest; the
 * filesystem-aware enrichment (spillover detection) is injected via {@link BuildContext}.
 */
import type {
  ContentBlock,
  Entry,
  Firing,
  HookStatus,
  Injection,
  RenderBlock,
  TextBlock,
  ThinkingBlock,
  TimelineContent,
  TimelineItem,
  ToolResultBlock,
  ToolUseBlock,
} from '@shared/types';

/** Deterministic, content-derived Timeline Item ids (shared with summary.ts for jump-to). */
export const itemId = {
  turn: (entryUuid: string) => `turn:${entryUuid}`,
  tool: (toolUseId: string) => `tool:${toolUseId}`,
  agent: (toolUseId: string) => `agent:${toolUseId}`,
  skill: (toolUseId: string) => `skill:${toolUseId}`,
  injection: (entryUuid: string) => `inj:${entryUuid}`,
  hook: (entryUuid: string) => `hook:${entryUuid}`,
};

const HOOK_STATUS: Record<string, HookStatus> = {
  hook_success: 'success',
  hook_non_blocking_error: 'non_blocking_error',
  hook_blocking_error: 'blocking_error',
};

const LIST_INJECTION_TYPES = new Set([
  'skill_listing',
  'agent_listing_delta',
  'mcp_instructions_delta',
  'deferred_tools_delta',
]);

export interface BuildContext {
  /** tool_use ids known to have a `tool-results/<id>.txt` spillover file (US2/T037). */
  spilloverIds?: ReadonlySet<string>;
}

/* -------------------------------------------------------------------------- *
 * Firing classification (T022) — Entry/Injection → Firing kind (+ hook status)
 * -------------------------------------------------------------------------- */

function blocks(entry: Entry): ContentBlock[] {
  const c = entry.message?.content;
  return Array.isArray(c) ? c : [];
}

function toolKind(name: string): 'agent' | 'skill' | 'tool' {
  if (name === 'Agent') return 'agent';
  if (name === 'Skill') return 'skill';
  return 'tool';
}

/** Map entries/injections into Firings (data-model.md §B; FR-011, FR-016). */
export function classifyFirings(entries: Entry[]): Firing[] {
  const firings: Firing[] = [];
  for (const entry of entries) {
    if (entry.type === 'assistant') {
      if (entry.attributionSkill) {
        firings.push({ kind: 'skill', sourceEntryUuid: entry.uuid, label: entry.attributionSkill });
      }
      for (const b of blocks(entry)) {
        if (b.type !== 'tool_use') continue;
        const tu = b as ToolUseBlock;
        const kind = toolKind(tu.name);
        firings.push({
          kind,
          sourceEntryUuid: entry.uuid,
          label: kind === 'agent' ? String(tu.input?.['subagent_type'] ?? 'agent') : tu.name,
        });
      }
    } else if (entry.type === 'attachment' && entry.attachment) {
      const inj = entry.attachment;
      const status = HOOK_STATUS[inj.type];
      if (status) {
        firings.push({ kind: 'hook', sourceEntryUuid: entry.uuid, label: hookLabel(inj), status });
      } else {
        firings.push({ kind: 'instruction', sourceEntryUuid: entry.uuid, label: inj.type });
      }
    }
  }
  return firings;
}

/* -------------------------------------------------------------------------- *
 * Timeline building (T024) — the accordion units
 * -------------------------------------------------------------------------- */

/** Pre-scan all tool_result blocks so a tool_use can render its result inline. */
function indexToolResults(entries: Entry[]): Map<string, ToolResultBlock> {
  const map = new Map<string, ToolResultBlock>();
  for (const entry of entries) {
    if (entry.type !== 'user') continue;
    for (const b of blocks(entry)) {
      if (b.type === 'tool_result') {
        const tr = b as ToolResultBlock;
        if (tr.tool_use_id) map.set(tr.tool_use_id, tr);
      }
    }
  }
  return map;
}

function resultText(tr: ToolResultBlock | undefined): string {
  if (!tr) return '';
  if (typeof tr.content === 'string') return tr.content;
  try {
    return JSON.stringify(tr.content);
  } catch {
    return String(tr.content);
  }
}

/** Items listed by a list-type Injection (FR-014). */
export function listInjectionItems(inj: Injection): string[] {
  const i = inj as Record<string, unknown>;
  switch (inj.type) {
    case 'skill_listing':
      return Array.isArray(i['names']) ? (i['names'] as string[]) : [];
    case 'agent_listing_delta':
      return Array.isArray(i['addedTypes']) ? (i['addedTypes'] as string[]) : [];
    case 'mcp_instructions_delta':
    case 'deferred_tools_delta':
      return Array.isArray(i['addedNames']) ? (i['addedNames'] as string[]) : [];
    default:
      return [];
  }
}

function hookLabel(inj: Injection): string {
  const h = inj as Record<string, unknown>;
  return String(h['hookName'] ?? inj.type);
}

function turnBlocks(entry: Entry): RenderBlock[] {
  const out: RenderBlock[] = [];
  for (const b of blocks(entry)) {
    if (b.type === 'text') {
      const text = (b as TextBlock).text;
      if (typeof text === 'string' && text.trim()) out.push({ kind: 'text', text });
    } else if (b.type === 'thinking') {
      const text = (b as ThinkingBlock).thinking;
      if (typeof text === 'string' && text.trim()) out.push({ kind: 'thinking', text });
    }
  }
  return out;
}

function snippet(text: string, max = 80): string {
  const t = text.replace(/\s+/g, ' ').trim();
  return t.length > max ? t.slice(0, max - 1) + '…' : t;
}

function lower(...parts: (string | undefined)[]): string {
  return parts.filter(Boolean).join(' ').toLowerCase();
}

/**
 * Build the chronological list of top-level Timeline Items (FR-010, FR-012, FR-015).
 * Tool results are resolved inline; spillover + agent-transcript content stays lazy.
 */
export function buildTimeline(entries: Entry[], ctx: BuildContext = {}): TimelineItem[] {
  const results = indexToolResults(entries);
  const spill = ctx.spilloverIds ?? new Set<string>();
  const items: TimelineItem[] = [];
  let order = 0;

  const push = (item: Omit<TimelineItem, 'order'>): void => {
    items.push({ ...item, order: order++ });
  };

  for (const entry of entries) {
    const ts = entry.timestamp ?? null;

    if (entry.type === 'user') {
      const tb = turnBlocks(entry);
      if (tb.length === 0) continue; // tool_result-only user entries are consumed by tools
      const text = tb.map((b) => b.text).join('\n');
      push({
        id: itemId.turn(entry.uuid),
        firingKind: 'conversation',
        headline: `You: ${snippet(text)}`,
        sourceEntryUuid: entry.uuid,
        timestamp: ts,
        expandable: true,
        expanded: false,
        content: { kind: 'conversation', role: 'user', blocks: tb },
        searchText: lower(text),
      });
      continue;
    }

    if (entry.type === 'assistant') {
      const tb = turnBlocks(entry);
      if (tb.length > 0) {
        const text = tb.map((b) => b.text).join('\n');
        push({
          id: itemId.turn(entry.uuid),
          firingKind: 'conversation',
          headline: `${entry.attributionSkill ? entry.attributionSkill + ' · ' : ''}Assistant: ${snippet(text)}`,
          sourceEntryUuid: entry.uuid,
          timestamp: ts,
          expandable: true,
          expanded: false,
          content: {
            kind: 'conversation',
            role: 'assistant',
            skill: entry.attributionSkill,
            blocks: tb,
          },
          searchText: lower(text, entry.attributionSkill),
        });
      }
      for (const b of blocks(entry)) {
        if (b.type !== 'tool_use') continue;
        const tu = b as ToolUseBlock;
        const kind = toolKind(tu.name);
        if (kind === 'agent') {
          const tr = results.get(tu.id);
          const agentId = tr?.agentId ?? '';
          const subagentType = String(tu.input?.['subagent_type'] ?? 'agent');
          const description = String(tu.input?.['description'] ?? '');
          const prompt = String(tu.input?.['prompt'] ?? '');
          const content: TimelineContent = {
            kind: 'agent',
            subagentType,
            description,
            prompt,
            status: tr ? (tr.is_error ? 'error' : 'ok') : undefined,
            agentId,
          };
          push({
            id: itemId.agent(tu.id),
            firingKind: 'agent',
            headline: `Agent ▸ ${subagentType}${description ? ' — ' + snippet(description, 50) : ''}`,
            sourceEntryUuid: entry.uuid,
            timestamp: ts,
            expandable: true,
            expanded: false,
            content,
            lazy: agentId ? { kind: 'agentTranscript', agentId } : undefined,
            searchText: lower(subagentType, description, prompt),
          });
        } else if (kind === 'skill') {
          const skillName = String(tu.input?.['name'] ?? tu.input?.['skill'] ?? tu.name);
          push({
            id: itemId.skill(tu.id),
            firingKind: 'skill',
            headline: `Skill ▸ ${skillName}`,
            sourceEntryUuid: entry.uuid,
            timestamp: ts,
            expandable: true,
            expanded: false,
            content: { kind: 'skill', skillName, input: tu.input },
            searchText: lower(skillName, JSON.stringify(tu.input)),
          });
        } else {
          const tr = results.get(tu.id);
          const spilled = (tr?.externalized ?? false) || spill.has(tu.id);
          const result = tr
            ? { text: spilled ? '' : resultText(tr), isError: Boolean(tr.is_error), spilled }
            : null;
          push({
            id: itemId.tool(tu.id),
            firingKind: 'tool',
            headline: `${tu.name}${firstArg(tu) ? ' · ' + snippet(firstArg(tu), 50) : ''}`,
            sourceEntryUuid: entry.uuid,
            timestamp: ts,
            expandable: true,
            expanded: false,
            content: { kind: 'tool', name: tu.name, input: tu.input, result },
            lazy: spilled ? { kind: 'spillover', toolUseId: tu.id } : undefined,
            searchText: lower(tu.name, JSON.stringify(tu.input), result?.text),
          });
        }
      }
      continue;
    }

    if (entry.type === 'attachment' && entry.attachment) {
      const inj = entry.attachment;
      const status = HOOK_STATUS[inj.type];
      if (status) {
        const h = inj as Record<string, unknown>;
        push({
          id: itemId.hook(entry.uuid),
          firingKind: 'hook',
          headline: `Hook ${status === 'success' ? '✓' : '✗'} ${hookLabel(inj)}${h['hookEvent'] ? ' (' + h['hookEvent'] + ')' : ''}`,
          sourceEntryUuid: entry.uuid,
          timestamp: ts,
          expandable: true,
          expanded: false,
          status,
          content: {
            kind: 'hook',
            hookName: String(h['hookName'] ?? inj.type),
            hookEvent: String(h['hookEvent'] ?? ''),
            status,
            stdout: typeof h['stdout'] === 'string' ? (h['stdout'] as string) : undefined,
            stderr: typeof h['stderr'] === 'string' ? (h['stderr'] as string) : undefined,
            content: typeof h['content'] === 'string' ? (h['content'] as string) : undefined,
          },
          searchText: lower(
            hookLabel(inj),
            String(h['hookEvent'] ?? ''),
            String(h['stdout'] ?? ''),
          ),
        });
      } else {
        const listItems = LIST_INJECTION_TYPES.has(inj.type) ? listInjectionItems(inj) : [];
        const baseId = itemId.injection(entry.uuid);
        const children: TimelineItem[] | undefined = listItems.length
          ? listItems.map((name, idx) => ({
              id: `${baseId}/${idx}`,
              order: idx,
              firingKind: 'instruction' as const,
              headline: name,
              sourceEntryUuid: entry.uuid,
              timestamp: ts,
              expandable: false,
              expanded: false,
              content: { kind: 'instruction' as const, injectionType: inj.type, content: name },
              searchText: lower(name),
            }))
          : undefined;
        push({
          id: baseId,
          firingKind: 'instruction',
          headline: injectionHeadline(inj, listItems.length),
          sourceEntryUuid: entry.uuid,
          timestamp: ts,
          expandable: true,
          expanded: false,
          content: { kind: 'instruction', injectionType: inj.type, content: injectionContent(inj) },
          children,
          searchText: lower(inj.type, injectionContent(inj), listItems.join(' ')),
        });
      }
    }
    // ai-title / last-prompt / file-history-snapshot / queue-operation / other → not shown
  }

  return items;
}

function firstArg(tu: ToolUseBlock): string {
  const input = tu.input ?? {};
  for (const key of ['command', 'file_path', 'path', 'query', 'pattern', 'url', 'description']) {
    const v = (input as Record<string, unknown>)[key];
    if (typeof v === 'string' && v) return v;
  }
  return '';
}

function injectionContent(inj: Injection): string {
  const i = inj as Record<string, unknown>;
  if (typeof i['content'] === 'string') return i['content'] as string;
  if (typeof i['displayPath'] === 'string') return i['displayPath'] as string;
  return '';
}

function injectionHeadline(inj: Injection, listCount: number): string {
  switch (inj.type) {
    case 'skill_listing':
      return `Skill listing (${(inj as Record<string, unknown>)['skillCount'] ?? listCount} skills)`;
    case 'agent_listing_delta':
      return `Agent listing (${listCount})`;
    case 'mcp_instructions_delta':
      return `MCP instructions (${listCount})`;
    case 'deferred_tools_delta':
      return `Deferred tools (${listCount})`;
    case 'nested_memory':
      return `Injected instructions: ${(inj as Record<string, unknown>)['displayPath'] ?? 'CLAUDE.md'}`;
    default:
      return `Injection: ${inj.type}`;
  }
}
