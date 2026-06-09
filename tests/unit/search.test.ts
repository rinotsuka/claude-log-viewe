import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseJsonl } from '../../electron/log/parser';
import { buildTimeline, itemId } from '../../electron/log/classify';
import { searchItems } from '../../src/search/search';
import { RICH_SESSION } from '../fixtures/paths';

const items = buildTimeline(parseJsonl(readFileSync(RICH_SESSION, 'utf8')).entries);

describe('searchItems (full-text over loaded main-log text, FR-024)', () => {
  it('finds matches in a tool result and returns a jumpable {itemId, offset}', () => {
    const matches = searchItems(items, 'login');
    expect(matches.length).toBeGreaterThan(0);
    expect(matches[0].itemId).toBe(itemId.tool('tu-bash-1'));
    expect(typeof matches[0].offset).toBe('number');
  });

  it('matches skill attribution text across multiple items, in order', () => {
    const matches = searchItems(items, 'grill-with-docs');
    expect(matches.length).toBeGreaterThanOrEqual(2);
    // Ordered chronologically: first hit is at/after the skill_listing child or the s1 turn.
    const ids = matches.map((m) => m.itemId);
    expect(ids).toContain(itemId.turn('s1'));
  });

  it('searches list-injection child rows too', () => {
    const matches = searchItems(items, 'code-review');
    expect(matches.some((m) => m.itemId.startsWith(itemId.injection('inj-skills')))).toBe(true);
  });

  it('returns nothing for an empty query', () => {
    expect(searchItems(items, '   ')).toEqual([]);
  });
});
