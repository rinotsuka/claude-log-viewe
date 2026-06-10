/** Shared fixture paths for the contract/unit tests (tests/fixtures/logroot/). */
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));

export const FIXTURE_ROOT = join(here, 'logroot');

export const ALPHA_ID = '-Users-alice-product-alpha';
export const ALPHA2_ID = '-Users-alice-product-alpha-2';
export const BETA_ID = '-Users-alice-product-beta';
export const EMPTY_ID = '-Users-alice-product-empty';

// 002 folder-name fixtures.
export const CLV_ID = '-Users-alice-product-claude-log-viewer';
export const WIDGET_A_ID = '-Users-alice-product-widget';
export const WIDGET_B_ID = '-Users-alice-work-widget';
export const NOCWD_ID = '-Users-alice-product-nocwd';

export const ALPHA_DIR = join(FIXTURE_ROOT, ALPHA_ID);

export const RICH_SESSION = join(ALPHA_DIR, 'rich-session.jsonl');
export const TRUNCATED_SESSION = join(ALPHA_DIR, 'truncated-session.jsonl');
export const PLAIN_SESSION = join(ALPHA_DIR, 'plain-session.jsonl');
export const RICH_COMPANION = join(ALPHA_DIR, 'rich-session');

// 003 prompt-grouping fixtures: a session with a preamble + real prompts A/B/C.
export const MULTI_ID = '-Users-alice-product-multi';
export const MULTI_DIR = join(FIXTURE_ROOT, MULTI_ID);
export const MULTI_SESSION = join(MULTI_DIR, 'multi-prompt-session.jsonl');
export const MULTI_COMPANION = join(MULTI_DIR, 'multi-prompt-session');
