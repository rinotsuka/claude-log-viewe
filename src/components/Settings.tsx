/**
 * Settings view (FR-028, FR-029): edit the log root (with validation + typed error), the
 * default live-follow, theme, and font size. Theme/font/follow persist immediately via
 * `settings:set`; the log root is validated via `logRoot:set` and, on success, triggers a
 * project-list refresh. An invalid path keeps its typed error visible while the input keeps
 * the user's value so they can correct it (data-model.md §C).
 */
import { useEffect, useState } from 'react';
import type { LogRootError } from '@shared/types';
import { useSettingsStore } from '../state/settingsStore';

interface Props {
  onClose: () => void;
  onLogRootChanged: () => void;
}

export function Settings({ onClose, onLogRootChanged }: Props): JSX.Element {
  const settings = useSettingsStore((s) => s.settings);
  const update = useSettingsStore((s) => s.update);
  const changeLogRoot = useSettingsStore((s) => s.changeLogRoot);

  const [logRootInput, setLogRootInput] = useState(settings?.logRoot ?? '');
  const [logRootError, setLogRootError] = useState<LogRootError | null>(null);
  const [logRootOk, setLogRootOk] = useState(false);

  useEffect(() => {
    if (settings) setLogRootInput(settings.logRoot);
  }, [settings]);

  if (!settings) return <div className="placeholder">Loading settings…</div>;

  const applyLogRoot = async (): Promise<void> => {
    setLogRootOk(false);
    const res = await changeLogRoot(logRootInput.trim());
    if (res.ok) {
      setLogRootError(null);
      setLogRootOk(true);
      onLogRootChanged();
    } else {
      setLogRootError(res.error);
    }
  };

  return (
    <div className="settings">
      <header className="settings-header">
        <h2>Settings</h2>
        <button type="button" className="fb-btn" onClick={onClose}>
          Close
        </button>
      </header>

      <div className="settings-field">
        <label htmlFor="log-root">Log root</label>
        <div className="settings-row">
          <input
            id="log-root"
            type="text"
            value={logRootInput}
            spellCheck={false}
            onChange={(e) => {
              setLogRootInput(e.target.value);
              setLogRootError(null);
              setLogRootOk(false);
            }}
          />
          <button type="button" className="fb-btn" onClick={() => void applyLogRoot()}>
            Apply
          </button>
        </div>
        {logRootError && <div className="settings-error is-error">{logRootError.message}</div>}
        {logRootOk && <div className="settings-ok">Saved · project list refreshed.</div>}
      </div>

      <div className="settings-field">
        <label className="lm-checkbox">
          <input
            type="checkbox"
            checked={settings.followByDefault}
            onChange={(e) => void update({ followByDefault: e.target.checked })}
          />
          Live-follow new sessions by default
        </label>
      </div>

      <div className="settings-field">
        <label htmlFor="theme-select">Theme</label>
        <select
          id="theme-select"
          value={settings.theme}
          onChange={(e) => void update({ theme: e.target.value as 'light' | 'dark' })}
        >
          <option value="dark">Dark</option>
          <option value="light">Light</option>
        </select>
      </div>

      <div className="settings-field">
        <label htmlFor="font-size">Font size: {settings.fontSize}px</label>
        <input
          id="font-size"
          type="range"
          min={10}
          max={20}
          value={settings.fontSize}
          onChange={(e) => void update({ fontSize: Number(e.target.value) })}
        />
      </div>
    </div>
  );
}
