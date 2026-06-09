/**
 * Per-firing-kind Timeline row renderers (FR-011, FR-013). `ItemRow` renders the collapsed
 * headline (with a kind badge) and, when expanded, the kind-specific body. Lazily-loaded
 * content (subagent transcripts, spilled tool results — FR-025) is fetched through
 * `LazyContext`, which US1 leaves as a no-op and US2 (T040) backs with the IPC client +
 * session store. This keeps the row presentational while the data wiring lives in views.
 */
import { createContext, useContext, useEffect, useState } from 'react';
import type { FiringKind, TimelineContent, TimelineItem } from '@shared/types';
import type { LazyState } from '../../state/sessionStore';

/* ----- lazy-load context (data fetched by the session store, US2) ---------- */

interface LazyApi {
  stateFor: (id: string) => LazyState;
  load: (item: TimelineItem) => void;
}

const noopLazy: LazyApi = { stateFor: () => ({ status: 'idle' }), load: () => undefined };
export const LazyContext = createContext<LazyApi>(noopLazy);
export const LazyProvider = LazyContext.Provider;

/* ----- badges -------------------------------------------------------------- */

const KIND_LABEL: Record<FiringKind, string> = {
  skill: 'SKILL',
  agent: 'AGENT',
  instruction: 'INSTR',
  hook: 'HOOK',
  tool: 'TOOL',
  conversation: 'TURN',
};

function KindBadge({ kind, error }: { kind: FiringKind; error?: boolean }): JSX.Element {
  return (
    <span className={`badge badge-${kind}${error ? ' badge-error' : ''}`}>{KIND_LABEL[kind]}</span>
  );
}

/* ----- the row ------------------------------------------------------------- */

interface RowProps {
  item: TimelineItem;
  depth: number;
  expanded: boolean;
  onToggle: (id: string) => void;
}

export function ItemRow({ item, depth, expanded, onToggle }: RowProps): JSX.Element {
  const hookError = item.firingKind === 'hook' && item.status && item.status !== 'success';
  return (
    <div
      className={`row row-${item.firingKind}${hookError ? ' row-hook-error' : ''}`}
      style={{ marginLeft: depth * 16 }}
    >
      <button
        type="button"
        className="row-header"
        onClick={() => item.expandable && onToggle(item.id)}
        aria-expanded={item.expandable ? expanded : undefined}
        data-item-id={item.id}
      >
        <span className="row-caret">{item.expandable ? (expanded ? '▾' : '▸') : '·'}</span>
        <KindBadge kind={item.firingKind} error={Boolean(hookError)} />
        <span className="row-headline">{item.headline}</span>
        {item.timestamp && <span className="row-time">{formatTime(item.timestamp)}</span>}
      </button>
      {expanded && item.expandable && (
        <div className="row-body">
          <ItemBody item={item} />
        </div>
      )}
    </div>
  );
}

function ItemBody({ item }: { item: TimelineItem }): JSX.Element {
  const c = item.content;
  switch (c.kind) {
    case 'conversation':
      return <ConversationBody content={c} />;
    case 'tool':
      return <ToolBody item={item} content={c} />;
    case 'agent':
      return <AgentBody item={item} content={c} />;
    case 'skill':
      return <Json label={`Skill input · ${c.skillName}`} value={c.input} />;
    case 'instruction':
      return <InstructionBody content={c} />;
    case 'hook':
      return <HookBody content={c} />;
    default:
      return <></>;
  }
}

function ConversationBody({
  content,
}: {
  content: Extract<TimelineContent, { kind: 'conversation' }>;
}): JSX.Element {
  return (
    <div className="conversation">
      {content.skill && <div className="attribution">drove by skill: {content.skill}</div>}
      {content.blocks.map((b, i) => (
        <div key={i} className={`block block-${b.kind}`}>
          {b.kind === 'thinking' && <span className="block-label">thinking</span>}
          <pre className="block-text">{b.text}</pre>
        </div>
      ))}
    </div>
  );
}

