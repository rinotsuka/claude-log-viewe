/**
 * The at-a-glance Session Summary panel above the Timeline (FR-006..009, SC-001, SC-002).
 * Count chips per category — skills (with turn counts), agents, tool calls, injected
 * instructions, and hooks with errors flagged distinctly. Clicking a chip jumps to that
 * item's first Timeline occurrence in a single action (FR-009).
 */
import type { SessionSummary as Summary } from '@shared/types';

interface Props {
  summary: Summary;
  skippedLines: number;
  onJump: (itemId: string) => void;
}

export function SessionSummary({ summary, skippedLines, onJump }: Props): JSX.Element {
  const jump = (id?: string) => (id ? () => onJump(id) : undefined);
  const totalInstr = Object.values(summary.instructions.byKind).reduce((a, b) => a + b, 0);

  return (
    <section className="summary" aria-label="Session summary">
      <div className="summary-group">
        <h3>Skills</h3>
        <div className="chips">
          {summary.skills.length === 0 && <span className="muted">none</span>}
          {summary.skills.map((s) => (
            <button
              key={s.name}
              type="button"
              className="chip chip-skill chip-jump"
              onClick={jump(s.firstItemId)}
            >
              <span className="chip-label">{s.name}</span>
              <span className="chip-count">{s.turnCount}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="summary-group">
        <h3>Agents</h3>
        <div className="chips">
          {summary.agents.count === 0 && <span className="muted">none</span>}
          {summary.agents.runs.map((r) => (
            <button
              key={r.agentId || r.firstItemId}
              type="button"
              className="chip chip-agent chip-jump"
              onClick={jump(r.firstItemId)}
            >
              <span className="chip-label">{r.subagentType}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="summary-group">
        <h3>Tool calls</h3>
        <div className="chips">
          {summary.toolCalls.total === 0 && <span className="muted">none</span>}
          {summary.toolCalls.total > 0 && (
            <button
              type="button"
              className="chip chip-tool chip-jump"
              onClick={jump(summary.toolCalls.firstItemId)}
            >
              <span className="chip-label">total</span>
              <span className="chip-count">{summary.toolCalls.total}</span>
            </button>
          )}
          {Object.entries(summary.toolCalls.byName).map(([name, n]) => (
            <span key={name} className="chip chip-tool chip-static">
              <span className="chip-label">{name}</span>
              <span className="chip-count">{n}</span>
            </span>
          ))}
        </div>
      </div>

      <div className="summary-group">
        <h3>Instructions</h3>
        <div className="chips">
          {totalInstr === 0 && <span className="muted">none</span>}
          {Object.entries(summary.instructions.byKind).map(([kind, n]) => (
            <button
              key={kind}
              type="button"
              className="chip chip-instruction chip-jump"
              onClick={jump(summary.instructions.firstItemId)}
            >
              <span className="chip-label">{kind}</span>
              <span className="chip-count">{n}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="summary-group">
        <h3>Hooks</h3>
        <div className="chips">
          <span className="chip chip-hook-ok chip-static">
            <span className="chip-label">success</span>
            <span className="chip-count">{summary.hooks.successCount}</span>
          </span>
          <button
            type="button"
            className={`chip chip-hook-err${summary.hooks.errorCount > 0 ? ' chip-jump' : ' chip-static'}`}
            disabled={summary.hooks.errorCount === 0}
            onClick={jump(summary.hooks.firstErrorItemId)}
          >
            <span className="chip-label">errors</span>
            <span className="chip-count">{summary.hooks.errorCount}</span>
          </button>
        </div>
      </div>

      {skippedLines > 0 && (
        <div className="summary-note muted">{skippedLines} unparseable line(s) skipped.</div>
      )}
    </section>
  );
}
