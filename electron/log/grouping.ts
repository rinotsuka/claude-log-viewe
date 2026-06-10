/**
 * Real-user-prompt extraction + roundtrip tagging (003, research D3/D4/D5/D6/D10).
 *
 * A "real" user prompt is the user-initiated start of a roundtrip — plain text, a slash
 * command, or an image-only message. The harness's synthetic `user` entries (those carrying
 * only `tool_result` blocks) and subagent-transcript users are NOT boundaries. Detecting
 * this needs Entry-level information the flat Timeline leaves behind (an image-only/slash
 * prompt produces no leaf at all), so it lives in the main process beside `classify.ts`,
 * pure and Electron-free for Vitest (plan.md Structure Decision, ADR 0001).
 */
import type {
  ContentBlock,
  Entry,
  FiringCounts,
  PromptNavItem,
  TextBlock,
  TimelineItem,
} from '@shared/types';
import { PREAMBLE_PROMPT_UUID } from '@shared/types';
import { classifyFirings } from './classify';

function contentBlocks(entry: Entry): ContentBlock[] {
  const c = entry.message?.content;
  return Array.isArray(c) ? c : [];
}

/**
 * True iff `entry` is a user-initiated roundtrip boundary (research D3/D4): a `user` entry
 * whose content has at least one non-`tool_result` block (text / image / slash / other).
 * Excludes tool_result-only synthetic users and subagent-transcript (sidechain) users.
 */
export function isRealUserPrompt(entry: Entry): boolean {
  if (entry.type !== 'user' || entry.isSidechain) return false;
  const c = entry.message?.content;
  if (typeof c === 'string') return c.trim().length > 0;
  if (!Array.isArray(c)) return false;
  return c.some((b) => b.type !== 'tool_result');
}

/** Does this entry contribute any shown Timeline content (drives preamble detection)? */
function producesShownContent(entry: Entry): boolean {
  if (entry.type === 'attachment') return Boolean(entry.attachment);
  if (entry.type === 'assistant') return contentBlocks(entry).length > 0;
  if (entry.type === 'user') return isRealUserPrompt(entry);
  return false;
}

function snippet(text: string, max = 80): string {
  const t = text.replace(/\s+/g, ' ').trim();
  return t.length > max ? t.slice(0, max - 1) + '…' : t;
}

/** Child-heading summary for a prompt: leading text, else a kind label (image-only/slash). */
function promptSummary(entry: Entry): string {
  const c = entry.message?.content;
  if (typeof c === 'string') return snippet(c) || '[Prompt]';
  const blocks = Array.isArray(c) ? c : [];
  const text = blocks.find((b): b is TextBlock => b.type === 'text');
  if (text && text.text.trim()) return snippet(text.text);
  const nonResult = blocks.find((b) => b.type !== 'tool_result');
  if (nonResult?.type === 'image') return '[Image input]';
  if (nonResult) return `[${nonResult.type} input]`;
  return '[Prompt]';
}

/** Per-kind firing counts across a roundtrip slice (research D6). */
function countFirings(slice: Entry[]): FiringCounts {
  const counts: FiringCounts = { skill: 0, agent: 0, tool: 0, instruction: 0, hook: 0 };
  for (const f of classifyFirings(slice)) {
    if (f.kind in counts) counts[f.kind as keyof FiringCounts] += 1;
  }
  return counts;
}

/** Collect each real prompt as a nav item, numbering them from `startOrder` (no preamble). */
function collectRealPrompts(entries: Entry[], startOrder: number): PromptNavItem[] {
  const boundaries: number[] = [];
  for (let i = 0; i < entries.length; i += 1) {
    if (isRealUserPrompt(entries[i])) boundaries.push(i);
  }
  return boundaries.map((start, b) => {
    const end = b + 1 < boundaries.length ? boundaries[b + 1] : entries.length;
    const entry = entries[start];
    return {
      uuid: entry.uuid,
      summary: promptSummary(entry),
      order: startOrder + b,
      firingSummary: countFirings(entries.slice(start, end)),
    };
  });
}

/**
 * Collect a session's real prompts in chronological order (research D5/D6). When init
 * content precedes the first real prompt, a leading `isPreamble` child is prepended
 * (research D10). `order` is the 0-based position in the returned list (preamble included).
 * A session with no real prompt yields `[]` or just the preamble child — never a crash
 * (FR-012).
 */
export function extractPrompts(entries: Entry[]): PromptNavItem[] {
  const items: PromptNavItem[] = [];
  let order = 0;

  const firstRealIdx = entries.findIndex(isRealUserPrompt);
  const preambleEnd = firstRealIdx === -1 ? entries.length : firstRealIdx;
  const preambleSlice = entries.slice(0, preambleEnd);
  if (preambleSlice.some(producesShownContent)) {
    items.push({
      uuid: PREAMBLE_PROMPT_UUID,
      summary: 'Session start (preamble)',
      order: order++,
      firingSummary: countFirings(preambleSlice),
      isPreamble: true,
    });
  }
  items.push(...collectRealPrompts(entries, order));
  return items;
}

/**
 * The real prompts that appear in a tail delta's appended `entries` (003, research D9).
 * No preamble (that only exists at session start); `order` continues from `startOrder` =
 * the count of prompts already known for the session.
 */
export function extractNewPrompts(entries: Entry[], startOrder = 0): PromptNavItem[] {
  return collectRealPrompts(entries, startOrder);
}

/**
 * Tag each Timeline Item with the originating-prompt uuid of its roundtrip (research D5).
 * Items before the first real prompt carry the `"preamble"` sentinel. For tail deltas pass
 * `initialPromptUuid` = the session's current roundtrip so items continuing a prompt that
 * started in an earlier delta are tagged correctly. The leaf order, ids, content and
 * `summary.firstItemId` are all unchanged — this only adds `promptUuid` so the renderer can
 * scope the Timeline by a client-side filter.
 */
export function assignPromptUuids(
  entries: Entry[],
  items: TimelineItem[],
  initialPromptUuid: string = PREAMBLE_PROMPT_UUID,
): TimelineItem[] {
  const promptByEntry = new Map<string, string>();
  let current = initialPromptUuid;
  for (const entry of entries) {
    if (isRealUserPrompt(entry)) current = entry.uuid;
    promptByEntry.set(entry.uuid, current);
  }
  const tag = (item: TimelineItem): TimelineItem => ({
    ...item,
    promptUuid: promptByEntry.get(item.sourceEntryUuid) ?? PREAMBLE_PROMPT_UUID,
    children: item.children?.map(tag),
  });
  return items.map(tag);
}
