/**
 * Full-text search over already-loaded main-log text (FR-024). Subagent transcripts are
 * out of scope for v1 — they are not part of the loaded `items` until expanded, so they are
 * naturally excluded. Each Timeline Item carries a pre-lowercased `searchText`; we return
 * ordered `{ itemId, offset }` matches so the timeline can highlight + jump to each.
 */
import type { TimelineItem } from '@shared/types';

export interface SearchMatch {
  itemId: string;
  /** Character offset of the match within the item's searchText. */
  offset: number;
}

function* walk(items: TimelineItem[]): Generator<TimelineItem> {
  for (const item of items) {
    yield item;
    if (item.children?.length) yield* walk(item.children);
  }
}

/** Ordered matches (chronological by item, then by offset) for `query` in loaded text. */
export function searchItems(items: TimelineItem[], query: string): SearchMatch[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const matches: SearchMatch[] = [];
  for (const item of walk(items)) {
    const hay = item.searchText ?? '';
    let idx = hay.indexOf(q);
    while (idx >= 0) {
      matches.push({ itemId: item.id, offset: idx });
      idx = hay.indexOf(q, idx + q.length);
    }
  }
  return matches;
}
