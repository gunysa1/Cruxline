import { describe, it, expect } from 'vitest';
import {
  buildPlannedLog,
  dayRequests,
  findPlannedLog,
  optInStatus,
  weekStripMarkers,
  yesterdaySummary,
} from './athleteWeek';
import type { AthleteDay, CalendarOptIn, ChangeRequest, PlannedSession, PlannerWeek } from './types';
import type { AthleteProfile, TrainingSession } from '../types/climbing';

const sess = (id: string, over: Partial<PlannedSession> = {}): PlannedSession =>
  ({ id, teamId: 't', coachId: 'c', athleteId: 'a', athleteUid: 'u', date: '2026-11-16', startTime: '18:00', endTime: '20:00',
    place: 'Gym', title: 'Fingers', sessionType: 'Strength', rowIds: [], prescription: '', gradeRange: '', status: 'confirmed',
    sync: { state: 'none', eventId: '', error: '', syncedHash: '' }, ...over }) as PlannedSession;

const dayDoc = (date: string, over: Partial<AthleteDay> = {}): AthleteDay =>
  ({ id: `a_${date}`, teamId: 't', coachId: 'c', athleteId: 'a', athleteUid: 'u', date, goal: '', summary: '', readiness: null,
    hasPainFlag: false, painNote: '', ...over }) as AthleteDay;

const log = (id: string, over: Partial<TrainingSession> = {}): TrainingSession =>
  ({ id, teamId: 't', coachId: 'c', athleteId: 'a', athleteUid: 'u', authorUid: 'u', date: '2026-11-16', sessionType: 'Strength',
    durationMinutes: 60, rpe: 5, load: 300, maxGradeIndex: 0, problemsAttempted: 0, problemsSent: 0, readinessScore: 3,
    exercisesOrRoutes: [], coachComments: '', athleteFeedback: '', ...over }) as TrainingSession;

const athlete = { id: 'a', coachId: 'c', linkedUid: 'u' } as AthleteProfile;

describe('buildPlannedLog', () => {
  it('uses end - start for duration and the day readiness', () => {
    const r = buildPlannedLog({ teamId: 't', athlete, uid: 'u', session: sess('ps1'), day: dayDoc('2026-11-16', { readiness: 4 }), rpe: 7, minutes: '' });
    expect(r).toEqual({
      ok: true,
      params: expect.objectContaining({
        teamId: 't', coachId: 'c', athleteId: 'a', athleteUid: 'u', authorUid: 'u', actorRole: 'athlete',
        date: '2026-11-16', sessionType: 'Strength', durationMinutes: 120, rpe: 7, readinessScore: 4, plannedSessionId: 'ps1',
        coachComments: '', athleteFeedback: '', exercisesOrRoutes: [],
      }),
    });
  });
  it('defaults readiness to 3 without a day or readiness', () => {
    const r = buildPlannedLog({ teamId: 't', athlete, uid: 'u', session: sess('ps1'), day: null, rpe: 5, minutes: '' });
    expect(r.ok && r.params.readinessScore).toBe(3);
  });
  it('uses entered minutes when the session has no times', () => {
    const s = sess('ps1', { startTime: '', endTime: '' });
    const r = buildPlannedLog({ teamId: 't', athlete, uid: 'u', session: s, day: null, rpe: 5, minutes: '45' });
    expect(r.ok && r.params.durationMinutes).toBe(45);
  });
  it('rejects missing or out-of-range minutes for untimed sessions', () => {
    const s = sess('ps1', { startTime: '', endTime: '' });
    for (const minutes of ['', '0', '361', '12.5', 'abc']) {
      expect(buildPlannedLog({ teamId: 't', athlete, uid: 'u', session: s, day: null, rpe: 5, minutes })).toEqual({ ok: false, error: 'minutes' });
    }
  });
  it('rejects an rpe outside 1-10', () => {
    expect(buildPlannedLog({ teamId: 't', athlete, uid: 'u', session: sess('ps1'), day: null, rpe: 0, minutes: '' })).toEqual({ ok: false, error: 'rpe' });
    expect(buildPlannedLog({ teamId: 't', athlete, uid: 'u', session: sess('ps1'), day: null, rpe: 11, minutes: '' })).toEqual({ ok: false, error: 'rpe' });
  });
  it('caps a timed session longer than 360 minutes', () => {
    const r = buildPlannedLog({ teamId: 't', athlete, uid: 'u', session: sess('ps1', { startTime: '06:00', endTime: '14:00' }), day: null, rpe: 5, minutes: '' });
    expect(r.ok && r.params.durationMinutes).toBe(360);
  });
  it('edits an existing log keeping its author, plannedSessionId and feedback', () => {
    const existing = log('ses1', { plannedSessionId: 'ps1', athleteFeedback: 'felt good', authorUid: 'u' });
    const r = buildPlannedLog({ teamId: 't', athlete, uid: 'u', session: sess('ps1', { date: '2026-11-17' }), day: null, rpe: 6, minutes: '', existing });
    expect(r.ok && r.params).toMatchObject({ existingSession: existing, plannedSessionId: 'ps1', authorUid: 'u', athleteFeedback: 'felt good', date: '2026-11-17' });
  });
});

