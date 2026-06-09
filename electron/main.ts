/**
 * App lifecycle + the hardened BrowserWindow (security invariant 1, ipc-contract.md).
 * The renderer runs with `contextIsolation: true`, `nodeIntegration: false`,
 * `sandbox: true` and reaches the filesystem only through the preload's typed
 * `window.api` (ADR 0001). IPC handlers are registered once the app is ready.
 */
import { join } from 'node:path';
import { app, BrowserWindow } from 'electron';
import { registerIpcHandlers } from './ipc/handlers';

// Test seam: isolate persisted settings into a throwaway dir for E2E runs.
if (process.env['CLV_USER_DATA']) {
  app.setPath('userData', process.env['CLV_USER_DATA']);
}

let mainWindow: BrowserWindow | null = null;

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 880,
    minHeight: 560,
    backgroundColor: '#1e1e1e',
    title: 'Claude Log Viewer',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // electron-vite serves the renderer over HTTP in dev (HMR); load the file in prod.
  const devUrl = process.env['ELECTRON_RENDERER_URL'];
  if (devUrl) {
    void mainWindow.loadURL(devUrl);
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

void app.whenReady().then(() => {
  registerIpcHandlers(() => mainWindow);
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  // macOS apps typically stay active until Cmd+Q; this tool is macOS-only (spec).
  if (process.platform !== 'darwin') app.quit();
});
