import { describe, it, expect } from 'vitest';
import { draftWeek, slotOverlaps } from './draftWeek';
import { weekDates } from './dates';
import type {
  AthletePlanning, BlockRow, LoadRule, PlannedSession, PlannerBlock, PlannerWeek, TrainingSlot,
} from './types';

const SUN = '2026-11-15'; // week index 2 of a block starting 2026-11-01
const dates = weekDates(SUN);

const slot = (dayIndex: number, place = 'Monkeys'): TrainingSlot =>
  ({ dayIndex, startTime: '18:00', endTime: '20:00', place, label: 'Evening' });

const row = (id: string, group: string, times: number, over: Partial<BlockRow> = {}): BlockRow => ({
  id, category: group, exercise: `Ex ${id}`, group, sessionType: 'Strength',
  targets: ['a', 'b', 'T', 'd'], timesPerWeek: [0, 0, times, 0], ...over,
});

const block = (rows: BlockRow[]): PlannerBlock =>
  ({ id: 'b', teamId: 't', coachId: 'c', athleteId: 'a', athleteUid: 'u', assignedUids: [], title: 'B',
    startDate: '2026-11-01', weekCount: 4, weekLabels: [], rows });

const planning = (slots: TrainingSlot[], rules: LoadRule[] = [], max = 2): AthletePlanning =>
  ({ id: 'p', teamId: 't', coachId: 'c', athleteId: 'a', slots, rules, maxGroupsPerSession: max, googleCalendarId: '' });

const week = (patch: (d: PlannerWeek['days']) => void): PlannerWeek => {
  const days = dates.map((date) => ({ date, isRest: false, context: [] as PlannerWeek['days'][0]['context'] }));
  patch(days);
  return { id: 'w', teamId: 't', coachId: 'c', athleteId: 'a', athleteUid: 'u', assignedUids: [], startDate: SUN,
    days, weeklyGoals: '', weeklyCoachNotes: '', weeklyStrengthSummary: '' };
};

const run = (rows: BlockRow[], slots: TrainingSlot[], rules: LoadRule[] = [], opts: {
  week?: PlannerWeek | null; max?: number; confirmed?: PlannedSession[]; sunday?: string } = {}) =>
  draftWeek({ block: block(rows), week: opts.week ?? null, sunday: opts.sunday ?? SUN,
    planning: planning(slots, rules, opts.max ?? 2), confirmed: opts.confirmed ?? [] });

const dayOf = (s: { date: string }) => dates.indexOf(s.date);

