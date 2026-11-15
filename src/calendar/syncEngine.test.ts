import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./googleAuth', () => ({ invalidateToken: vi.fn() }));

import { invalidateToken } from './googleAuth';
import { CalendarError } from './calendarApi';
import type * as calendarApi from './calendarApi';
import { planSyncOps, runSync, syncHash, type SyncOp } from './syncEngine';
import type { PlannedSession } from '../planner/types';

const session = (over: Partial<PlannedSession> = {}): PlannedSession => ({
  id: 'ps1',
  teamId: 't1',
  coachId: 'c1',
  athleteId: 'a1',
  athleteUid: 'u1',
  date: '2026-11-17',
  startTime: '17:00',
  endTime: '19:00',
  place: 'Gym',
  title: 'Fingers',
  sessionType: 'Strength',
  rowIds: ['r1'],
  prescription: 'Max hangs',
  gradeRange: '',
  status: 'confirmed',
  sync: { state: 'pending', eventId: '', error: '', syncedHash: '' },
  ...over,
});

function fakeApi(over: Partial<typeof calendarApi> = {}) {
  return {
    createCalendar: vi.fn(async () => 'cal1'),
    upsertEvent: vi.fn(async (_t: string, _c: string, eventId: string) => eventId || 'ev-new'),
    deleteEvent: vi.fn(async () => undefined),
    shareCalendar: vi.fn(),
    unshareCalendar: vi.fn(),
    toEventBody: vi.fn(() => ({ summary: '', description: '', location: '', start: {}, end: {} })),
    CalendarError,
    ...over,
  } as unknown as typeof calendarApi;
}

function deps(api = fakeApi(), getToken: () => Promise<string> = async () => 'tok') {
  const saved: PlannedSession[] = [];
  const removed: PlannedSession[] = [];
  return {
    saved,
    removed,
    d: {
      getToken: vi.fn(getToken),
      api,
      ensureCalendar: vi.fn(async () => 'cal1'),
      save: vi.fn(async (s: PlannedSession) => {
        saved.push(s);
      }),
      remove: vi.fn(async (s: PlannedSession) => {
        removed.push(s);
      }),
    },
  };
}

beforeEach(() => vi.mocked(invalidateToken).mockClear());

describe('planSyncOps', () => {
  it('drafts produce no ops', () => {
    expect(planSyncOps([session({ status: 'draft' })])).toEqual([]);
  });

  it('confirmed + changed hash -> upsert', () => {
    const s = session({ sync: { state: 'synced', eventId: 'ev1', error: '', syncedHash: 'stale' } });
    expect(planSyncOps([s])).toEqual([{ kind: 'upsert', session: s }]);
  });

  it('confirmed, synced with the current hash -> nothing', () => {
    const s = session();
    const synced = { ...s, sync: { state: 'synced' as const, eventId: 'ev1', error: '', syncedHash: syncHash(s) } };
    expect(planSyncOps([synced])).toEqual([]);
  });

  it('confirmed, pending or error -> upsert', () => {
    const s = session();
    const err = { ...s, sync: { state: 'error' as const, eventId: 'ev1', error: 'x', syncedHash: syncHash(s) } };
    expect(planSyncOps([s, err]).map((o) => o.kind)).toEqual(['upsert', 'upsert']);
  });

  it('tombstone -> delete', () => {
    const s = session({ status: 'deleted', sync: { state: 'pending', eventId: 'ev1', error: '', syncedHash: 'h' } });
    expect(planSyncOps([s])).toEqual([{ kind: 'delete', session: s }]);
  });
});

