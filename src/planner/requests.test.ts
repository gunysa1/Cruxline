import { describe, it, expect } from 'vitest';
import { resolveRequest } from './requests';
import type { ChangeRequest, PlannedSession } from './types';

const sess = (id: string, over: Partial<PlannedSession> = {}): PlannedSession =>
  ({ id, teamId: 't', coachId: 'c', athleteId: 'a', athleteUid: 'u', date: '2026-11-16', startTime: '18:00', endTime: '20:00',
    place: '', title: '', sessionType: 'Strength', rowIds: [], prescription: '', gradeRange: '', status: 'confirmed',
    sync: { state: 'none', eventId: '', error: '', syncedHash: '' }, ...over }) as PlannedSession;

const req = (over: Partial<ChangeRequest> = {}): ChangeRequest =>
  ({ id: 'r', teamId: 't', coachId: 'c', athleteId: 'a', athleteUid: 'u', sessionIds: ['s1'], date: '2026-11-16', message: 'm',
    proposedDate: '2026-11-17', proposedStartTime: '', proposedEndTime: '', status: 'pending', coachReply: '', ...over }) as ChangeRequest;

describe('resolveRequest', () => {
  it('is missing when the session does not exist', () => {
    expect(resolveRequest(req(), [])).toEqual({ kind: 'missing' });
  });
  it('is missing when the session is deleted or a draft', () => {
    expect(resolveRequest(req(), [sess('s1', { status: 'deleted' })])).toEqual({ kind: 'missing' });
    expect(resolveRequest(req(), [sess('s1', { status: 'draft' })])).toEqual({ kind: 'missing' });
  });
  it('is oneClick for one session with a proposed date, keeping times when none proposed', () => {
    const s = sess('s1');
    expect(resolveRequest(req(), [s])).toEqual({
      kind: 'oneClick', session: s, patch: { date: '2026-11-17', startTime: '18:00', endTime: '20:00' },
    });
  });
  it('applies proposed times when set', () => {
    const r = resolveRequest(req({ proposedStartTime: '17:00', proposedEndTime: '19:00' }), [sess('s1')]);
    expect(r).toMatchObject({ kind: 'oneClick', patch: { date: '2026-11-17', startTime: '17:00', endTime: '19:00' } });
  });
  it('is manual for several sessions', () => {
    const list = [sess('s1'), sess('s2')];
    expect(resolveRequest(req({ sessionIds: ['s1', 's2'] }), list)).toEqual({ kind: 'manual', sessions: list });
  });
  it('is manual without a proposed date', () => {
    const s = sess('s1');
    expect(resolveRequest(req({ proposedDate: '' }), [s])).toEqual({ kind: 'manual', sessions: [s] });
  });
  it('ignores unrelated sessions', () => {
    expect(resolveRequest(req(), [sess('other')])).toEqual({ kind: 'missing' });
  });
  it('is dayLevel when the request names no sessions', () => {
    expect(resolveRequest(req({ sessionIds: [] }), [sess('s1')])).toEqual({ kind: 'dayLevel' });
  });
  it('is manual when a partial proposed time leaves end <= start', () => {
    const s = sess('s1');
    // proposed start 21:00 with the session's 20:00 end
    expect(resolveRequest(req({ proposedStartTime: '21:00' }), [s])).toEqual({ kind: 'manual', sessions: [s] });
    // proposed end 17:00 with the session's 18:00 start
    expect(resolveRequest(req({ proposedEndTime: '17:00' }), [s])).toEqual({ kind: 'manual', sessions: [s] });
  });
  it('stays oneClick when a partial proposed time still fits', () => {
    const r = resolveRequest(req({ proposedStartTime: '19:00' }), [sess('s1')]);
    expect(r).toMatchObject({ kind: 'oneClick', patch: { startTime: '19:00', endTime: '20:00' } });
  });
  it("ignores another athlete's sessions (missing when all ids are foreign)", () => {
    const foreign = sess('s1', { athleteId: 'other' });
    expect(resolveRequest(req(), [foreign])).toEqual({ kind: 'missing' });
  });
  it("drops foreign sessions from a mixed request", () => {
    const own = sess('s1');
    const foreign = sess('s2', { athleteId: 'other' });
    expect(resolveRequest(req({ sessionIds: ['s1', 's2'] }), [own, foreign])).toEqual({ kind: 'manual', sessions: [own] });
  });
});
