/**
 * Renderer root: loads persisted settings into the settings store (applying theme/font live,
 * FR-029) and the default live-follow (FR-018), then renders the main view. The shell +
 * controller live in views.tsx.
 */
import { useEffect, useState } from 'react';
import { useSelectionStore } from '../state/selectionStore';
import { useSettingsStore } from '../state/settingsStore';
import { MainView } from './views';

export function App(): JSX.Element {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void useSettingsStore
      .getState()
      .load()
      .then((s) => {
        if (cancelled) return;
        useSelectionStore.getState().setLiveFollowEnabled(s.followByDefault);
        setReady(true);
      })
      .catch(() => {
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!ready) return <div className="placeholder app-loading">Loading…</div>;
  return <MainView />;
}
