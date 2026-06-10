// Deterministic fixture Log Root for the contract/unit tests (quickstart.md §fixtures, T008).
//
// Builds tests/fixtures/logroot/ with:
//   • a project with a rich session: attributionSkill turns, a present subagent
//     transcript, a spilled tool-result, AND an Agent tool_use whose transcript is
//     intentionally missing; plus a successful hook and a blocking-error hook.
//   • a session with a truncated final line and no companion directory.
//   • a plain session with no companion directory.
//   • a second, near-identically-named project (distinguishability edge case).
//   • an empty project directory.
//
// mtimes are set so the rich session is the most-recently-modified (the Active
// Session) within the alpha project. Run: `node tests/fixtures/build-fixtures.mjs`.
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { mkdirSync, writeFileSync, rmSync, utimesSync } from 'node:fs';

const here = dirname(fileURLToPath(import.meta.url));
const ROOT = join(here, 'logroot');

rmSync(ROOT, { recursive: true, force: true });

const ALPHA = join(ROOT, '-Users-alice-product-alpha');
const ALPHA2 = join(ROOT, '-Users-alice-product-alpha-2');
const BETA = join(ROOT, '-Users-alice-product-beta');
const EMPTY = join(ROOT, '-Users-alice-product-empty');
// 003 prompt-grouping fixture: a single session holding several *real* user prompts
// (a preamble of init injections, then prompts A/B/C) so the side-menu accordion +
// timeline scoping can be exercised end-to-end. Lives in its own project so it never
// perturbs the alpha session counts/active-session the 001/002 tests pin.
const MULTI = join(ROOT, '-Users-alice-product-multi');
// 002 fixtures: a hyphenated cwd folder (SC-001/SC-002), two same-basename projects
// under different parents (SC-003), and a project whose sessions carry no cwd (SC-004).
const CLV = join(ROOT, '-Users-alice-product-claude-log-viewer');
const WIDGET_A = join(ROOT, '-Users-alice-product-widget');
const WIDGET_B = join(ROOT, '-Users-alice-work-widget');
const NOCWD = join(ROOT, '-Users-alice-product-nocwd');
for (const d of [ALPHA, ALPHA2, BETA, EMPTY, MULTI, CLV, WIDGET_A, WIDGET_B, NOCWD]) mkdirSync(d, { recursive: true });

const jsonl = (entries) => entries.map((e) => JSON.stringify(e)).join('\n') + '\n';
const base = {
  isSidechain: false,
  userType: 'external',
  entrypoint: 'cli',
  cwd: '/Users/alice/product/alpha',
  sessionId: 'rich-session',
  version: '2.0.0',
  gitBranch: 'main',
};

