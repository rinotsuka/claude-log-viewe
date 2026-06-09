/**
 * Enumerate Sessions for a Project and resolve the Active Session (FR-003, FR-004).
 * A Session is a `<uuid>.jsonl` main log, optionally with a sibling `<uuid>/` companion
 * directory. The Active Session is the most-recently-modified one (`argmax(mtimeMs)`).
 * Node-only, unit-testable against a fixture project directory.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { SessionMeta } from '@shared/types';

export interface SessionsResult {
  sessions: SessionMeta[];
  activeSessionId: string | null;
}

/** Reject a project/session id that is not a plain directory entry (path-traversal guard). */
export function isSafeId(id: string): boolean {
  return id.length > 0 && !id.includes('/') && !id.includes('\\') && id !== '..' && id !== '.';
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
      title: null, // derived lazily on open; listing stays cheap for large libraries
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
      title: null,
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
