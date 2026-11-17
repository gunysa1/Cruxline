import { describe, it, expect } from 'vitest';
import { athleteIdentity, blockForSave, newEmptyBlock, newRow, resizeBlockWeeks, groupRowsByCategory, currentWeekIndex, MAX_BLOCK_WEEKS, savedBlockIdFromKey } from './blockEdit';
import type { PlannerBlock } from './types';

const base = (): PlannerBlock => ({
  id: 'b', teamId: 't', coachId: 'c', athleteId: 'a', athleteUid: 'u', assignedUids: ['u'],
  title: 'x', startDate: '2026-11-01', weekCount: 2, weekLabels: ['W1', 'W2'],
  rows: [{ id: 'r1', category: 'Fingers', exercise: 'Hang', group: 'g', sessionType: 'Strength', targets: ['a', 'b'], timesPerWeek: [1, 2] }],
});

describe('blockEdit', () => {
  it('newEmptyBlock snaps to Sunday and sizes labels', () => {
    const b = newEmptyBlock({ id: 'a1', linkedUid: 'u1' }, '2026-11-18', 4);
    expect(b.startDate).toBe('2026-11-15');
    expect(b.weekCount).toBe(4);
    expect(b.weekLabels).toEqual(['W1', 'W2', 'W3', 'W4']);
    expect(b.assignedUids).toEqual(['u1']);
    expect(b.rows).toEqual([]);
  });
  it('newEmptyBlock has no assignedUids when unlinked', () => {
    expect(newEmptyBlock({ id: 'a1', linkedUid: '' }, '2026-11-15', 4).assignedUids).toEqual([]);
  });
  it('newRow sizes arrays', () => {
    const r = newRow(3, 'Strength');
    expect(r.targets).toEqual(['', '', '']);
    expect(r.timesPerWeek).toEqual([0, 0, 0]);
  });
  it('grows and shrinks weeks, keeping rows aligned', () => {
    const grown = resizeBlockWeeks(base(), 4);
    expect(grown.weekLabels).toEqual(['W1', 'W2', 'W3', 'W4']);
    expect(grown.rows[0].targets).toEqual(['a', 'b', '', '']);
    expect(grown.rows[0].timesPerWeek).toEqual([1, 2, 0, 0]);
    const shrunk = resizeBlockWeeks(grown, 1);
    expect(shrunk.weekLabels).toEqual(['W1']);
    expect(shrunk.rows[0].targets).toEqual(['a']);
  });
  it('clamps week count to 1..MAX', () => {
    expect(resizeBlockWeeks(base(), 0).weekCount).toBe(1);
    expect(resizeBlockWeeks(base(), 99).weekCount).toBe(MAX_BLOCK_WEEKS);
  });
  it('groups rows by category preserving order', () => {
    const rows = [
      { ...newRow(1, 'Strength'), id: '1', category: 'A' },
      { ...newRow(1, 'Strength'), id: '2', category: 'B' },
      { ...newRow(1, 'Strength'), id: '3', category: 'A' },
    ];
    const g = groupRowsByCategory(rows);
    expect(g.map((x) => x.category)).toEqual(['A', 'B']);
    expect(g[0].rows.map((r) => r.id)).toEqual(['1', '3']);
  });
  it('currentWeekIndex', () => {
    expect(currentWeekIndex(base(), '2026-11-08')).toBe(1);
    expect(currentWeekIndex(base(), '2026-11-22')).toBeNull();
  });
  it('savedBlockIdFromKey', () => {
    expect(savedBlockIdFromKey('a1|blk_x')).toBe('blk_x');
    expect(savedBlockIdFromKey('a1|new')).toBeNull();
    expect(savedBlockIdFromKey('')).toBeNull();
  });
  it('athleteIdentity follows the current link', () => {
    expect(athleteIdentity({ id: 'a1', linkedUid: 'u2' })).toEqual({ athleteId: 'a1', athleteUid: 'u2', assignedUids: ['u2'] });
    expect(athleteIdentity({ id: 'a1', linkedUid: '' })).toEqual({ athleteId: 'a1', athleteUid: '', assignedUids: [] });
  });
  it('blockForSave replaces a stale uid with the current link', () => {
    const b = base();
    expect(blockForSave(b, { id: 'a', linkedUid: 'new' })).toMatchObject({ athleteUid: 'new', assignedUids: ['new'], title: 'x', rows: b.rows });
    expect(blockForSave(b, { id: 'a', linkedUid: '' })).toMatchObject({ athleteUid: '', assignedUids: [] });
    expect(b.athleteUid).toBe('u');
  });
});