describe('runSync', () => {
  it('no ops: no token, no calls', async () => {
    const { d } = deps();
    expect(await runSync(d, [])).toEqual({ ok: 0, failed: 0 });
    expect(d.getToken).not.toHaveBeenCalled();
  });

  it('upsert success stores state synced, eventId and hash; second planSyncOps returns []', async () => {
    const { d, saved } = deps();
    const s = session();
    const res = await runSync(d, planSyncOps([s]));
    expect(res).toEqual({ ok: 1, failed: 0 });
    expect(saved).toHaveLength(1);
    expect(saved[0].sync).toEqual({ state: 'synced', eventId: 'ev-new', error: '', syncedHash: syncHash(s) });
    expect(planSyncOps(saved)).toEqual([]);
    expect(d.api.upsertEvent).toHaveBeenCalledWith('tok', 'cal1', '', expect.anything());
  });

  it('an upsert that returns a new id (after 404) stores the new id', async () => {
    const api = fakeApi({ upsertEvent: vi.fn(async () => 'ev-recreated') } as never);
    const { d, saved } = deps(api);
    const s = session({ sync: { state: 'pending', eventId: 'ev-gone', error: '', syncedHash: '' } });
    await runSync(d, planSyncOps([s]));
    expect(api.upsertEvent).toHaveBeenCalledWith('tok', 'cal1', 'ev-gone', expect.anything());
    expect(saved[0].sync.eventId).toBe('ev-recreated');
  });

  it('when getToken rejects every op becomes error and resolves { ok: 0, failed: n }', async () => {
    const { d, saved, removed } = deps(fakeApi(), () => Promise.reject(new Error('popup_failed_to_open')));
    const tomb = session({ id: 'ps2', status: 'deleted', sync: { state: 'pending', eventId: 'ev2', error: '', syncedHash: '' } });
    const res = await runSync(d, planSyncOps([session(), tomb]));
    expect(res).toEqual({ ok: 0, failed: 2 });
    expect(saved.map((s) => s.sync.state)).toEqual(['error', 'error']);
    expect(saved[0].sync.error).toContain('popup_failed_to_open');
    expect(removed).toEqual([]);
    expect(d.api.upsertEvent).not.toHaveBeenCalled();
  });

  it('delete success removes the tombstone', async () => {
    const { d, removed } = deps();
    const tomb = session({ status: 'deleted', sync: { state: 'pending', eventId: 'ev1', error: '', syncedHash: '' } });
    expect(await runSync(d, planSyncOps([tomb]))).toEqual({ ok: 1, failed: 0 });
    expect(d.api.deleteEvent).toHaveBeenCalledWith('tok', 'cal1', 'ev1');
    expect(removed).toEqual([tomb]);
  });

  it('a failed delete keeps the tombstone (remove not called) and marks error', async () => {
    const api = fakeApi({ deleteEvent: vi.fn(async () => Promise.reject(new CalendarError(500, 'Backend Error'))) } as never);
    const { d, saved } = deps(api);
    const tomb = session({ status: 'deleted', sync: { state: 'pending', eventId: 'ev1', error: '', syncedHash: '' } });
    expect(await runSync(d, planSyncOps([tomb]))).toEqual({ ok: 0, failed: 1 });
    expect(d.remove).not.toHaveBeenCalled();
    expect(saved[0]).toMatchObject({ status: 'deleted', sync: { state: 'error', eventId: 'ev1', error: 'Backend Error' } });
  });

  it('a tombstone without an event is removed without calling Google', async () => {
    const { d, removed } = deps();
    const tomb = session({ status: 'deleted', sync: { state: 'pending', eventId: '', error: '', syncedHash: '' } });
    expect(await runSync(d, [{ kind: 'delete', session: tomb }])).toEqual({ ok: 1, failed: 0 });
    expect(d.api.deleteEvent).not.toHaveBeenCalled();
    expect(d.ensureCalendar).not.toHaveBeenCalled();
    expect(removed).toEqual([tomb]);
  });

  it('401 -> invalidateToken called, op error, next op gets a fresh token', async () => {
    let n = 0;
    const api = fakeApi({
      upsertEvent: vi.fn(async () => {
        n += 1;
        if (n === 1) throw new CalendarError(401, 'Invalid Credentials');
        return 'ev-ok';
      }),
    } as never);
    const { d, saved } = deps(api);
    const res = await runSync(d, planSyncOps([session({ id: 'a' }), session({ id: 'b' })]));
    expect(invalidateToken).toHaveBeenCalledTimes(1);
    expect(res).toEqual({ ok: 1, failed: 1 });
    expect(saved[0]).toMatchObject({ id: 'a', sync: { state: 'error', error: 'Invalid Credentials' } });
    expect(saved[1]).toMatchObject({ id: 'b', sync: { state: 'synced', eventId: 'ev-ok' } });
    expect(d.getToken).toHaveBeenCalledTimes(2);
  });

  it('ensureCalendar failure fails every op; never throws', async () => {
    const { d, saved } = deps();
    d.ensureCalendar.mockRejectedValue(new Error('quota'));
    const res = await runSync(d, planSyncOps([session({ id: 'a' }), session({ id: 'b' })]));
    expect(res).toEqual({ ok: 0, failed: 2 });
    expect(saved.every((s) => s.sync.state === 'error' && s.sync.error === 'quota')).toBe(true);
  });

  it('a failing save does not throw and counts as failed', async () => {
    const { d } = deps();
    d.save.mockRejectedValue(new Error('offline'));
    const ops: SyncOp[] = planSyncOps([session()]);
    await expect(runSync(d, ops)).resolves.toEqual({ ok: 0, failed: 1 });
  });

  it('error messages are capped at 500 chars', async () => {
    const api = fakeApi({ upsertEvent: vi.fn(async () => Promise.reject(new Error('x'.repeat(900)))) } as never);
    const { d, saved } = deps(api);
    await runSync(d, planSyncOps([session()]));
    expect(saved[0].sync.error.length).toBeLessThanOrEqual(500);
  });
});

describe('retryableOps', () => {
  it('skips an identical failed attempt, retries once the session changes', async () => {
    const { attemptKey, retryableOps } = await import('./syncEngine');
    const s = session({ sync: { state: 'error', eventId: '', error: 'x', syncedHash: '' } });
    const failed = new Map([[s.id, attemptKey(s)]]);
    expect(retryableOps(planSyncOps([s]), failed, new Map())).toEqual([]);
    const moved = { ...s, date: '2026-11-18' };
    expect(retryableOps(planSyncOps([moved]), failed, new Map())).toHaveLength(1);
  });

  it('patches a known event id into a stale snapshot', async () => {
    const { retryableOps } = await import('./syncEngine');
    const s = session();
    const [op] = retryableOps(planSyncOps([s]), new Map(), new Map([[s.id, 'ev7']]));
    expect(op.session.sync.eventId).toBe('ev7');
  });
});

describe('runCalendarId', () => {
  it("a run started for A uses A's id even after the latest snapshot switches to B", async () => {
    const { runCalendarId } = await import('./syncEngine');
    const planA = { athleteId: 'a1', googleCalendarId: 'calA' };
    const cache = new Map([['b1', 'calB']]);
    // The hook passes the run-start snapshot, never latest.current.
    expect(runCalendarId('a1', planA, cache)).toBe('calA');
  });

  it("never returns another athlete's calendar", async () => {
    const { runCalendarId } = await import('./syncEngine');
    expect(runCalendarId('a1', { athleteId: 'b1', googleCalendarId: 'calB' }, new Map([['b1', 'calB']]))).toBe('');
    expect(runCalendarId('a1', null, new Map([['a1', 'calA2']]))).toBe('calA2');
    expect(runCalendarId('a1', null, new Map())).toBe('');
  });
});
