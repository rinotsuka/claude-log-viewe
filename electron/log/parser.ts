/**
 * JSONL parsing with partial-line tolerance (D7, FR-027).
 *
 * Splits incoming text on newlines, `JSON.parse`s each *complete* line into an Entry,
 * and **buffers any incomplete trailing line** until its newline arrives. A line that
 * fails to parse is skipped and counted — the parser never throws. This is the single
 * correctness-critical primitive behind both initial load and live tailing, so it is
 * pure and Electron-free (plan.md Structure Decision).
 */
import type { Entry, EntryType } from '@shared/types';

export interface ParseChunkResult {
  entries: Entry[];
  /** Count of non-empty lines that failed to JSON.parse (FR-027). */
  skippedLines: number;
}

const KNOWN_TYPES: ReadonlySet<string> = new Set<EntryType>([
  'user',
  'assistant',
  'attachment',
  'file-history-snapshot',
  'queue-operation',
  'ai-title',
  'last-prompt',
]);

/** Coerce a raw parsed object into an Entry, mapping unknown `type` → `other`. */
export function normalizeEntry(raw: unknown): Entry {
  const o = (raw ?? {}) as Record<string, unknown>;
  const rawType = typeof o.type === 'string' ? o.type : 'other';
  const type = (KNOWN_TYPES.has(rawType) ? rawType : 'other') as EntryType;
  return {
    ...(o as object),
    type,
    uuid: typeof o.uuid === 'string' ? o.uuid : '',
    parentUuid: typeof o.parentUuid === 'string' ? o.parentUuid : null,
  } as Entry;
}

/**
 * Stateful incremental parser. Feed it appended text via {@link push}; it returns the
 * newly-completed Entries and holds any trailing partial line in {@link pending} until
 * the next chunk completes it (the live-tail contract — D6/D7).
 */
export class JsonlParser {
  private buffer = '';

  push(chunk: string): ParseChunkResult {
    this.buffer += chunk;
    const entries: Entry[] = [];
    let skippedLines = 0;

    let nl: number;
    while ((nl = this.buffer.indexOf('\n')) >= 0) {
      const line = this.buffer.slice(0, nl);
      this.buffer = this.buffer.slice(nl + 1);
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        entries.push(normalizeEntry(JSON.parse(trimmed)));
      } catch {
        skippedLines++;
      }
    }
    return { entries, skippedLines };
  }

  /** The not-yet-terminated trailing text (no newline seen yet). */
  get pending(): string {
    return this.buffer;
  }
}

/**
 * Parse a whole main-log string in one shot (used by `session:open`). Unlike the
 * streaming {@link JsonlParser}, this *does* attempt the final newline-less line: if it
 * parses it is kept; if it is a truncated/partial line it is skipped and counted, so a
 * truncated final line yields `skippedLines ≥ 1` without throwing (FR-027, SC-008).
 */
export function parseJsonl(text: string): ParseChunkResult {
  const parser = new JsonlParser();
  const result = parser.push(text);
  const leftover = parser.pending.trim();
  if (leftover) {
    try {
      result.entries.push(normalizeEntry(JSON.parse(leftover)));
    } catch {
      result.skippedLines++;
    }
  }
  return result;
}
