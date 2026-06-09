/**
 * Build the `session:open` snapshot: read the whole main log, parse it tolerantly, and
 * derive the Timeline Items + Session Summary (ipc-contract.md `session:open`). Reports the
 * byte `endOffset` of parsed EOF so live tailing (US3) can resume from exactly there, and
 * `skippedLines` counting any unparseable/truncated lines (FR-027, SC-008).
 */
import fs from 'node:fs';
import type { Entry, OpenSessionResult } from '@shared/types';
import { JsonlParser, normalizeEntry } from './parser';
import { buildTimeline, type BuildContext } from './classify';
import { buildSummary } from './summary';

export interface ParsedLog {
  entries: Entry[];
  endOffset: number;
  skippedLines: number;
}

/**
 * Parse a full main-log string. A complete final line lacking a trailing newline is kept;
 * a *truncated* final line is left unconsumed (so the tail re-reads it once completed) and
 * counted as skipped — this is what lets a truncated last line render the rest without a
 * crash and still report `skippedLines ≥ 1` (FR-027).
 */
export function parseFullLog(text: string): ParsedLog {
  const parser = new JsonlParser();
  const { entries, skippedLines } = parser.push(text);
  let skipped = skippedLines;
  let endOffset = Buffer.byteLength(text, 'utf8');

  const pending = parser.pending.trim();
  if (pending.length > 0) {
    try {
      entries.push(normalizeEntry(JSON.parse(pending)));
    } catch {
      skipped += 1;
      endOffset -= Buffer.byteLength(parser.pending, 'utf8');
    }
  }
  return { entries, endOffset, skippedLines: skipped };
}

export function buildSessionSnapshot(
  mainLogPath: string,
  ctx: BuildContext = {},
): OpenSessionResult {
  const text = fs.readFileSync(mainLogPath, 'utf8');
  const { entries, endOffset, skippedLines } = parseFullLog(text);
  const items = buildTimeline(entries, ctx);
  const summary = buildSummary(entries, items);
  return { summary, items, endOffset, skippedLines };
}
