/**
 * Live tailing + new-session detection (D6, FR-018, FR-020). The pure
 * {@link readAppendedEntries} reads only the bytes appended since a tracked offset and
 * returns the newly-completed Entries — an incomplete trailing line is left unconsumed
 * (the offset does not advance past it) so it is re-read intact once its newline arrives
 * (D7). {@link SessionFollower} drives that from `chokidar` change events and watches the
 * project directory for new session files + Active-Session changes.
 */
import fs from 'node:fs';
import path from 'node:path';
import chokidar, { type FSWatcher } from 'chokidar';
import type { Entry, SessionMeta } from '@shared/types';
import { JsonlParser } from './parser';
import { buildSessionMeta, listSessions } from './sessions';

export interface AppendResult {
  entries: Entry[];
  /** New byte offset = start of the (still-incomplete) trailing line. */
  endOffset: number;
  skippedLines: number;
}

/**
 * Read bytes appended to `mainLogPath` since `offset`; parse only the complete lines. The
 * returned `endOffset` advances past consumed complete lines but stops before any partial
 * trailing line, so the next read re-reads that line in full (no split-line corruption).
 */
export function readAppendedEntries(mainLogPath: string, offset: number): AppendResult {
  let size: number;
  try {
    size = fs.statSync(mainLogPath).size;
  } catch {
    return { entries: [], endOffset: offset, skippedLines: 0 };
  }
  // File shrank (truncated/rotated): signal a reset by reporting offset 0.
  if (size < offset) return { entries: [], endOffset: 0, skippedLines: 0 };
  if (size === offset) return { entries: [], endOffset: offset, skippedLines: 0 };

  const len = size - offset;
  const buf = Buffer.alloc(len);
  const fd = fs.openSync(mainLogPath, 'r');
  try {
    fs.readSync(fd, buf, 0, len, offset);
  } finally {
    fs.closeSync(fd);
  }
  const chunk = buf.toString('utf8');
  const lastNl = chunk.lastIndexOf('\n');
  if (lastNl < 0) {
    // No complete line yet — leave the offset where it is and wait for more bytes.
    return { entries: [], endOffset: offset, skippedLines: 0 };
  }
  const complete = chunk.slice(0, lastNl + 1);
  const consumed = Buffer.byteLength(complete, 'utf8');
  const { entries, skippedLines } = new JsonlParser().push(complete);
  return { entries, endOffset: offset + consumed, skippedLines };
}

export interface TailEmitter {
  delta(sessionId: string, entries: Entry[], endOffset: number, skippedLines: number): void;
  newFile(projectId: string, session: SessionMeta): void;
  activeChanged(projectId: string, activeSessionId: string): void;
}

export interface FollowState {
  projectId: string;
  sessionId: string;
  projectDir: string;
  mainLogPath: string;
  startOffset: number;
}

/**
 * Follows one session file (byte-offset tailing) and watches its project directory for
 * new session files and Active-Session changes. One watcher per followed session.
 */
export class SessionFollower {
  private offset: number;
  private activeId: string | null;
  private readonly watcher: FSWatcher;
  private readonly ready: Promise<void>;

  constructor(
    private readonly state: FollowState,
    private readonly emit: TailEmitter,
    watchOptions: Record<string, unknown> = {},
  ) {
    this.offset = state.startOffset;
    this.activeId = state.sessionId;
    this.watcher = chokidar.watch(state.projectDir, {
      ignoreInitial: true,
      depth: 0,
      persistent: true,
      ...watchOptions,
    });
    this.ready = new Promise((resolve) => this.watcher.once('ready', () => resolve()));
    this.watcher.on('change', (p) => this.onChange(p));
    this.watcher.on('add', (p) => this.onAdd(p));
  }

  /** Resolves once the watcher has finished its initial scan (deterministic for tests). */
  whenReady(): Promise<void> {
    return this.ready;
  }

  /** Current parsed-EOF offset (used to resume after a follow toggle). */
  get currentOffset(): number {
    return this.offset;
  }

  private onChange(changedPath: string): void {
    if (path.resolve(changedPath) === path.resolve(this.state.mainLogPath)) {
      const r = readAppendedEntries(this.state.mainLogPath, this.offset);
      if (r.endOffset === 0 && this.offset > 0) {
        this.offset = 0; // truncated/rotated — restart from the top on the next change
        return;
      }
      this.offset = r.endOffset;
      if (r.entries.length > 0 || r.skippedLines > 0) {
        this.emit.delta(this.state.sessionId, r.entries, r.endOffset, r.skippedLines);
      }
    }
    this.maybeActiveChanged();
  }

  private onAdd(addedPath: string): void {
    if (!addedPath.endsWith('.jsonl')) return;
    const sessionId = path.basename(addedPath, '.jsonl');
    const meta = buildSessionMeta(this.state.projectDir, sessionId);
    if (meta) this.emit.newFile(this.state.projectId, meta);
    this.maybeActiveChanged();
  }

  private maybeActiveChanged(): void {
    const { activeSessionId } = listSessions(this.state.projectDir);
    if (activeSessionId && activeSessionId !== this.activeId) {
      this.activeId = activeSessionId;
      this.emit.activeChanged(this.state.projectId, activeSessionId);
    }
  }

  close(): void {
    void this.watcher.close();
  }
}
