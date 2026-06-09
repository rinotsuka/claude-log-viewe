/**
 * Enumerate Projects from the Log Root (FR-002, FR-031). A Project is one subdirectory of
 * the root, named after the URL-encoded working-directory path. Returns `[]` for an empty,
 * missing, or unreadable root rather than throwing; {@link inspectLogRoot} classifies *why*
 * for the empty/error state (FR-031, SC-008). Node-only, unit-testable against a fixture root.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { LogRootError, Project } from '@shared/types';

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

function projectStats(projectDir: string): { sessionCount: number; lastActivityAt: number } {
  let entries: string[];
  try {
    entries = fs.readdirSync(projectDir);
  } catch {
    return { sessionCount: 0, lastActivityAt: 0 };
  }
  let sessionCount = 0;
  let lastActivityAt = 0;
  for (const name of entries) {
    if (!name.endsWith('.jsonl')) continue;
    sessionCount += 1;
    try {
      const m = fs.statSync(path.join(projectDir, name)).mtimeMs;
      if (m > lastActivityAt) lastActivityAt = m;
    } catch {
      /* ignore unreadable session file */
    }
  }
  return { sessionCount, lastActivityAt };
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
    const { sessionCount, lastActivityAt } = projectStats(projectDir);
    projects.push({ id, decodedPath: decodeProjectId(id), sessionCount, lastActivityAt });
  }
  // Most-recently-active first.
  projects.sort((a, b) => b.lastActivityAt - a.lastActivityAt);
  return projects;
}
