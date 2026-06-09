/**
 * The Timeline control bar. US2 surfaces expand-all / collapse-all (FR-015); US4 adds the
 * per-category filter toggles and the full-text search box (FR-022, FR-024). Presentational
 * — state + handlers come from views.tsx / the session store.
 */
import type { FiringKind } from '@shared/types';

export const FILTER_CATEGORIES: { kind: FiringKind; label: string }[] = [
  { kind: 'skill', label: 'Skills' },
  { kind: 'agent', label: 'Agents' },
  { kind: 'instruction', label: 'Instructions' },
  { kind: 'hook', label: 'Hooks' },
  { kind: 'tool', label: 'Tools' },
  { kind: 'conversation', label: 'Conversation' },
];

interface Props {
  onExpandAll: () => void;
  onCollapseAll: () => void;
  // US4 filter + search props:
  categoryFilters?: Record<FiringKind, boolean>;
  onToggleCategory?: (kind: FiringKind) => void;
  hideSuccessfulHooks?: boolean;
  onToggleHideHooks?: (hide: boolean) => void;
  searchQuery?: string;
  onSearch?: (q: string) => void;
  matchCount?: number;
  matchIndex?: number;
  onNextMatch?: () => void;
  onPrevMatch?: () => void;
}

export function FilterBar(props: Props): JSX.Element {
  const {
    onExpandAll,
    onCollapseAll,
    categoryFilters,
    onToggleCategory,
    hideSuccessfulHooks,
    onToggleHideHooks,
    searchQuery,
    onSearch,
  } = props;
  const matchCount = props.matchCount ?? 0;

  return (
    <div className="filter-bar">
      <div className="fb-group fb-expand">
        <button type="button" className="fb-btn" onClick={onExpandAll}>
          Expand all
        </button>
        <button type="button" className="fb-btn" onClick={onCollapseAll}>
          Collapse all
        </button>
      </div>

      {categoryFilters && onToggleCategory && (
        <div className="fb-group fb-filters" role="group" aria-label="Category filters">
          {FILTER_CATEGORIES.map(({ kind, label }) => (
            <label key={kind} className={`fb-toggle fb-toggle-${kind}`}>
              <input
                type="checkbox"
                checked={categoryFilters[kind]}
                onChange={() => onToggleCategory(kind)}
              />
              {label}
            </label>
          ))}
          {onToggleHideHooks && (
            <label
              className="fb-toggle fb-toggle-hidehooks"
              title="Hide high-volume successful hooks (FR-023)"
            >
              <input
                type="checkbox"
                checked={hideSuccessfulHooks ?? true}
                onChange={(e) => onToggleHideHooks(e.target.checked)}
              />
              Hide ok hooks
            </label>
          )}
        </div>
      )}

      {onSearch && (
        <div className="fb-group fb-search">
          <input
            type="search"
            placeholder="Search loaded text…"
            value={searchQuery ?? ''}
            onChange={(e) => onSearch(e.target.value)}
            aria-label="Search timeline text"
          />
          {searchQuery ? (
            <span className="fb-matches">
              {matchCount > 0 ? `${(props.matchIndex ?? 0) + 1}/${matchCount}` : '0 matches'}
              <button
                type="button"
                className="fb-btn"
                onClick={props.onPrevMatch}
                aria-label="Previous match"
                disabled={matchCount === 0}
              >
                ↑
              </button>
              <button
                type="button"
                className="fb-btn"
                onClick={props.onNextMatch}
                aria-label="Next match"
                disabled={matchCount === 0}
              >
                ↓
              </button>
            </span>
          ) : null}
        </div>
      )}
    </div>
  );
}
