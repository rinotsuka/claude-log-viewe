import { mkdtempSync, writeFileSync, appendFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readAppendedEntries } from '../../electron/log/tail';

let dir: string;
let file: string;

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'clv-tail-'));
  file = join(dir, 'session.jsonl');
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const line = (uuid: string) =>
  JSON.stringify({
    uuid,
    parentUuid: null,
    type: 'user',
    message: { role: 'user', content: [{ type: 'text', text: uuid }] },
  }) + '\n';

describe('readAppendedEntries (byte-offset tailing, D6/D7)', () => {
  it('returns all complete entries from offset 0', () => {
    writeFileSync(file, line('a') + line('b'));
    const r = readAppendedEntries(file, 0);
    expect(r.entries.map((e) => e.uuid)).toEqual(['a', 'b']);
    expect(r.endOffset).toBe(Buffer.byteLength(line('a') + line('b')));
  });

  it('returns ONLY newly-appended entries on the next read', () => {
    const first = readAppendedEntries(file, 0);
    appendFileSync(file, line('c'));
    const r = readAppendedEntries(file, first.endOffset);
    expect(r.entries.map((e) => e.uuid)).toEqual(['c']);
  });

  it('buffers an incomplete trailing line until its newline arrives (D7)', () => {
    const base = readAppendedEntries(file, 0).endOffset;
    appendFileSync(file, '{"uuid":"d","type":"assist'); // partial, no newline
    const partial = readAppendedEntries(file, base);
    expect(partial.entries).toHaveLength(0);
    expect(partial.endOffset).toBe(base); // offset does not advance past the partial line

    appendFileSync(file, 'ant","parentUuid":null}\n'); // complete it
    const completed = readAppendedEntries(file, base);
    expect(completed.entries.map((e) => e.uuid)).toEqual(['d']);
  });

  it('signals a reset (offset 0) when the file shrinks', () => {
    const r = readAppendedEntries(file, 10_000_000);
    expect(r.endOffset).toBe(0);
    expect(r.entries).toHaveLength(0);
  });
});