// ---- Rich session (the Active session of project alpha) ----------------------
const richEntries = [
  { ...base, uuid: 'u1', parentUuid: null, type: 'user', timestamp: '2026-06-08T10:00:00.000Z', message: { role: 'user', content: [{ type: 'text', text: 'Please review the auth module.' }] } },
  { ...base, uuid: 'inj-skills', parentUuid: 'u1', type: 'attachment', timestamp: '2026-06-08T10:00:01.000Z', attachment: { type: 'skill_listing', isInitial: true, skillCount: 2, names: ['grill-with-docs', 'code-review'], content: 'Available skills: grill-with-docs, code-review' } },
  { ...base, uuid: 'inj-mem', parentUuid: 'inj-skills', type: 'attachment', timestamp: '2026-06-08T10:00:02.000Z', attachment: { type: 'nested_memory', path: '/Users/alice/product/alpha/CLAUDE.md', displayPath: 'CLAUDE.md', content: 'Project rules: always run tests.' } },
  { ...base, uuid: 's1', parentUuid: 'inj-mem', type: 'assistant', attributionSkill: 'grill-with-docs', timestamp: '2026-06-08T10:00:03.000Z', message: { role: 'assistant', model: 'claude-opus-4-8', content: [{ type: 'thinking', thinking: 'I should grill the plan first.' }, { type: 'text', text: 'Let me examine the auth module design.' }] } },
  { ...base, uuid: 's2', parentUuid: 's1', type: 'assistant', attributionSkill: 'grill-with-docs', timestamp: '2026-06-08T10:00:04.000Z', message: { role: 'assistant', content: [{ type: 'text', text: 'Running a quick check.' }, { type: 'tool_use', id: 'tu-bash-1', name: 'Bash', input: { command: 'ls auth/' } }] } },
  { ...base, uuid: 'u2', parentUuid: 's2', type: 'user', timestamp: '2026-06-08T10:00:05.000Z', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu-bash-1', is_error: false, content: 'login.ts\nsession.ts' }] } },
  { ...base, uuid: 'hook-ok', parentUuid: 'u2', type: 'attachment', timestamp: '2026-06-08T10:00:06.000Z', attachment: { type: 'hook_success', hookName: 'prettier', hookEvent: 'PostToolUse', toolUseID: 'tu-bash-1', stdout: 'formatted', stderr: '', exitCode: 0, content: 'hook ok' } },
  { ...base, uuid: 's3', parentUuid: 'hook-ok', type: 'assistant', timestamp: '2026-06-08T10:00:07.000Z', message: { role: 'assistant', content: [{ type: 'tool_use', id: 'tu-agent-1', name: 'Agent', input: { subagent_type: 'Explore', description: 'find auth tests', prompt: 'Locate all tests covering auth.' } }] } },
  { ...base, uuid: 'u3', parentUuid: 's3', type: 'user', timestamp: '2026-06-08T10:00:08.000Z', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu-agent-1', agentId: 'aaaa1111', is_error: false, content: 'Found 3 test files.' }] } },
  { ...base, uuid: 's4', parentUuid: 'u3', type: 'assistant', timestamp: '2026-06-08T10:00:09.000Z', message: { role: 'assistant', content: [{ type: 'tool_use', id: 'tu-spill-1', name: 'Read', input: { file_path: 'auth/session.ts' } }] } },
  { ...base, uuid: 'u4', parentUuid: 's4', type: 'user', timestamp: '2026-06-08T10:00:10.000Z', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu-spill-1', is_error: false, externalized: true, content: '[result externalized to tool-results/tu-spill-1.txt]' }] } },
  { ...base, uuid: 's5', parentUuid: 'u4', type: 'assistant', attributionSkill: 'code-review', timestamp: '2026-06-08T10:00:11.000Z', message: { role: 'assistant', content: [{ type: 'text', text: 'The session handling looks correct.' }] } },
  { ...base, uuid: 's6', parentUuid: 's5', type: 'assistant', timestamp: '2026-06-08T10:00:12.000Z', message: { role: 'assistant', content: [{ type: 'tool_use', id: 'tu-agent-2', name: 'Agent', input: { subagent_type: 'Plan', description: 'plan refactor', prompt: 'Draft a refactor plan.' } }] } },
  { ...base, uuid: 'u5', parentUuid: 's6', type: 'user', timestamp: '2026-06-08T10:00:13.000Z', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu-agent-2', agentId: 'bbbb2222', is_error: false, content: 'Plan drafted.' }] } },
  { ...base, uuid: 'hook-err', parentUuid: 'u5', type: 'attachment', timestamp: '2026-06-08T10:00:14.000Z', attachment: { type: 'hook_blocking_error', hookName: 'guard', hookEvent: 'PreToolUse', toolUseID: 'tu-agent-2', stderr: 'blocked by policy', exitCode: 2, content: 'hook blocked' } },
  { ...base, uuid: 'title', parentUuid: null, type: 'ai-title', timestamp: '2026-06-08T10:00:15.000Z', title: 'Auth module review' },
];
writeFileSync(join(ALPHA, 'rich-session.jsonl'), jsonl(richEntries));
const richCompanion = join(ALPHA, 'rich-session');
mkdirSync(join(richCompanion, 'subagents'), { recursive: true });
mkdirSync(join(richCompanion, 'tool-results'), { recursive: true });

// Present subagent transcript for agentId aaaa1111 (Agent #1).
const transcriptEntries = [
  { ...base, sessionId: 'rich-session', agentId: 'aaaa1111', uuid: 'ag1-u1', parentUuid: null, type: 'user', timestamp: '2026-06-08T10:00:07.500Z', isSidechain: true, message: { role: 'user', content: [{ type: 'text', text: 'Locate all tests covering auth.' }] } },
  { ...base, sessionId: 'rich-session', agentId: 'aaaa1111', uuid: 'ag1-s1', parentUuid: 'ag1-u1', type: 'assistant', timestamp: '2026-06-08T10:00:07.800Z', isSidechain: true, message: { role: 'assistant', content: [{ type: 'text', text: 'I found auth.test.ts, login.test.ts, session.test.ts.' }] } },
];
writeFileSync(join(richCompanion, 'subagents', 'agent-aaaa1111.jsonl'), jsonl(transcriptEntries));
// NOTE: no agent-bbbb2222.jsonl → Agent #2's transcript is intentionally missing.

// Spilled tool result for tu-spill-1.
writeFileSync(
  join(richCompanion, 'tool-results', 'tu-spill-1.txt'),
  'export function getSession(id: string) {\n  return store.read(id);\n}\n',
);

// ---- Truncated session (no companion dir) ------------------------------------
const truncFull = jsonl([
  { ...base, sessionId: 'truncated-session', uuid: 't1', parentUuid: null, type: 'user', timestamp: '2026-06-08T09:00:00.000Z', message: { role: 'user', content: [{ type: 'text', text: 'Start a session.' }] } },
  { ...base, sessionId: 'truncated-session', uuid: 't2', parentUuid: 't1', type: 'assistant', timestamp: '2026-06-08T09:00:01.000Z', message: { role: 'assistant', content: [{ type: 'text', text: 'On it.' }] } },
]);
// Append an intentionally truncated (incomplete) final JSON line — no trailing newline.
const truncated = truncFull + '{"uuid":"t3","parentUuid":"t2","type":"assistant","timestamp":"2026-06-08T09:00:02.000Z","mess';
writeFileSync(join(ALPHA, 'truncated-session.jsonl'), truncated);

// ---- Plain session (no companion dir) ----------------------------------------
writeFileSync(
  join(ALPHA, 'plain-session.jsonl'),
  jsonl([
    { ...base, sessionId: 'plain-session', uuid: 'p1', parentUuid: null, type: 'user', timestamp: '2026-06-08T08:00:00.000Z', message: { role: 'user', content: [{ type: 'text', text: 'Hello.' }] } },
    { ...base, sessionId: 'plain-session', uuid: 'p2', parentUuid: 'p1', type: 'assistant', timestamp: '2026-06-08T08:00:01.000Z', message: { role: 'assistant', content: [{ type: 'text', text: 'Hi there.' }] } },
  ]),
);

// ---- Second, near-identically-named project (distinguishability) -------------
writeFileSync(
  join(ALPHA2, 'beta-session.jsonl'),
  jsonl([
    { ...base, cwd: '/Users/alice/product/alpha-2', sessionId: 'alpha2-session', uuid: 'b1', parentUuid: null, type: 'user', timestamp: '2026-06-08T07:00:00.000Z', message: { role: 'user', content: [{ type: 'text', text: 'Different project.' }] } },
  ]),
);

// ---- A third project with one session ----------------------------------------
writeFileSync(
  join(BETA, 'gamma-session.jsonl'),
  jsonl([
    { ...base, cwd: '/Users/alice/product/beta', sessionId: 'gamma-session', uuid: 'g1', parentUuid: null, type: 'user', timestamp: '2026-06-08T06:00:00.000Z', message: { role: 'user', content: [{ type: 'text', text: 'Beta project.' }] } },
  ]),
);

// ---- Hyphenated-cwd project (the bug's core: SC-001/SC-002) ------------------
// cwd ends in a hyphenated folder; folderName must stay `claude-log-viewer`, never
// `claude/log/viewer`. The encoded id is itself lossy (hyphens vs separators).
writeFileSync(
  join(CLV, 'clv-session.jsonl'),
  jsonl([
    { ...base, cwd: '/Users/alice/product/claude-log-viewer', sessionId: 'clv-session', uuid: 'c1', parentUuid: null, type: 'user', timestamp: '2026-06-08T05:00:00.000Z', message: { role: 'user', content: [{ type: 'text', text: 'Viewer project.' }] } },
  ]),
);

// ---- Two same-basename projects under different parents (SC-003) -------------
// Both folderName `widget`; only the full cwd / id distinguishes them.
writeFileSync(
  join(WIDGET_A, 'widget-a-session.jsonl'),
  jsonl([
    { ...base, cwd: '/Users/alice/product/widget', sessionId: 'widget-a-session', uuid: 'wa1', parentUuid: null, type: 'user', timestamp: '2026-06-08T04:00:00.000Z', message: { role: 'user', content: [{ type: 'text', text: 'Widget under product.' }] } },
  ]),
);
writeFileSync(
  join(WIDGET_B, 'widget-b-session.jsonl'),
  jsonl([
    { ...base, cwd: '/Users/alice/work/widget', sessionId: 'widget-b-session', uuid: 'wb1', parentUuid: null, type: 'user', timestamp: '2026-06-08T04:30:00.000Z', message: { role: 'user', content: [{ type: 'text', text: 'Widget under work.' }] } },
  ]),
);

// ---- Project whose sessions carry no cwd (SC-004 fallback) -------------------
// Entries omit `cwd`; folderName must fall back to basename(decodedPath) = `nocwd`,
// never empty. `cwd` on the Project resolves to null.
writeFileSync(
  join(NOCWD, 'nocwd-session.jsonl'),
  jsonl([
    { isSidechain: false, userType: 'external', entrypoint: 'cli', sessionId: 'nocwd-session', version: '2.0.0', gitBranch: 'main', uuid: 'n1', parentUuid: null, type: 'user', timestamp: '2026-06-08T03:00:00.000Z', message: { role: 'user', content: [{ type: 'text', text: 'No cwd recorded.' }] } },
  ]),
);

// ---- Multi-prompt session (003): preamble + real prompts A/B/C ---------------
// Boundary rules under test (research D3/D4/D10):
//   • a preamble of init injections precedes the first real prompt (promptUuid "preamble");
//   • prompt A is plain text and drives a skill + an agent + a tool call, with a
//     tool_result-only `user` mid-roundtrip (synthetic — NOT a boundary);
//   • prompt B is image-only (no text block, hence no leaf) yet IS a real boundary;
//   • prompt C is a firing-less pure Q&A.
const mbase = { ...base, cwd: '/Users/alice/product/multi', sessionId: 'multi-prompt-session' };
const multiEntries = [
  // — Preamble: harness init injections before any real user prompt —
  { ...mbase, uuid: 'm-inj-skills', parentUuid: null, type: 'attachment', timestamp: '2026-06-08T12:00:00.000Z', attachment: { type: 'skill_listing', isInitial: true, skillCount: 2, names: ['code-review', 'grill-with-docs'], content: 'Available skills' } },
  { ...mbase, uuid: 'm-inj-agents', parentUuid: 'm-inj-skills', type: 'attachment', timestamp: '2026-06-08T12:00:00.500Z', attachment: { type: 'agent_listing_delta', isInitial: true, addedTypes: ['Explore', 'Plan'], content: 'Agents available' } },
  { ...mbase, uuid: 'm-inj-mcp', parentUuid: 'm-inj-agents', type: 'attachment', timestamp: '2026-06-08T12:00:01.000Z', attachment: { type: 'mcp_instructions_delta', isInitial: true, addedNames: ['supabase'], content: 'MCP instructions' } },
  { ...mbase, uuid: 'm-inj-mem', parentUuid: 'm-inj-mcp', type: 'attachment', timestamp: '2026-06-08T12:00:01.500Z', attachment: { type: 'nested_memory', path: '/Users/alice/product/multi/CLAUDE.md', displayPath: 'CLAUDE.md', content: 'Project rules.' } },
  // — Prompt A (real, text): skill + agent + tool, with a synthetic tool_result user —
  { ...mbase, uuid: 'm-pa', parentUuid: 'm-inj-mem', type: 'user', timestamp: '2026-06-08T12:00:02.000Z', message: { role: 'user', content: [{ type: 'text', text: 'Refactor the login flow.' }] } },
  { ...mbase, uuid: 'm-a1', parentUuid: 'm-pa', type: 'assistant', attributionSkill: 'code-review', timestamp: '2026-06-08T12:00:03.000Z', message: { role: 'assistant', content: [{ type: 'text', text: 'Reviewing the login flow.' }] } },
  { ...mbase, uuid: 'm-a2', parentUuid: 'm-a1', type: 'assistant', timestamp: '2026-06-08T12:00:04.000Z', message: { role: 'assistant', content: [{ type: 'tool_use', id: 'm-tu-bash', name: 'Bash', input: { command: 'ls login/' } }] } },
  { ...mbase, uuid: 'm-pa-tr1', parentUuid: 'm-a2', type: 'user', timestamp: '2026-06-08T12:00:05.000Z', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'm-tu-bash', is_error: false, content: 'login.ts\nflow.ts' }] } },
  { ...mbase, uuid: 'm-a3', parentUuid: 'm-pa-tr1', type: 'assistant', timestamp: '2026-06-08T12:00:06.000Z', message: { role: 'assistant', content: [{ type: 'tool_use', id: 'm-tu-agent', name: 'Agent', input: { subagent_type: 'Explore', description: 'map login', prompt: 'Map the login flow.' } }] } },
  { ...mbase, uuid: 'm-pa-tr2', parentUuid: 'm-a3', type: 'user', timestamp: '2026-06-08T12:00:07.000Z', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'm-tu-agent', agentId: 'cccc3333', is_error: false, content: 'Mapped 2 files.' }] } },
  { ...mbase, uuid: 'm-a4', parentUuid: 'm-pa-tr2', type: 'assistant', timestamp: '2026-06-08T12:00:08.000Z', message: { role: 'assistant', content: [{ type: 'text', text: 'Refactor complete for A.' }] } },
  // — Prompt B (real, image-only → no leaf) —
  { ...mbase, uuid: 'm-pb', parentUuid: 'm-a4', type: 'user', timestamp: '2026-06-08T12:00:09.000Z', message: { role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'iVBORw0KGgo=' } }] } },
  { ...mbase, uuid: 'm-b1', parentUuid: 'm-pb', type: 'assistant', timestamp: '2026-06-08T12:00:10.000Z', message: { role: 'assistant', content: [{ type: 'text', text: 'The screenshot shows the login form.' }] } },
  // — Prompt C (real, text): firing-less pure Q&A —
  { ...mbase, uuid: 'm-pc', parentUuid: 'm-b1', type: 'user', timestamp: '2026-06-08T12:00:11.000Z', message: { role: 'user', content: [{ type: 'text', text: 'What does getSession return?' }] } },
  { ...mbase, uuid: 'm-c1', parentUuid: 'm-pc', type: 'assistant', timestamp: '2026-06-08T12:00:12.000Z', message: { role: 'assistant', content: [{ type: 'text', text: 'It returns the stored session record.' }] } },
  { ...mbase, uuid: 'm-title', parentUuid: null, type: 'ai-title', timestamp: '2026-06-08T12:00:13.000Z', title: 'Login refactor' },
];
writeFileSync(join(MULTI, 'multi-prompt-session.jsonl'), jsonl(multiEntries));
// Present subagent transcript for the Explore run (agentId cccc3333).
const multiCompanion = join(MULTI, 'multi-prompt-session');
mkdirSync(join(multiCompanion, 'subagents'), { recursive: true });
writeFileSync(
  join(multiCompanion, 'subagents', 'agent-cccc3333.jsonl'),
  jsonl([
    { ...mbase, agentId: 'cccc3333', uuid: 'mc-u1', parentUuid: null, type: 'user', timestamp: '2026-06-08T12:00:06.500Z', isSidechain: true, message: { role: 'user', content: [{ type: 'text', text: 'Map the login flow.' }] } },
    { ...mbase, agentId: 'cccc3333', uuid: 'mc-s1', parentUuid: 'mc-u1', type: 'assistant', timestamp: '2026-06-08T12:00:06.800Z', isSidechain: true, message: { role: 'assistant', content: [{ type: 'text', text: 'login.ts and flow.ts implement the flow.' }] } },
  ]),
);

