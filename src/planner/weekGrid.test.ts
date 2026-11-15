import { describe, it, expect } from 'vitest';
import {
  DEFAULT_PLANNING,
  draftIdsInWeek,
  formFromSession,
  formToPatch,
  isValidTime,
  newSessionForm,
  planningOrDefault,
  sessionsByDate,
  setDayContext,
  toggleRest,
  validateContextItem,
  weekOrEmpty,
} from './weekGrid';
import type { PlannedSession, PlannerWeek } from './types';

const SUN = '2026-11-15';

const sess = (id: string, date: string, startTime = '', extra: Partial<PlannedSession> = {}): PlannedSession => ({
  id, teamId: 't', coachId: 'c', athleteId: 'a', athleteUid: 'u', date, startTime, endTime: '',
  place: '', title: id, sessionType: 'Strength', rowIds: [], prescription: '', gradeRange: '',
  status: 'draft', sync: { state: 'none', eventId: '', error: '', syncedHash: '' }, ...extra,
});

const week = (): PlannerWeek => ({
  id: 'a_2026-11-15', teamId: 't', coachId: 'c', athleteId: 'a', athleteUid: 'u', assignedUids: ['u'],
  startDate: SUN,
  days: ['15', '16', '17', '18', '19', '20', '21'].map((d) => ({ date: `2026-11-${d}`, isRest: false, context: [] })),
  weeklyGoals: 'g', weeklyCoachNotes: '', weeklyStrengthSummary: '',
});

describe('sessionsByDate', () => {
  it('buckets the 7 days, drops outside dates and tombstones, orders timed then untimed', () => {
    const out = sessionsByDate(
      [
        sess('late', '2026-11-16', '18:00'),
        sess('none', '2026-11-16'),
        sess('early', '2026-11-16', '07:30'),
        sess('prev', '2026-11-14', '10:00'),
        sess('next', '2026-11-22'),
        sess('gone', '2026-11-17', '', { status: 'deleted' }),
      ],
      SUN,
    );
    expect(out).toHaveLength(7);
    expect(out[0].date).toBe(SUN);
    expect(out[1].sessions.map((s) => s.id)).toEqual(['early', 'late', 'none']);
    expect(out.flatMap((d) => d.sessions).map((s) => s.id)).not.toContain('prev');
    expect(out[2].sessions).toEqual([]);
  });
  it('breaks ties by title then id', () => {
    const out = sessionsByDate([sess('b', SUN, '09:00', { title: 'B' }), sess('a', SUN, '09:00', { title: 'A' })], SUN);
    expect(out[0].sessions.map((s) => s.id)).toEqual(['a', 'b']);
  });
});

describe('draftIdsInWeek', () => {
  it('only drafts inside the week', () => {
    const ids = draftIdsInWeek(
      [sess('d1', SUN), sess('c1', SUN, '', { status: 'confirmed' }), sess('d2', '2026-11-21'), sess('dx', '2026-11-22')],
      SUN,
    );
    expect(ids).toEqual(['d1', 'd2']);
  });
});

describe('weekOrEmpty', () => {
  it('builds 7 empty days when there is no week doc', () => {
    const w = weekOrEmpty(null, SUN, { id: 'a', linkedUid: 'u' });
    expect(w.days.map((d) => d.date)).toEqual(['2026-11-15', '2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21']);
    expect(w.days.every((d) => !d.isRest && d.context.length === 0)).toBe(true);
    expect(w).toMatchObject({ athleteId: 'a', athleteUid: 'u', assignedUids: ['u'], startDate: SUN, weeklyGoals: '' });
  });
  it('unlinked athlete has no assignedUids', () => {
    expect(weekOrEmpty(null, SUN, { id: 'a', linkedUid: '' }).assignedUids).toEqual([]);
  });
  it('realigns an existing week doc to the dates', () => {
    const w0 = week();
    w0.days = [{ ...w0.days[0], isRest: true }];
    const w = weekOrEmpty(w0, SUN, { id: 'a', linkedUid: 'u' });
    expect(w.days).toHaveLength(7);
    expect(w.days[0].isRest).toBe(true);
    expect(w.days[6]).toEqual({ date: '2026-11-21', isRest: false, context: [] });
    expect(w.weeklyGoals).toBe('g');
  });
});

