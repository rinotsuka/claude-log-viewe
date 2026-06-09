/**
 * Left-column navigation (FR-001, FR-003): a project selector, the session list for the
 * selected project (with the Active Session marked), the live-follow control, and the
 * Settings entry point. Presentational — data + handlers come from views.tsx.
 */
import type { Project, SessionMeta } from '@shared/types';

interface Props {
  projects: Project[];
  sessions: SessionMeta[];
  selectedProjectId: string | null;
  selectedSessionId: string | null;
  activeSessionId: string | null;
  liveFollowEnabled: boolean;
  onSelectProject: (id: string) => void;
  onSelectSession: (id: string) => void;
  onToggleFollow: (enabled: boolean) => void;
  onFollowActive: () => void;
  onOpenSettings: () => void;
}

export function LeftMenu(props: Props): JSX.Element {
  const {
    projects,
    sessions,
    selectedProjectId,
    selectedSessionId,
    activeSessionId,
    liveFollowEnabled,
    onSelectProject,
    onSelectSession,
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

      <ul className="lm-sessions" aria-label="Sessions">
        {sessions.length === 0 && <li className="muted lm-empty">No sessions</li>}
        {sessions.map((s) => {
          const active = s.id === activeSessionId;
          const selected = s.id === selectedSessionId;
          return (
            <li key={s.id}>
              <button
                type="button"
                className={`lm-session${selected ? ' is-selected' : ''}`}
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
