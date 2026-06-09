/**
 * Agent Run reconstruction (FR-017, D11): join the main-log `Agent` tool_use to its
 * Subagent Transcript via `agentId` and parse that transcript into Timeline Items on
 * demand. The transcript uses the same Entry schema as the main log, so it runs through the
 * same builder. A missing transcript yields `null` → "transcript unavailable" (edge case).
 */
import type { TimelineItem } from '@shared/types';
import { buildTimeline } from './classify';
import { readAgentTranscript } from './companion';

/** Build the subagent transcript's Timeline Items, or null if the transcript is absent. */
export function loadAgentRunItems(
  companionDir: string | null,
  agentId: string,
): TimelineItem[] | null {
  const entries = readAgentTranscript(companionDir, agentId);
  if (!entries) return null;
  return buildTimeline(entries);
}
