/**
 * Enumerate Projects from the Log Root (FR-002, FR-031). A Project is one subdirectory of
 * the root, named after the URL-encoded working-directory path. Returns `[]` for an empty,
 * missing, or unreadable root rather than throwing; {@link inspectLogRoot} classifies *why*
 * for the empty/error state (FR-031, SC-008). Node-only, unit-testable against a fixture root.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { LogRootError, Project } from '@shared/types';
import { JsonlParser } from './parser';

/** Bytes of a session head read when extracting `cwd` — the cwd sits on the first entry. */
const CWD_HEAD_BYTES = 64 * 1024;

/**
 * Best-effort, display-only decode of an encoded Project id back to a path. Claude encodes
 * the absolute cwd by replacing `/` with `-`; the encoding is lossy (a literal `-` in a
 * segment is indistinguishable), so the full encoded `id` stays the stable key (the
 * distinguishability guarantee — data-model.md §A).
 */
export function decodeProjectId(id: string): string {
  if (!id.startsWith('-')) return id;
  return '/' + id.slice(1).replace(/-/g, '/');
}

/**
 * Resolve a Project's selector label from the best available source (002 D3, FR-001/002/005).
 * Three-step fallback, each guaranteeing a non-empty result (SC-004):
 *   1. `basename(cwd)`         — the true, lossless source; preserves hyphens (FR-002).
 *   2. `basename(decodedPath)` — lossy fallback when cwd is unavailable (no hyphen guarantee).
 *   3. `id`                    — always non-empty last resort.
 */
export function deriveFolderName(cwd: string | null, decodedPath: string, id: string): string {
  if (cwd) {
    const base = path.basename(cwd);
    if (base) return base;
  }
  if (decodedPath) {
    const base = path.basename(decodedPath);
    if (base) return base;
  }
  return id;
}

/**
 * Read the head of a session `.jsonl` and return the first non-empty `cwd` it records, or
 * `null` (002 D1/D2). Only the first {@link CWD_HEAD_BYTES} are read — the cwd lives on the
 * first user/assistant entry, so a full parse is unnecessary and would be costly for large
 * sessions. Never throws: any read/parse failure yields `null` and the caller falls back.
 */
export function readFirstCwd(sessionPath: string): string | null {
  let fd: number;
  try {
    fd = fs.openSync(sessionPath, 'r');
  } catch {
    return null;
  }
  try {
    const buf = Buffer.alloc(CWD_HEAD_BYTES);
    const bytes = fs.readSync(fd, buf, 0, CWD_HEAD_BYTES, 0);
    if (bytes <= 0) return null;
    const { entries } = new JsonlParser().push(buf.toString('utf8', 0, bytes));
    for (const e of entries) {
      if (typeof e.cwd === 'string' && e.cwd.length > 0) return e.cwd;
    }
    return null;
  } catch {
    return null;
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * Validate a candidate log root for `logRoot:set` (FR-028): existence, directory-ness, and
 * readability. An existing-but-empty directory is *allowed* (it simply yields the empty
 * state) — only missing/not_dir/permission are rejected here.
 */
export function validateLogRootPath(logRoot: string): LogRootError | null {
  let stat: fs.Stats;
  try {
    stat = fs.statSync(logRoot);
  } catch {
    return { kind: 'missing', message: `Path does not exist: ${logRoot}` };
  }
  if (!stat.isDirectory()) {
    return { kind: 'not_dir', message: `Path is not a directory: ${logRoot}` };
  }
  try {
    fs.readdirSync(logRoot);
  } catch {
    return { kind: 'permission', message: `Directory is not readable: ${logRoot}` };
  }
  return null;
}

/** Validate the root; returns a typed error or null if it holds at least one Project. */
export function inspectLogRoot(logRoot: string): LogRootError | null {
  let stat: fs.Stats;
  try {
    stat = fs.statSync(logRoot);
  } catch {
    return { kind: 'missing', message: `Log root does not exist: ${logRoot}` };
  }
  if (!stat.isDirectory()) {
    return { kind: 'not_dir', message: `Log root is not a directory: ${logRoot}` };
  }
  let names: string[];
  try {
    names = fs.readdirSync(logRoot);
  } catch {
    return { kind: 'permission', message: `Log root is not readable: ${logRoot}` };
  }
  const hasProject = names.some((name) => {
    try {
      return fs.statSync(path.join(logRoot, name)).isDirectory();
    } catch {
      return false;
    }
  });
  return hasProject ? null : { kind: 'empty', message: `No projects found in: ${logRoot}` };
}

function projectStats(projectDir: string): {
  sessionCount: number;
  lastActivityAt: number;
  newestSessionPath: string | null;
} {
  let entries: string[];
  try {
    entries = fs.readdirSync(projectDir);
  } catch {
    return { sessionCount: 0, lastActivityAt: 0, newestSessionPath: null };
  }
  let sessionCount = 0;
  let lastActivityAt = 0;
  let newestSessionPath: string | null = null;
  for (const name of entries) {
    if (!name.endsWith('.jsonl')) continue;
    sessionCount += 1;
    const full = path.join(projectDir, name);
    try {
      const m = fs.statSync(full).mtimeMs;
      if (m > lastActivityAt || newestSessionPath === null) {
        lastActivityAt = m;
        newestSessionPath = full;
      }
    } catch {
      /* ignore unreadable session file */
    }
  }
  return { sessionCount, lastActivityAt, newestSessionPath };
}

/** List Projects under the Log Root; `[]` on any empty/missing/unreadable condition. */
export function listProjects(logRoot: string): Project[] {
  let names: string[];
  try {
    names = fs.readdirSync(logRoot);
  } catch {
    return [];
  }
  const projects: Project[] = [];
  for (const id of names) {
    const projectDir = path.join(logRoot, id);
    try {
      if (!fs.statSync(projectDir).isDirectory()) continue;
    } catch {
      continue;
    }
    const { sessionCount, lastActivityAt, newestSessionPath } = projectStats(projectDir);
    const decodedPath = decodeProjectId(id);
    const cwd = newestSessionPath ? readFirstCwd(newestSessionPath) : null;
    const folderName = deriveFolderName(cwd, decodedPath, id);
    projects.push({ id, folderName, cwd, decodedPath, sessionCount, lastActivityAt });
  }
  // Most-recently-active first.
  projects.sort((a, b) => b.lastActivityAt - a.lastActivityAt);
  return projects;
}