function ToolBody({
  item,
  content,
}: {
  item: TimelineItem;
  content: Extract<TimelineContent, { kind: 'tool' }>;
}): JSX.Element {
  return (
    <div className="tool">
      <Json label={`${content.name} input`} value={content.input} />
      {content.result?.spilled ? (
        <LazyBlock item={item} label="full result (spilled to file)" />
      ) : content.result ? (
        <div className={`tool-result${content.result.isError ? ' is-error' : ''}`}>
          <div className="block-label">result{content.result.isError ? ' (error)' : ''}</div>
          <pre className="block-text">{content.result.text}</pre>
        </div>
      ) : (
        <div className="muted">no result recorded</div>
      )}
    </div>
  );
}

function AgentBody({
  item,
  content,
}: {
  item: TimelineItem;
  content: Extract<TimelineContent, { kind: 'agent' }>;
}): JSX.Element {
  return (
    <div className="agent">
      <div className="agent-meta">
        <div>
          <strong>{content.subagentType}</strong>
          {content.status ? ` · ${content.status}` : ''}
        </div>
        {content.description && <div className="muted">{content.description}</div>}
      </div>
      {content.prompt && (
        <details className="agent-prompt">
          <summary>prompt</summary>
          <pre className="block-text">{content.prompt}</pre>
        </details>
      )}
      <LazyBlock item={item} label="subagent transcript" />
    </div>
  );
}

function InstructionBody({
  content,
}: {
  content: Extract<TimelineContent, { kind: 'instruction' }>;
}): JSX.Element {
  return (
    <div className="instruction">
      <div className="block-label">{content.injectionType}</div>
      {content.content && <pre className="block-text">{content.content}</pre>}
    </div>
  );
}

function HookBody({
  content,
}: {
  content: Extract<TimelineContent, { kind: 'hook' }>;
}): JSX.Element {
  return (
    <div className={`hook${content.status !== 'success' ? ' is-error' : ''}`}>
      <div className="block-label">
        {content.hookName} · {content.hookEvent} · {content.status}
      </div>
      {content.stdout && <pre className="block-text">{content.stdout}</pre>}
      {content.stderr && <pre className="block-text is-error">{content.stderr}</pre>}
      {content.content && !content.stdout && !content.stderr && (
        <pre className="block-text">{content.content}</pre>
      )}
    </div>
  );
}

/* ----- lazy block (agent transcript / spilled result) ---------------------- */

function LazyBlock({ item, label }: { item: TimelineItem; label: string }): JSX.Element {
  const lazy = useContext(LazyContext);
  const state = lazy.stateFor(item.id);

  // Load on demand: expanding the row mounts this block (FR-025).
  useEffect(() => {
    if (state.status === 'idle') lazy.load(item);
  }, [state.status, item, lazy]);

  if (state.status === 'idle' || state.status === 'loading') {
    return <div className="muted">Loading {label}…</div>;
  }
  if (state.status === 'unavailable')
    return <div className="muted unavailable">{label} unavailable</div>;
  if (state.status === 'loaded-text') {
    return (
      <div className="tool-result">
        <div className="block-label">{label}</div>
        <pre className="block-text">{state.text}</pre>
      </div>
    );
  }
  return <NestedItems items={state.items} />;
}

/** Render a loaded transcript as a small, locally-expandable nested list (not virtualized). */
function NestedItems({ items }: { items: TimelineItem[] }): JSX.Element {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  return (
    <div className="nested-items">
      {items.map((it) => (
        <ItemRow
          key={it.id}
          item={it}
          depth={0}
          expanded={Boolean(expanded[it.id])}
          onToggle={(id) => setExpanded((e) => ({ ...e, [id]: !e[id] }))}
        />
      ))}
    </div>
  );
}

/* ----- helpers ------------------------------------------------------------- */

function Json({ label, value }: { label: string; value: unknown }): JSX.Element {
  let text: string;
  try {
    text = JSON.stringify(value, null, 2);
  } catch {
    text = String(value);
  }
  return (
    <div className="json-block">
      <div className="block-label">{label}</div>
      <pre className="block-text mono">{text}</pre>
    </div>
  );
}

function formatTime(iso: string): string {
  const t = iso.slice(11, 19);
  return t || iso;
}
