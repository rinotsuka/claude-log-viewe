/**
 * Left-column navigation (FR-001, FR-003). A project selector, the live-follow control, and
 * the session list — now an accordion (003, FR-001/002): each session is a collapsible heading
 * labelled by its first user prompt (`SessionMeta.title`, uuid fallback) whose children are
 * that session's real prompts (lazily fetched on first expand). Selecting the heading scopes
 * the Timeline to the whole session; selecting a prompt child scopes it to that one roundtrip.
 * Presentational — data + handlers come from views.tsx.
 */
import type { FiringCounts, Project, PromptNavItem, SessionMeta } from '@shared/types';

interface Props {
  projects: Project[];
  sessions: SessionMeta[];
  selectedProjectId: string | null;
  selectedSessionId: string | null;
  selectedPromptUuid: string | null;
  activeSessionId: string | null;
  liveFollowEnabled: boolean;
  promptsBySession: Record<string, PromptNavItem[]>;
  expandedSessions: Record<string, boolean>;
  onSelectProject: (id: string) => void;
  onSelectSession: (id: string) => void;
  onToggleSession: (id: string) => void;
  onSelectPrompt: (sessionId: string, promptUuid: string) => void;
  onExpandAll: () => void;
  onCollapseAll: () => void;
  onToggleFollow: (enabled: boolean) => void;
  onFollowActive: () => void;
  onOpenSettings: () => void;
}

/** Compact "what ran" label from a prompt's roundtrip firing counts (research D6). */
function firingLabel(counts: FiringCounts | undefined): string {
  if (!counts) return '';
  const parts: string[] = [];
  if (counts.skill) parts.push(`${counts.skill} skill`);
  if (counts.agent) parts.push(`${counts.agent} agent`);
  if (counts.tool) parts.push(`${counts.tool} tool`);
  if (counts.instruction) parts.push(`${counts.instruction} instr`);
  if (counts.hook) parts.push(`${counts.hook} hook`);
  return parts.join(' · ');
}

export function LeftMenu(props: Props): JSX.Element {
  const {
    projects,
    sessions,
    selectedProjectId,
    selectedSessionId,
    selectedPromptUuid,
    activeSessionId,
    liveFollowEnabled,
    promptsBySession,
    expandedSessions,
    onSelectProject,
    onSelectSession,
    onToggleSession,
    onSelectPrompt,
    onExpandAll,
    onCollapseAll,
    onToggleFollow,
    onFollowActive,
    onOpenSettings,
  } = props;

  const isManual = selectedSessionId !== null && selectedSessionId !== activeSessionId;

  return (
    <>
      <div className="lm-section lm-project">
        <label className="lm-label" htmlFor="project-select">
          Project
        </label>
        <select
          id="project-select"
          value={selectedProjectId ?? ''}
          onChange={(e) => onSelectProject(e.target.value)}
        >
          <option value="" disabled>
            {projects.length ? 'Select a project…' : 'No projects found'}
          </option>
          {projects.map((p) => (
            <option key={p.id} value={p.id} title={p.cwd ?? p.decodedPath}>
              {p.folderName} ({p.sessionCount})
            </option>
          ))}
        </select>
      </div>

      <div className="lm-section lm-follow">
        <label className="lm-checkbox">
          <input
            type="checkbox"
            checked={liveFollowEnabled}
            onChange={(e) => onToggleFollow(e.target.checked)}
          />
          Live follow
        </label>
        {isManual && (
          <button type="button" className="lm-link" onClick={onFollowActive}>
            Follow active
          </button>
        )}
      </div>

      {sessions.length > 0 && (
        <div className="lm-section lm-bulk">
          <button type="button" className="lm-link" onClick={onExpandAll}>
            Expand all
          </button>
          <button type="button" className="lm-link" onClick={onCollapseAll}>
            Collapse all
          </button>
        </div>
      )}

      <ul className="lm-sessions" aria-label="Sessions">
        {sessions.length === 0 && <li className="muted lm-empty">No sessions</li>}
        {sessions.map((s) => {
          const active = s.id === activeSessionId;
          const expanded = Boolean(expandedSessions[s.id]);
          // The uuid heading is "selected" only in whole-session scope (no prompt picked).
          const headingSelected = s.id === selectedSessionId && selectedPromptUuid === null;
          const prompts = promptsBySession[s.id];
          return (
            <li key={s.id} className="lm-session-node">
              <div className="lm-session-row">
                <button
                  type="button"
                  className="lm-disclosure"
                  aria-expanded={expanded}
                  aria-label={expanded ? 'Collapse session' : 'Expand session'}
                  onClick={() => onToggleSession(s.id)}
                >
                  {expanded ? '▾' : '▸'}
                </button>
                <button
                  type="button"
                  className={`lm-session${headingSelected ? ' is-selected' : ''}`}
                  onClick={() => onSelectSession(s.id)}
                  title={s.id}
                >
                  <span className="lm-session-id">{s.title ?? s.id}</span>
                  {active && (
                    <span className="lm-active-dot" title="Active session">
                      ●
                    </span>
                  )}
                </button>
              </div>

              {expanded && (
                <ul className="lm-prompts" aria-label="Prompts">
                  {prompts === undefined && <li className="muted lm-prompt-empty">Loading…</li>}
                  {prompts?.length === 0 && <li className="muted lm-prompt-empty">No prompts</li>}
                  {prompts?.map((p) => {
                    const selected = s.id === selectedSessionId && selectedPromptUuid === p.uuid;
                    const firings = firingLabel(p.firingSummary);
                    return (
                      <li key={p.uuid}>
                        <button
                          type="button"
                          className={`lm-prompt${selected ? ' is-selected' : ''}${p.isPreamble ? ' is-preamble' : ''}`}
                          onClick={() => onSelectPrompt(s.id, p.uuid)}
                          title={p.summary}
                        >
                          <span className="lm-prompt-summary">{p.summary}</span>
                          {firings && <span className="lm-prompt-firings">{firings}</span>}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          );
        })}
      </ul>

      <div className="lm-section lm-settings">
        <button type="button" className="lm-link" onClick={onOpenSettings}>
          ⚙ Settings
        </button>
      </div>
    </>
  );
}
