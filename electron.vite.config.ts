import { resolve } from 'path';
import { defineConfig, externalizeDepsPlugin } from 'electron-vite';
import react from '@vitejs/plugin-react';

// Three build targets that mirror ADR 0001's trust boundary:
//   main     → electron/main.ts   (privileged Node process; owns all fs + parsing)
//   preload  → preload/index.ts   (the only renderer↔main bridge)
//   renderer → src/index.html      (sandboxed React UI; never imports fs)
// `@shared` resolves shared/types.ts from all three (single source of truth).
const sharedAlias = { '@shared': resolve('shared') };

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    resolve: { alias: sharedAlias },
    build: {
      outDir: 'out/main',
      lib: { entry: resolve('electron/main.ts') },
    },
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    resolve: { alias: sharedAlias },
    build: {
      outDir: 'out/preload',
      lib: { entry: resolve('preload/index.ts') },
    },
  },
  renderer: {
    root: resolve('src'),
    resolve: {
      alias: { ...sharedAlias, '@': resolve('src') },
    },
    build: {
      outDir: 'out/renderer',
      rollupOptions: { input: resolve('src/index.html') },
    },
    plugins: [react()],
  },
});