// A session with NO real user prompt (only a compaction-style assistant turn + a synthetic
// tool_result user) — the FR-011/FR-012/SC-005 fallback: the uuid heading stays stable, the
// accordion expands to the preamble child only, and nothing crashes.
writeFileSync(
  join(MULTI, 'blank-session.jsonl'),
  jsonl([
    { ...mbase, sessionId: 'blank-session', uuid: 'bk-a1', parentUuid: null, type: 'assistant', timestamp: '2026-06-08T11:50:00.000Z', message: { role: 'assistant', content: [{ type: 'text', text: 'Resuming after context compaction.' }] } },
    { ...mbase, sessionId: 'blank-session', uuid: 'bk-tr', parentUuid: 'bk-a1', type: 'user', timestamp: '2026-06-08T11:50:01.000Z', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'none', content: 'noop' }] } },
  ]),
);
// multi-prompt-session stays the newest (Active) session within the multi project.
const secs = (iso) => new Date(iso).getTime() / 1000;
utimesSync(join(MULTI, 'blank-session.jsonl'), secs('2026-06-08T11:55:00.000Z'), secs('2026-06-08T11:55:00.000Z'));
utimesSync(join(MULTI, 'multi-prompt-session.jsonl'), secs('2026-06-08T12:30:00.000Z'), secs('2026-06-08T12:30:00.000Z'));

// ---- Deterministic mtimes: rich is newest in alpha (the Active session) -------
const t = (iso) => new Date(iso).getTime() / 1000;
utimesSync(join(ALPHA, 'plain-session.jsonl'), t('2026-06-08T08:30:00.000Z'), t('2026-06-08T08:30:00.000Z'));
utimesSync(join(ALPHA, 'truncated-session.jsonl'), t('2026-06-08T09:30:00.000Z'), t('2026-06-08T09:30:00.000Z'));
utimesSync(join(ALPHA, 'rich-session.jsonl'), t('2026-06-08T10:30:00.000Z'), t('2026-06-08T10:30:00.000Z'));

// Keep the empty project genuinely empty but tracked by git.
writeFileSync(join(EMPTY, '.gitkeep'), '');

// eslint-disable-next-line no-console
console.log('Fixtures written to', ROOT);
