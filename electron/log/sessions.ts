/**
 * Enumerate Sessions for a Project and resolve the Active Session (FR-003, FR-004).
 * A Session is a `<uuid>.jsonl` main log, optionally with a sibling `<uuid>/` companion
 * directory. The Active Session is the most-recently-modified one (`argmax(mtimeMs)`).
 * Node-only, unit-testable against a fixture project directory.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { SessionMeta } from '@shared/types';
import { JsonlParser } from './parser';
import { extractPrompts } from './grouping';

export interface SessionsResult {
  sessions: SessionMeta[];
  activeSessionId: string | null;
}

/** Reject a project/session id that is not a plain directory entry (path-traversal guard). */
export function isSafeId(id: string): boolean {
  return id.length > 0 && !id.includes('/') && !id.includes('\\') && id !== '..' && id !== '.';
}

/**
 * How many leading bytes of a main log we read to derive its side-menu heading. The first
 * real user prompt sits near the top (after at most the init preamble), so a bounded prefix
 * read keeps listing cheap for large libraries while still labelling the accordion (003).
 */
const TITLE_HEAD_BYTES = 128 * 1024;

/**
 * Derive a session's accordion heading from its first real user prompt (003 side menu): read
 * only the file's leading bytes, parse the complete lines, and return that prompt's summary —
 * the very text the accordion's first child shows. Returns null (heading then falls back to
 * the uuid) when the prefix holds no real prompt yet or the file can't be read; never throws.
 */
function firstPromptTitle(mainLogPath: string): string | null {
  let text: string;
  try {
    const fd = fs.openSync(mainLogPath, 'r');
    try {
      const size = fs.fstatSync(fd).size;
      const len = Math.min(size, TITLE_HEAD_BYTES);
      const buf = Buffer.alloc(len);
      fs.readSync(fd, buf, 0, len, 0);
      text = buf.toString('utf8');
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return null;
  }
  const { entries } = new JsonlParser().push(text);
  const firstReal = extractPrompts(entries).find((p) => !p.isPreamble);
  return firstReal ? firstReal.summary : null;
}

function companionDirFor(projectDir: string, sessionId: string): string | null {
  const dir = path.join(projectDir, sessionId);
  try {
    return fs.statSync(dir).isDirectory() ? dir : null;
  } catch {
    return null;
  }
}

/** List Sessions in a project directory; resolves `activeSessionId` = newest mtime. */
export function listSessions(projectDir: string): SessionsResult {
  let entries: string[];
  try {
    entries = fs.readdirSync(projectDir);
  } catch {
    return { sessions: [], activeSessionId: null };
  }

  const sessions: SessionMeta[] = [];
  for (const name of entries) {
    if (!name.endsWith('.jsonl')) continue;
    const id = name.slice(0, -'.jsonl'.length);
    const mainLogPath = path.join(projectDir, name);
    let sizeBytes = 0;
    let mtimeMs = 0;
    try {
      const st = fs.statSync(mainLogPath);
      sizeBytes = st.size;
      mtimeMs = st.mtimeMs;
    } catch {
      continue;
    }
    sessions.push({
      id,
      mainLogPath,
      companionDir: companionDirFor(projectDir, id),
      sizeBytes,
      mtimeMs,
      // Heading = first user prompt (003); a bounded prefix read keeps listing cheap.
      title: firstPromptTitle(mainLogPath),
    });
  }

  // Newest first; the first is the Active Session.
  sessions.sort((a, b) => b.mtimeMs - a.mtimeMs);
  const activeSessionId = sessions.length ? sessions[0].id : null;
  return { sessions, activeSessionId };
}

/** Build a single Session's metadata (used when a new session file appears — FR-020). */
export function buildSessionMeta(projectDir: string, sessionId: string): SessionMeta | null {
  if (!isSafeId(sessionId)) return null;
  const mainLogPath = path.join(projectDir, `${sessionId}.jsonl`);
  try {
    const st = fs.statSync(mainLogPath);
    if (!st.isFile()) return null;
    return {
      id: sessionId,
      mainLogPath,
      companionDir: companionDirFor(projectDir, sessionId),
      sizeBytes: st.size,
      mtimeMs: st.mtimeMs,
      title: firstPromptTitle(mainLogPath),
    };
  } catch {
    return null;
  }
}

/** Resolve a session's main-log path within a project, or null if the id is unsafe/missing. */
export function resolveSessionPath(projectDir: string, sessionId: string): string | null {
  if (!isSafeId(sessionId)) return null;
  const p = path.join(projectDir, `${sessionId}.jsonl`);
  try {
    return fs.statSync(p).isFile() ? p : null;
  } catch {
    return null;
  }
}