describe('day edits', () => {
  it('toggleRest flips one day immutably', () => {
    const w = week();
    const w2 = toggleRest(w, 2);
    expect(w2.days[2].isRest).toBe(true);
    expect(w.days[2].isRest).toBe(false);
    expect(toggleRest(w2, 2).days[2].isRest).toBe(false);
  });
  it('setDayContext replaces one day context', () => {
    const items = [{ kind: 'school' as const, label: 'School', startTime: '08:00', endTime: '14:00' }];
    const w2 = setDayContext(week(), 1, items);
    expect(w2.days[1].context).toEqual(items);
    expect(w2.days[0].context).toEqual([]);
  });
  it('validateContextItem checks times', () => {
    expect(validateContextItem({ kind: 'busy', label: '', startTime: '', endTime: '' })).toEqual([]);
    expect(validateContextItem({ kind: 'busy', label: '', startTime: '9:00', endTime: '' })).toContain('startTime');
    expect(validateContextItem({ kind: 'busy', label: '', startTime: '10:00', endTime: '09:00' })).toContain('endBeforeStart');
  });
});

describe('isValidTime', () => {
  it('accepts HH:MM 00:00-23:59', () => {
    expect(isValidTime('00:00')).toBe(true);
    expect(isValidTime('23:59')).toBe(true);
    expect(isValidTime('24:00')).toBe(false);
    expect(isValidTime('7:30')).toBe(false);
    expect(isValidTime('12:60')).toBe(false);
  });
});

describe('session form', () => {
  it('newSessionForm starts on the given date with defaults', () => {
    expect(newSessionForm('2026-11-17')).toMatchObject({ date: '2026-11-17', startTime: '', endTime: '', sessionType: 'Strength', rowIds: [] });
  });
  it('formFromSession round-trips editable fields', () => {
    const s = sess('x', '2026-11-17', '17:00', { endTime: '19:00', place: 'Gym', rowIds: ['r1'], gradeRange: '6b-7a' });
    const f = formFromSession(s);
    const r = formToPatch(f);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.patch).toEqual({
        date: '2026-11-17', startTime: '17:00', endTime: '19:00', place: 'Gym', title: 'x',
        sessionType: 'Strength', rowIds: ['r1'], prescription: '', gradeRange: '6b-7a',
      });
    }
  });
  it('trims text and allows no times', () => {
    const r = formToPatch({ ...newSessionForm(SUN), title: '  T  ', place: ' P ' });
    expect(r.ok && r.patch).toMatchObject({ title: 'T', place: 'P', startTime: '', endTime: '' });
  });
  it('rejects a bad date', () => {
    const r = formToPatch({ ...newSessionForm(SUN), date: '' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors).toContain('date');
  });
  it('rejects malformed times', () => {
    const r = formToPatch({ ...newSessionForm(SUN), startTime: '25:00', endTime: '9' });
    expect(!r.ok && r.errors).toEqual(expect.arrayContaining(['startTime', 'endTime']));
  });
  it('requires end after start', () => {
    const same = formToPatch({ ...newSessionForm(SUN), startTime: '10:00', endTime: '10:00' });
    expect(!same.ok && same.errors).toContain('endBeforeStart');
    const ok = formToPatch({ ...newSessionForm(SUN), startTime: '10:00', endTime: '10:01' });
    expect(ok.ok).toBe(true);
  });
  it('rejects an end time without a start time', () => {
    const r = formToPatch({ ...newSessionForm(SUN), endTime: '10:00' });
    expect(!r.ok && r.errors).toContain('endWithoutStart');
  });
});

describe('planningOrDefault', () => {
  it('falls back to the default profile', () => {
    const p = planningOrDefault(null, 'a1');
    expect(p).toMatchObject({ athleteId: 'a1', slots: [], rules: [{ type: 'maxConsecutive', days: 3 }], maxGroupsPerSession: 2 });
    expect(DEFAULT_PLANNING.rules).toEqual([{ type: 'maxConsecutive', days: 3 }]);
  });
  it('keeps an existing profile', () => {
    const real = { ...planningOrDefault(null, 'a1'), slots: [{ dayIndex: 1, startTime: '', endTime: '', place: '', label: '' }] };
    expect(planningOrDefault(real, 'a1')).toBe(real);
  });
});
