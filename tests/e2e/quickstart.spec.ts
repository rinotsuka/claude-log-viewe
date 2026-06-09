/**
 * Playwright-for-Electron E2E covering the quickstart V1–V6 flows (D10, T066). Launches the
 * built app against a throwaway copy of the fixture log root (so live-append mutations don't
 * touch the committed fixtures) with isolated settings. Run with `npm run test:e2e` after
 * `npm run build`.
 */
import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Page,
} from '@playwright/test';
import { cpSync, mkdirSync, mkdtempSync, appendFileSync, rmSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Playwright runs the spec from the repo root; avoid import.meta (it forces ESM loading).
const repoRoot = process.cwd();
const ALPHA_ID = '-Users-alice-product-alpha';
// 002 folder-name fixtures.
const CLV_ID = '-Users-alice-product-claude-log-viewer';
const WIDGET_A_ID = '-Users-alice-product-widget';
const WIDGET_B_ID = '-Users-alice-work-widget';

let app: ElectronApplication;
let win: Page;
let work: string;
let logRoot: string;

test.beforeAll(async () => {
  work = mkdtempSync(join(tmpdir(), 'clv-e2e-'));
  logRoot = join(work, 'logroot');
  cpSync(join(repoRoot, 'tests', 'fixtures', 'logroot'), logRoot, { recursive: true });
  // cpSync resets mtimes; re-pin so rich-session is the Active (most-recent) session.
  const at = (iso: string) => new Date(iso).getTime() / 1000;
  utimesSync(
    join(logRoot, ALPHA_ID, 'plain-session.jsonl'),
    at('2026-06-08T08:30:00Z'),
    at('2026-06-08T08:30:00Z'),
  );
  utimesSync(
    join(logRoot, ALPHA_ID, 'truncated-session.jsonl'),
    at('2026-06-08T09:30:00Z'),
    at('2026-06-08T09:30:00Z'),
  );
  utimesSync(
    join(logRoot, ALPHA_ID, 'rich-session.jsonl'),
    at('2026-06-08T10:30:00Z'),
    at('2026-06-08T10:30:00Z'),
  );
  const userData = join(work, 'userdata');
  mkdirSync(userData, { recursive: true });

  // Strip ELECTRON_RUN_AS_NODE (set when the launcher is itself an Electron-as-node
  // process) so the spawned app boots as a real Electron app, not a Node script.
  const env: Record<string, string> = { CLV_LOG_ROOT: logRoot, CLV_USER_DATA: userData };
  for (const [k, v] of Object.entries(process.env)) {
    if (k !== 'ELECTRON_RUN_AS_NODE' && v !== undefined) env[k] = v;
  }

  app = await electron.launch({ args: ['.'], cwd: repoRoot, env });
  win = await app.firstWindow();
  await win.waitForSelector('#project-select');
});

test.afterAll(async () => {
  await app?.close();
  rmSync(work, { recursive: true, force: true });
});

test('V1–V6 end-to-end', async () => {
  // --- Renderer isolation (ipc-contract.md security invariants) --------------
  expect(
    await win.evaluate(() => typeof (window as unknown as { require?: unknown }).require),
  ).toBe('undefined');
  expect(await win.evaluate(() => typeof window.api)).toBe('object');

  // --- V1: open the active session, see the Summary, jump from a chip --------
  await win.selectOption('#project-select', ALPHA_ID);
  await expect(win.locator('.summary')).toBeVisible();
  const skillChip = win.locator('.chip-skill', { hasText: 'grill-with-docs' });
  await expect(skillChip).toBeVisible();
  await expect(win.locator('.chip-agent')).toHaveCount(2); // Explore + Plan
  await skillChip.first().click();
  await expect(win.locator('.timeline-scroll')).toBeVisible();

  // --- V2: expand all → an agent transcript lazy-loads -----------------------
  await win.locator('.fb-btn', { hasText: 'Expand all' }).click();
  // The present transcript (agent aaaa1111) contains this text; it loads on expand.
  await expect(win.locator('.timeline-scroll')).toContainText('auth.test.ts', { timeout: 10_000 });

  // --- V3: live append surfaces in the Summary without reload ----------------
  appendFileSync(
    join(logRoot, ALPHA_ID, 'rich-session.jsonl'),
    JSON.stringify({
      uuid: 'live1',
      parentUuid: null,
      type: 'assistant',
      attributionSkill: 'liveskill',
      timestamp: '2026-06-08T11:00:00.000Z',
      message: { role: 'assistant', content: [{ type: 'text', text: 'live appended turn' }] },
    }) + '\n',
  );
  await expect(win.locator('.summary')).toContainText('liveskill', { timeout: 10_000 });

  // --- V6: a truncated session opens without crashing ------------------------
  await win.locator('.lm-session', { hasText: 'truncated-session' }).click();
  await expect(win.locator('.summary')).toBeVisible();
  await expect(win.locator('.summary-note')).toContainText('unparseable');

  // --- V4: filter + search (reopen rich-session, which contains 'login') -----
  await win.locator('.lm-session', { hasText: 'rich-session' }).click();
  await expect(win.locator('.summary')).toBeVisible();
  await win.locator('.fb-search input').fill('login');
  await expect(win.locator('.fb-matches')).toContainText('/');
  // Category filter: hide tools → the Bash tool row disappears from the timeline.
  await win.locator('.fb-toggle-tool input').uncheck();
  await expect(win.locator('.timeline-scroll')).not.toContainText('Bash');
});

// --- 002 US1/US2: the selector labels projects by true folder name ------------
test('selector shows folder names with full-path tooltips (SC-001/002/003)', async () => {
  // US1 (SC-001/SC-002): a hyphenated cwd folder stays `claude-log-viewer`, never split.
  const clv = win.locator(`#project-select option[value="${CLV_ID}"]`);
  await expect(clv).toHaveText(/^claude-log-viewer \(\d+\)$/);
  await expect(clv).not.toHaveText(/claude\/log\/viewer/);
  await expect(clv).toHaveAttribute('title', '/Users/alice/product/claude-log-viewer');

  // US2 (SC-003): two same-basename projects share the label but differ by tooltip cwd.
  const wa = win.locator(`#project-select option[value="${WIDGET_A_ID}"]`);
  const wb = win.locator(`#project-select option[value="${WIDGET_B_ID}"]`);
  await expect(wa).toHaveText(/^widget \(\d+\)$/);
  await expect(wb).toHaveText(/^widget \(\d+\)$/);
  await expect(wa).toHaveAttribute('title', '/Users/alice/product/widget');
  await expect(wb).toHaveAttribute('title', '/Users/alice/work/widget');
});
