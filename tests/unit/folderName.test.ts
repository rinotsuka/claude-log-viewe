/**
 * Unit tests for `deriveFolderName` (002 US1, FR-001/002/003/005). Pure function — no
 * Electron, no fs. Validates the three-step fallback ladder (cwd → decodedPath → id),
 * hyphen preservation (the bug's core), and the non-empty guarantee (SC-002/SC-004).
 */
import { describe, expect, it } from 'vitest';
import { deriveFolderName } from '../../electron/log/logRoot';

describe('deriveFolderName', () => {
  it('uses basename(cwd) and preserves hyphens (FR-002, SC-001)', () => {
    expect(deriveFolderName('/Users/foo/claude-log-viewer', '/anything', 'id')).toBe(
      'claude-log-viewer',
    );
  });

  it('never turns a hyphenated folder into a slash-separated path (SC-002)', () => {
    expect(deriveFolderName('/Users/foo/claude-log-viewer', '', 'id')).not.toContain('/');
  });

  it('falls back to basename(decodedPath) when cwd is null (FR-005)', () => {
    expect(deriveFolderName(null, '/Users/foo/claude/log/viewer', 'id')).toBe('viewer');
  });

  it('falls back to the encoded id when both cwd and decodedPath are empty (SC-004)', () => {
    expect(deriveFolderName(null, '', '-Users-foo-bar')).toBe('-Users-foo-bar');
  });

  it('always returns a non-empty label (SC-004)', () => {
    expect(deriveFolderName(null, '', 'x')).not.toBe('');
    expect(deriveFolderName('', '', 'x')).not.toBe('');
    expect(deriveFolderName('/', '', 'x').length).toBeGreaterThan(0);
  });

  it('keeps same-basename projects derivable to the same label (FR-004, SC-003)', () => {
    expect(deriveFolderName('/Users/a/proj', '', 'ia')).toBe('proj');
    expect(deriveFolderName('/Users/b/proj', '', 'ib')).toBe('proj');
    // (distinguishability is provided by cwd/id, not folderName — see integration test)
  });
});
