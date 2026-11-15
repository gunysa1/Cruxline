import { describe, it, expect } from 'vitest';
import { weekStart, addDays, weekDates, blockWeekIndex, durationFromTimes } from './dates';

describe('planner dates', () => {
  it('weekStart returns the Sunday on or before', () => {
    expect(weekStart('2026-11-18')).toBe('2026-11-15');
    expect(weekStart('2026-11-15')).toBe('2026-11-15');
    expect(weekStart('2026-11-21')).toBe('2026-11-15');
  });
  it('addDays handles month and DST boundaries', () => {
    expect(addDays('2026-10-31', 1)).toBe('2026-11-01');
    expect(addDays('2026-03-27', 1)).toBe('2026-03-28');
    expect(addDays('2026-11-01', -1)).toBe('2026-10-31');
  });
  it('weekDates returns 7 dates', () => {
    expect(weekDates('2026-11-15')).toEqual([
      '2026-11-15', '2026-11-16', '2026-11-17', '2026-11-18',
      '2026-11-19', '2026-11-20', '2026-11-21',
    ]);
  });
  it('blockWeekIndex is 0-based and null outside the block', () => {
    const b = { startDate: '2026-11-01', weekCount: 4 };
    expect(blockWeekIndex(b, '2026-11-01')).toBe(0);
    expect(blockWeekIndex(b, '2026-11-15')).toBe(2);
    expect(blockWeekIndex(b, '2026-11-22')).toBe(3);
    expect(blockWeekIndex(b, '2026-11-29')).toBeNull();
    expect(blockWeekIndex(b, '2026-10-25')).toBeNull();
  });
});

describe('durationFromTimes', () => {
  it('returns minutes between start and end', () => {
    expect(durationFromTimes('08:00', '10:00')).toBe(120);
    expect(durationFromTimes('17:15', '18:00')).toBe(45);
  });
  it('is null when a time is missing or invalid', () => {
    expect(durationFromTimes('', '')).toBeNull();
    expect(durationFromTimes('08:00', '')).toBeNull();
    expect(durationFromTimes('', '10:00')).toBeNull();
    expect(durationFromTimes('8am', '10:00')).toBeNull();
  });
  it('is null when end is not after start', () => {
    expect(durationFromTimes('10:00', '10:00')).toBeNull();
    expect(durationFromTimes('10:00', '08:00')).toBeNull();
  });
});
