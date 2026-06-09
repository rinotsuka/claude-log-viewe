/**
 * Lazy readers for a Session's companion directory (FR-025): subagent transcripts
 * (`subagents/agent-<agentId>.jsonl`) and spilled tool results (`tool-results/<id>.txt`).
 * Everything is resilient to an absent companion directory or missing file — callers get
 * `null` and surface "unavailable" rather than crashing (edge cases, SC-008).
 */
import fs from 'node:fs';
import path from 'node:path';
import type { Entry } from '@shared/types';
import { parseJsonl } from './parser';
import { isSafeId } from './sessions';

/** Read + parse a subagent transcript; null if the dir/file is absent (FR-017 edge case). */
export function readAgentTranscript(companionDir: string | null, agentId: string): Entry[] | null {
  if (!companionDir || !isSafeId(agentId)) return null;
  const file = path.join(companionDir, 'subagents', `agent-${agentId}.jsonl`);
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    return null;
  }
  return parseJsonl(text).entries;
}

/** Read a spilled tool result's text; null if the dir/file is absent. */
export function readToolResultSpillover(
  companionDir: string | null,
  toolUseId: string,
): string | null {
  if (!companionDir || !isSafeId(toolUseId)) return null;
  const file = path.join(companionDir, 'tool-results', `${toolUseId}.txt`);
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return null;
  }
}