describe('draftWeek', () => {
  it('outside block -> outsideBlock warning, no sessions', () => {
    const r = run([row('r1', 'endurance', 2)], [slot(1)], [], { sunday: '2026-12-20' });
    expect(r.sessions).toEqual([]);
    expect(r.warnings.map((w) => w.kind)).toEqual(['outsideBlock']);
    expect(r.warnings[0]).toMatchObject({ kind: 'outsideBlock', sunday: '2026-12-20' });
  });
  it('null block does not throw', () => {
    const r = draftWeek({ block: null, week: null, sunday: SUN, planning: planning([slot(1)]), confirmed: [] });
    expect(r.warnings[0].kind).toBe('outsideBlock');
  });
  it('places a row twice on different days', () => {
    const r = run([row('r1', 'endurance', 2)], [slot(0), slot(1), slot(2)]);
    expect(r.sessions).toHaveLength(2);
    expect(new Set(r.sessions.map((s) => s.date)).size).toBe(2);
    expect(r.sessions[0].prescription).toBe('Ex r1 — T');
    expect(r.sessions[0].title).toBe('Monkeys');
  });
  it('respects maxConsecutive 3', () => {
    const rows = [row('r1', 'a', 5)];
    const r = run(rows, [0, 1, 2, 3, 4].map((d) => slot(d)), [{ type: 'maxConsecutive', days: 3 }]);
    const idx = r.sessions.map(dayOf).sort();
    let best = 1, cur = 1;
    for (let i = 1; i < idx.length; i++) { cur = idx[i] === idx[i - 1] + 1 ? cur + 1 : 1; best = Math.max(best, cur); }
    expect(best).toBeLessThanOrEqual(3);
    expect(r.warnings.some((w) => w.kind === 'unmetTarget')).toBe(true);
  });
  it('notDayAfter campus/endurance', () => {
    const rows = [row('e', 'endurance', 2), row('c', 'campus', 2)];
    const r = run(rows, [0, 1, 2, 3, 4].map((d) => slot(d)),
      [{ type: 'notDayAfter', group: 'campus', afterGroup: 'endurance' }]);
    const enduranceDays = r.sessions.filter((s) => s.rowIds.includes('e')).map(dayOf);
    for (const s of r.sessions.filter((x) => x.rowIds.includes('c'))) {
      expect(enduranceDays).not.toContain(dayOf(s) - 1);
    }
  });
  it('taper before competition leaves Friday empty', () => {
    const w = week((d) => { d[6].context.push({ kind: 'competition', label: 'Comp', startTime: '', endTime: '' }); });
    const r = run([row('r1', 'a', 5)], [0, 1, 2, 4, 5].map((d) => slot(d)),
      [{ type: 'taperBeforeCompetition', days: 1 }], { week: w });
    expect(r.sessions.map(dayOf)).not.toContain(5);
    expect(r.sessions.length).toBe(4);
  });
  it('fingers+pulling share a session when max groups is 2', () => {
    const r = run([row('f', 'fingers', 1), row('p', 'pulling', 1)], [slot(1), slot(2)]);
    expect(r.sessions).toHaveLength(1);
    expect(r.sessions[0].rowIds.sort()).toEqual(['f', 'p']);
  });
  it('max groups 1 splits them', () => {
    const r = run([row('f', 'fingers', 1), row('p', 'pulling', 1)], [slot(1), slot(2)], [], { max: 1 });
    expect(r.sessions).toHaveLength(2);
  });
  it('unmetTarget names the row', () => {
    const r = run([row('r1', 'a', 3)], [slot(1)]);
    expect(r.sessions).toHaveLength(1);
    const w = r.warnings.find((x) => x.kind === 'unmetTarget');
    expect(w).toMatchObject({ kind: 'unmetTarget', rowId: 'r1', exercise: 'Ex r1', placed: 1, needed: 3 });
    expect(w?.message).toContain('Ex r1');
  });
  it('rest day gets nothing', () => {
    const w = week((d) => { d[3].isRest = true; });
    const r = run([row('r1', 'a', 4)], [1, 2, 3, 4].map((d) => slot(d)), [], { week: w });
    expect(r.sessions.map(dayOf)).not.toContain(3);
  });
  it('does not throw on empty rows, zero slots, short timesPerWeek', () => {
    expect(run([], []).sessions).toEqual([]);
    expect(run([row('r1', 'a', 1)], []).warnings.some((w) => w.kind === 'unmetTarget')).toBe(true);
    const short = row('r2', 'a', 1, { timesPerWeek: [1], targets: [] });
    expect(() => run([short], [slot(1)])).not.toThrow();
    expect(run([short], [slot(1)]).sessions).toEqual([]);
  });
  it('is deterministic', () => {
    const rows = [row('a', 'x', 2), row('b', 'y', 2), row('c', 'z', 1)];
    const s = [0, 1, 2, 3].map((d) => slot(d));
    expect(run(rows, s)).toEqual(run(rows, s));
  });
  it('confirmed sessions count toward consecutive days and ignore deleted', () => {
    const conf = (date: string, status: 'confirmed' | 'deleted') =>
      ({ date, status, rowIds: [], sessionType: 'Strength' }) as unknown as PlannedSession;
    const confirmed = [conf(dates[0], 'confirmed'), conf(dates[1], 'confirmed'), conf(dates[2], 'confirmed'), conf(dates[4], 'deleted')];
    const r = run([row('r1', 'a', 2)], [slot(3), slot(4)], [{ type: 'maxConsecutive', days: 3 }], { confirmed });
    expect(r.sessions.map(dayOf)).toEqual([4]);
    expect(r.warnings.some((w) => w.kind === 'unmetTarget')).toBe(true);
  });
  it('flags ruleViolation caused by confirmed sessions', () => {
    const conf = (date: string) => ({ date, status: 'confirmed', rowIds: [], sessionType: 'Strength' }) as unknown as PlannedSession;
    const r = run([], [], [{ type: 'maxConsecutive', days: 2 }], { confirmed: [conf(dates[0]), conf(dates[1]), conf(dates[2])] });
    expect(r.warnings.filter((w) => w.kind === 'ruleViolation')).toEqual([
      expect.objectContaining({ kind: 'ruleViolation', rule: 'maxConsecutive', days: 2, date: dates[0] }),
    ]);
  });
  it('flags a notDayAfter violation with its groups and date', () => {
    const conf = (date: string, sessionType: string) =>
      ({ date, status: 'confirmed', rowIds: [], sessionType }) as unknown as PlannedSession;
    const r = run([], [], [{ type: 'notDayAfter', group: 'Strength', afterGroup: 'Endurance' }], {
      confirmed: [conf(dates[0], 'Endurance'), conf(dates[1], 'Strength')],
    });
    expect(r.warnings).toEqual([
      expect.objectContaining({ kind: 'ruleViolation', rule: 'notDayAfter', group: 'Strength', afterGroup: 'Endurance', date: dates[1] }),
    ]);
  });
  describe('re-draft after a partial confirm', () => {
    const confirmedAt = (dayIndex: number, rowIds: string[], over: Partial<PlannedSession> = {}) =>
      ({ id: `c${dayIndex}`, date: dates[dayIndex], status: 'confirmed', rowIds, sessionType: 'Strength',
        startTime: '18:00', endTime: '20:00', place: 'Monkeys', ...over }) as unknown as PlannedSession;

    it('1 of 2 endurance placements confirmed -> drafts only 1 more, on another day', () => {
      const first = run([row('e', 'endurance', 2)], [slot(1), slot(3), slot(5)]);
      expect(first.sessions).toHaveLength(2);
      const keep = first.sessions[0];
      const r = run([row('e', 'endurance', 2)], [slot(1), slot(3), slot(5)], [], {
        confirmed: [confirmedAt(dayOf(keep), ['e'])],
      });
      expect(r.sessions).toHaveLength(1);
      expect(r.sessions[0].rowIds).toEqual(['e']);
      expect(r.sessions[0].date).not.toBe(keep.date);
      expect(r.warnings.filter((w) => w.kind === 'unmetTarget')).toEqual([]);
    });

    it('all placements confirmed -> nothing drafted for that row', () => {
      const r = run([row('e', 'endurance', 1)], [slot(1), slot(3)], [], { confirmed: [confirmedAt(1, ['e'])] });
      expect(r.sessions).toEqual([]);
    });

    it('a slot occupied by a confirmed session is not reused', () => {
      // Slot on day 1 is taken by a confirmed (unrelated-row) session at an overlapping time.
      const r = run([row('f', 'fingers', 1)], [slot(1), slot(3)], [], {
        confirmed: [confirmedAt(1, ['other'], { startTime: '19:00', endTime: '21:00' })],
      });
      expect(r.sessions.map(dayOf)).toEqual([3]);
    });

    it('a non-overlapping confirmed session leaves the slot free', () => {
      const r = run([row('f', 'fingers', 1)], [slot(1), slot(3)], [], {
        confirmed: [confirmedAt(1, ['other'], { startTime: '07:00', endTime: '08:00' })],
      });
      expect(r.sessions.map(dayOf)).toEqual([1]);
    });

    it('all-day confirmed session occupies a same-date slot at the same place only', () => {
      const allDay = (place: string) => confirmedAt(1, ['other'], { startTime: '', endTime: '', place });
      expect(run([row('f', 'fingers', 1)], [slot(1), slot(3)], [], { confirmed: [allDay('Monkeys')] }).sessions.map(dayOf)).toEqual([3]);
      expect(run([row('f', 'fingers', 1)], [slot(1), slot(3)], [], { confirmed: [allDay('Crag')] }).sessions.map(dayOf)).toEqual([1]);
    });

    it('deleted confirmed sessions neither count nor occupy', () => {
      const r = run([row('e', 'endurance', 1)], [slot(1)], [], { confirmed: [confirmedAt(1, ['e'], { status: 'deleted' })] });
      expect(r.sessions.map(dayOf)).toEqual([1]);
    });

    it('unmetTarget counts confirmed placements', () => {
      const r = run([row('e', 'endurance', 3)], [slot(1), slot(3)], [], { confirmed: [confirmedAt(1, ['e'])] });
      expect(r.sessions.map(dayOf)).toEqual([3]);
      expect(r.warnings.find((w) => w.kind === 'unmetTarget')).toMatchObject({ placed: 2, needed: 3 });
    });

    it('slotOverlaps', () => {
      const s = { startTime: '18:00', endTime: '20:00', place: 'Gym' };
      expect(slotOverlaps(s, { startTime: '19:59', endTime: '21:00', place: 'X' })).toBe(true);
      expect(slotOverlaps(s, { startTime: '20:00', endTime: '21:00', place: 'Gym' })).toBe(false);
      expect(slotOverlaps({ ...s, startTime: '', endTime: '' }, { startTime: '07:00', endTime: '08:00', place: ' gym ' })).toBe(true);
    });
  });
});
