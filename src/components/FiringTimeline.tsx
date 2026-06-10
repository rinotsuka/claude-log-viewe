/**
 * The Firing Timeline (FR-010, FR-026, SC-004): a single virtual-scrolled column of
 * collapsible accordion rows. Only visible rows render (`@tanstack/react-virtual` with
 * dynamic measurement, since rows change height on expand). Exposes an imperative
 * `scrollToItem(id)` used by the Summary chips and search to jump to a row, expanding any
 * collapsed ancestors first (FR-009, SC-002). Per-kind expanded bodies live in `rows/`.
 */
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { FiringKind, TimelineItem } from '@shared/types';
import { ItemRow } from './rows';

export interface TimelineHandle {
  scrollToItem: (id: string) => void;
}

export interface TimelineFilter {
  categories: Record<FiringKind, boolean>;
  hideSuccessfulHooks: boolean;
}

interface Props {
  items: TimelineItem[];
  expanded: Record<string, boolean>;
  filter: TimelineFilter;
  /**
   * Prompt-scope key (003, research D7). `null`/`undefined` = whole session (no scoping).
   * When set, only items whose `promptUuid` matches that roundtrip render — children inherit
   * their parent's `promptUuid`, so top-level scoping carries through.
   */
  scopePromptUuid?: string | null;
  highlightItemId?: string;
  onToggle: (id: string) => void;
  onExpand: (id: string) => void;
}

interface FlatRow {
  item: TimelineItem;
  depth: number;
}

/** Category filtering (FR-022) + successful-hook hiding (FR-023) + prompt scoping (003 D7). */
function isVisible(
  item: TimelineItem,
  filter: TimelineFilter,
  scopePromptUuid?: string | null,
): boolean {
  if (scopePromptUuid != null && item.promptUuid !== scopePromptUuid) return false;
  if (!filter.categories[item.firingKind]) return false;
  if (filter.hideSuccessfulHooks && item.firingKind === 'hook' && item.status === 'success') {
    return false;
  }
  return true;
}

function flatten(
  items: TimelineItem[],
  expanded: Record<string, boolean>,
  filter: TimelineFilter,
  scopePromptUuid?: string | null,
  depth = 0,
  out: FlatRow[] = [],
): FlatRow[] {
  for (const item of items) {
    if (!isVisible(item, filter, scopePromptUuid)) continue;
    out.push({ item, depth });
    if (expanded[item.id] && item.children?.length) {
      flatten(item.children, expanded, filter, scopePromptUuid, depth + 1, out);
    }
  }
  return out;
}

function indexParents(
  items: TimelineItem[],
  parent: string | null = null,
  map = new Map<string, string | null>(),
): Map<string, string | null> {
  for (const item of items) {
    map.set(item.id, parent);
    if (item.children?.length) indexParents(item.children, item.id, map);
  }
  return map;
}

export const FiringTimeline = forwardRef<TimelineHandle, Props>(function FiringTimeline(
  { items, expanded, filter, scopePromptUuid, highlightItemId, onToggle, onExpand },
  ref,
) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [pendingScrollId, setPendingScrollId] = useState<string | null>(null);

  const rows = useMemo(
    () => flatten(items, expanded, filter, scopePromptUuid),
    [items, expanded, filter, scopePromptUuid],
  );
  const parents = useMemo(() => indexParents(items), [items]);
  const rowIndexById = useMemo(() => {
    const m = new Map<string, number>();
    rows.forEach((r, i) => m.set(r.item.id, i));
    return m;
  }, [rows]);

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 44,
    overscan: 14,
    getItemKey: (index) => rows[index].item.id,
  });

  const scrollToItem = useCallback(
    (id: string) => {
      // Expand any collapsed ancestors so the target becomes a visible row.
      let cursor = parents.get(id) ?? null;
      while (cursor) {
        onExpand(cursor);
        cursor = parents.get(cursor) ?? null;
      }
      setPendingScrollId(id);
    },
    [parents, onExpand],
  );

  useImperativeHandle(ref, () => ({ scrollToItem }), [scrollToItem]);

  // Once the target row is present in the (possibly re-expanded) flat list, scroll to it.
  useEffect(() => {
    if (!pendingScrollId) return;
    const index = rowIndexById.get(pendingScrollId);
    if (index === undefined) return;
    virtualizer.scrollToIndex(index, { align: 'start' });
    setPendingScrollId(null);
  }, [pendingScrollId, rowIndexById, virtualizer]);

  if (rows.length === 0) {
    return <div className="timeline-empty placeholder">No timeline items.</div>;
  }

  const virtualRows = virtualizer.getVirtualItems();
  return (
    <div className="timeline-scroll" ref={scrollRef}>
      <div className="timeline-spacer" style={{ height: virtualizer.getTotalSize() }}>
        {virtualRows.map((vr) => {
          const { item, depth } = rows[vr.index];
          return (
            <div
              key={vr.key}
              data-index={vr.index}
              ref={virtualizer.measureElement}
              className={`timeline-virtual-row${item.id === highlightItemId ? ' row-search-hit' : ''}`}
              style={{ transform: `translateY(${vr.start}px)` }}
            >
              <ItemRow
                item={item}
                depth={depth}
                expanded={Boolean(expanded[item.id])}
                onToggle={onToggle}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
});