describe('findPlannedLog', () => {
  it('finds the log with a matching plannedSessionId', () => {
    const logs = [log('x'), log('y', { plannedSessionId: 'ps2' }), log('z', { plannedSessionId: 'ps1' })];
    expect(findPlannedLog(logs, 'ps1')?.id).toBe('z');
    expect(findPlannedLog(logs, 'nope')).toBeNull();
  });
});

describe('yesterdaySummary', () => {
  it("returns the previous day's summary", () => {
    const days = [dayDoc('2026-11-15', { summary: 'Felt strong' }), dayDoc('2026-11-16', { summary: 'today' })];
    expect(yesterdaySummary(days, '2026-11-16')).toBe('Felt strong');
    expect(yesterdaySummary(days, '2026-11-15')).toBe('');
  });
});

describe('weekStripMarkers', () => {
  const week = {
    days: [
      { date: '2026-11-15', isRest: true, context: [] },
      { date: '2026-11-16', isRest: false, context: [{ kind: 'competition', label: 'Cup', startTime: '', endTime: '' }] },
    ],
  } as unknown as PlannerWeek;
  it('marks sessions, rest, competitions and logged state per date', () => {
    const sessions = [sess('ps1'), sess('ps2', { date: '2026-11-16' }), sess('ps3', { date: '2026-11-17' })];
    const logs = [log('l1', { plannedSessionId: 'ps1' }), log('l2', { plannedSessionId: 'ps2' })];
    const m = weekStripMarkers('2026-11-15', sessions, week, logs);
    expect(m).toHaveLength(7);
    expect(m[0]).toEqual({ date: '2026-11-15', sessionCount: 0, isRest: true, hasCompetition: false, allLogged: false });
    expect(m[1]).toEqual({ date: '2026-11-16', sessionCount: 2, isRest: false, hasCompetition: true, allLogged: true });
    expect(m[2]).toMatchObject({ date: '2026-11-17', sessionCount: 1, allLogged: false });
  });
  it('works without a week doc and ignores non-confirmed sessions', () => {
    const m = weekStripMarkers('2026-11-15', [sess('d', { status: 'draft' })], null, []);
    expect(m[1]).toMatchObject({ sessionCount: 0, isRest: false, hasCompetition: false });
  });
});

describe('dayRequests', () => {
  const r = (id: string, over: Partial<ChangeRequest>) => ({ id, date: '2026-11-16', status: 'pending', ...over }) as ChangeRequest;
  it('lists non-withdrawn requests for the date, pending first', () => {
    const list = [r('a', { status: 'approved' }), r('b', {}), r('c', { status: 'withdrawn' }), r('d', { date: '2026-11-17' })];
    expect(dayRequests(list, '2026-11-16').map((x) => x.id)).toEqual(['b', 'a']);
  });
});

describe('optInStatus', () => {
  const o = (over: Partial<CalendarOptIn>) =>
    ({ enabled: true, email: 'a@example.com', state: 'pending', aclRuleId: '', sharedEmail: '', error: '', ...over }) as CalendarOptIn;
  const shared = { state: 'shared' as const, aclRuleId: 'user:a@example.com', sharedEmail: 'a@example.com' };
  it('maps opt-in state to what the athlete sees', () => {
    expect(optInStatus(null)).toBe('off');
    expect(optInStatus(o({ enabled: false, state: 'removed' }))).toBe('off');
    expect(optInStatus(o({}))).toBe('pending');
    expect(optInStatus(o(shared))).toBe('shared');
    expect(optInStatus(o({ state: 'error', error: 'x' }))).toBe('error');
    expect(optInStatus(o({ state: 'removed' }))).toBe('pending');
  });

  it('turned off but the share still exists in Google: waiting for coach', () => {
    expect(optInStatus(o({ ...shared, enabled: false }))).toBe('pending');
    // Re-enabled after an earlier removal attempt left a stale state: rule id decides.
    expect(optInStatus(o({ enabled: false, state: 'removed', aclRuleId: '' }))).toBe('off');
    expect(optInStatus(o({ enabled: false, state: 'error', aclRuleId: 'r1', error: 'x' }))).toBe('error');
    expect(optInStatus(o({ enabled: false, state: 'error', aclRuleId: '', error: 'x' }))).toBe('off');
  });

  it('email changed after sharing: waiting for coach, not "Shared"', () => {
    expect(optInStatus(o({ ...shared, email: 'new@example.com' }))).toBe('pending');
  });

  it("shared state with no sharedEmail (re-enabled; athlete can't reset state): waiting", () => {
    expect(optInStatus(o({ state: 'shared', aclRuleId: '', sharedEmail: '' }))).toBe('pending');
    expect(optInStatus(o({ state: 'shared', sharedEmail: undefined as unknown as string }))).toBe('pending');
  });
});
