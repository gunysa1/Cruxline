import { describe, it, expect } from 'vitest';
import { mergeAthleteDays, athletePainDays, buildCoachInlineDays } from './legacy';
import type { AthleteDay } from './types';
import type { WeeklyCalendarBlock, WeeklyCalendarDay } from '../types/climbing';

const day = (date: string, patch: Partial<WeeklyCalendarDay> = {}): WeeklyCalendarDay => ({
  dayIndex: 0,
  date,
  blocks: [],
  amSession: '',
  pmSession: '',
  gradeRange: '',
  dailyGoal: 'coach goal',
  athleteSummary: 'legacy summary',
  hasPainFlag: false,
  painNote: '',
  ...patch,
});

const ad = (date: string, patch: Partial<AthleteDay> = {}): AthleteDay => ({
  id: `a1_${date}`,
  teamId: 't',
  coachId: 'c',
  athleteId: 'a1',
  athleteUid: 'u1',
  date,
  goal: '',
  summary: 'new summary',
  readiness: null,
  hasPainFlag: false,
  painNote: '',
  ...patch,
});

const cal = (id: string, target: string, days: WeeklyCalendarDay[]): WeeklyCalendarBlock =>
  ({ id, title: `Cal ${id}`, targetAthleteId: target, days }) as WeeklyCalendarBlock;

describe('mergeAthleteDays', () => {
  it('falls back to legacy fields when no athleteDays doc exists', () => {
    const d = day('2026-11-15');
    expect(mergeAthleteDays([d], [])).toEqual([d]);
  });

  it('overlays athleteDays summary/pain and keeps coach goal when goal is empty', () => {
    const [m] = mergeAthleteDays(
      [day('2026-11-15')],
      [ad('2026-11-15', { hasPainFlag: true, painNote: 'finger' })]
    );
    expect(m.athleteSummary).toBe('new summary');
    expect(m.hasPainFlag).toBe(true);
    expect(m.painNote).toBe('finger');
    expect(m.dailyGoal).toBe('coach goal');
  });

  it('uses athleteDays goal when set', () => {
    const [m] = mergeAthleteDays([day('2026-11-15')], [ad('2026-11-15', { goal: 'mine' })]);
    expect(m.dailyGoal).toBe('mine');
  });
});

describe('athletePainDays', () => {
  it('combines legacy flags and athleteDays flags without double counting', () => {
    const calendars = [
      cal('c1', 'a1', [
        day('2026-11-15', { hasPainFlag: true, painNote: 'legacy' }),
        day('2026-11-16', { hasPainFlag: true }),
      ]),
      cal('c2', 'all', [day('2026-11-20')]),
    ];
    const days = [
      ad('2026-11-16', { hasPainFlag: false }), // athlete cleared the legacy flag
      ad('2026-11-20', { hasPainFlag: true, painNote: 'elbow' }), // on a squad calendar
      ad('2026-11-21', { hasPainFlag: true }), // on no calendar
      { ...ad('2026-11-22', { hasPainFlag: true }), athleteId: 'a2' },
    ];
    const res = athletePainDays('a1', calendars, days, true);
    expect(res.map((r) => r.date)).toEqual(['2026-11-21', '2026-11-20', '2026-11-15']);
    expect(res.find((r) => r.date === '2026-11-20')?.calendarTitle).toBe('Cal c2');
    expect(res.find((r) => r.date === '2026-11-20')?.painNote).toBe('elbow');
  });

  it('ignores squad calendar legacy flags when includeSquad is false', () => {
    const calendars = [cal('c2', 'all', [day('2026-11-20', { hasPainFlag: true })])];
    expect(athletePainDays('a1', calendars, [], false)).toEqual([]);
    expect(athletePainDays('a1', calendars, [], true)).toHaveLength(1);
  });
});

describe('buildCoachInlineDays', () => {
  it('never writes athlete overlay values into a squad calendar', () => {
    const legacy = [day('2026-11-15'), day('2026-11-16')];
    const overlay = [ad('2026-11-15', { summary: 'A private', hasPainFlag: true, painNote: 'A pain' })];
    const draft = mergeAthleteDays(legacy, overlay); // what the coach sees filtered to athlete A
    const payload = buildCoachInlineDays(legacy, draft, overlay);
    expect(payload[0].athleteSummary).toBe('legacy summary');
    expect(payload[0].hasPainFlag).toBe(false);
    expect(payload[0].painNote).toBe('');
    expect(payload).toEqual(legacy);
  });

  it('patches coach edits on days without an overlay', () => {
    const legacy = [day('2026-11-15'), day('2026-11-16')];
    const overlay = [ad('2026-11-15', { summary: 'A private' })];
    const draft = mergeAthleteDays(legacy, overlay).map((d) =>
      d.date === '2026-11-16' ? { ...d, athleteSummary: 'coach edit', hasPainFlag: true, painNote: 'n' } : d
    );
    const payload = buildCoachInlineDays(legacy, draft, overlay);
    expect(payload[0]).toEqual(legacy[0]);
    expect(payload[1]).toEqual({ ...legacy[1], athleteSummary: 'coach edit', hasPainFlag: true, painNote: 'n' });
  });

  it('ignores non-inline fields from the draft', () => {
    const legacy = [day('2026-11-15')];
    const draft = [{ ...legacy[0], dailyGoal: 'overlay goal', blocks: ['x'] }];
    expect(buildCoachInlineDays(legacy, draft, [])).toEqual(legacy);
  });
});
