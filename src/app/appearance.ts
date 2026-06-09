import type { Settings } from '@shared/types';

/** Apply theme + font size to the document root (consumed by index.css variables, FR-029). */
export function applyAppearance(theme: Settings['theme'], fontSize: number): void {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.setProperty('--app-font-size', `${fontSize}px`);
}
