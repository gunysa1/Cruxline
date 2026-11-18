import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./googleAuth', () => ({ invalidateToken: vi.fn() }));

import { invalidateToken } from './googleAuth';
import { CalendarError } from './calendarApi';
import type * as calendarApi from './calendarApi';
import {
  groupOpsByAthlete,
  mergeSyncSessions,
  unsyncedSummary,
  optInAttemptKey,
  optInNeedsAction,
  pendingShareRemovals,
  optInsToSync,
  planSyncOps,
  runSync,
  SHARE_FORBIDDEN_ERROR,
  syncHash,
  syncOptIn,
  type SyncOp,
} from './syncEngine';
import type { CalendarOptIn, PlannedSession } from '../planner/types';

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

// ---------------------------------------------------------------------------
// Athlete calendar sharing
// ---------------------------------------------------------------------------
const optIn = (over: Partial<CalendarOptIn> = {}): CalendarOptIn => ({
  id: 'a1',
  teamId: 't1',
  coachId: 'c1',
  athleteId: 'a1',
  athleteUid: 'u1',
  enabled: true,
  email: 'ath@example.com',
  state: 'pending',
  aclRuleId: '',
  sharedEmail: '',
  error: '',
  ...over,
});

function optDeps(api = fakeApi({ shareCalendar: vi.fn(async (_t: string, _c: string, email: string) => `user:${email}`), unshareCalendar: vi.fn(async () => undefined) } as never)) {
  const saved: CalendarOptIn[] = [];
  return {
    saved,
    api,
    d: {
      getToken: vi.fn(async () => 'tok'),
      api,
      ensureCalendar: vi.fn(async () => 'calA'),
      saveOptIn: vi.fn(async (o: CalendarOptIn) => {
        saved.push(o);
      }),
    },
  };
}

describe('pendingShareRemovals', () => {
  it('lists shares that must be removed: sharing off, or email changed; not live or absent shares', () => {
    const live = optIn({ state: 'shared', aclRuleId: 'r1', sharedEmail: 'a@x.com', email: 'a@x.com', enabled: true });
    const off = optIn({ athleteId: 'b', state: 'shared', aclRuleId: 'r2', sharedEmail: 'b@x.com', email: 'b@x.com', enabled: false });
    const moved = optIn({ athleteId: 'c', state: 'shared', aclRuleId: 'r3', sharedEmail: 'old@x.com', email: 'new@x.com', enabled: true });
    const none = optIn({ athleteId: 'd', enabled: false, aclRuleId: '' });
    expect(pendingShareRemovals([live, off, moved, none]).map((o) => o.aclRuleId)).toEqual(['r2', 'r3']);
  });
});

describe('optInNeedsAction', () => {
  it('covers the share / unshare / email-change cases', () => {
    const shared = { state: 'shared' as const, aclRuleId: 'user:ath@example.com', sharedEmail: 'ath@example.com' };
    expect(optInNeedsAction(optIn())).toBe(true);
    expect(optInNeedsAction(optIn(shared))).toBe(false);
    expect(optInNeedsAction(optIn({ ...shared, email: 'new@example.com' }))).toBe(true);
    expect(optInNeedsAction(optIn({ state: 'shared', aclRuleId: '', sharedEmail: '' }))).toBe(true);
    expect(optInNeedsAction(optIn({ state: 'error', error: 'x' }))).toBe(true);
    expect(optInNeedsAction(optIn({ ...shared, enabled: false }))).toBe(true);
    expect(optInNeedsAction(optIn({ enabled: false, state: 'removed' }))).toBe(false);
    expect(optInNeedsAction(optIn({ enabled: false, state: 'pending' }))).toBe(false);
  });
});

describe('optInsToSync', () => {
  it("keeps only the coach's current athletes that need action and were not tried with the same content", () => {
    const a = optIn({ id: 'a1', athleteId: 'a1' });
    const b = optIn({ id: 'b1', athleteId: 'b1', email: 'b@example.com' });
    const gone = optIn({ id: 'x1', athleteId: 'x1' });
    const done = optIn({ id: 'c1', athleteId: 'c1', state: 'shared', aclRuleId: 'r', sharedEmail: 'ath@example.com' });
    const ids = new Set(['a1', 'b1', 'c1']);
    expect(optInsToSync([a, b, gone, done], ids, new Map()).map((o) => o.athleteId)).toEqual(['a1', 'b1']);
    const tried = new Map([['a1', optInAttemptKey(a)]]);
    expect(optInsToSync([a, b], ids, tried).map((o) => o.athleteId)).toEqual(['b1']);
    // The athlete changed something since the failed attempt: try again.
    expect(optInsToSync([{ ...a, email: 'z@example.com' }], ids, tried)).toHaveLength(1);
  });
});

describe('syncOptIn', () => {
  it('enabled + pending -> shares with the email, state shared, rule id and sharedEmail stored', async () => {
    const { d, saved, api } = optDeps();
    await syncOptIn(d, optIn());
    expect(d.ensureCalendar).toHaveBeenCalled();
    expect(api.shareCalendar).toHaveBeenCalledWith('tok', 'calA', 'ath@example.com');
    expect(api.unshareCalendar).not.toHaveBeenCalled();
    expect(saved).toEqual([
      optIn({ state: 'shared', aclRuleId: 'user:ath@example.com', sharedEmail: 'ath@example.com', error: '' }),
    ]);
  });

  it('disabled with a rule -> unshares, state removed, rule and sharedEmail cleared', async () => {
    const { d, saved, api } = optDeps();
    await syncOptIn(d, optIn({ enabled: false, state: 'shared', aclRuleId: 'user:ath@example.com', sharedEmail: 'ath@example.com' }));
    expect(api.unshareCalendar).toHaveBeenCalledWith('tok', 'calA', 'user:ath@example.com');
    expect(api.shareCalendar).not.toHaveBeenCalled();
    expect(saved[0]).toMatchObject({ enabled: false, state: 'removed', aclRuleId: '', sharedEmail: '', error: '' });
  });

  it('email changed while shared -> unshares the old rule, then shares the new email', async () => {
    const { d, saved, api } = optDeps();
    await syncOptIn(d, optIn({ email: 'new@example.com', state: 'shared', aclRuleId: 'user:ath@example.com', sharedEmail: 'ath@example.com' }));
    expect(vi.mocked(api.unshareCalendar).mock.calls).toEqual([['tok', 'calA', 'user:ath@example.com']]);
    expect(api.shareCalendar).toHaveBeenCalledWith('tok', 'calA', 'new@example.com');
    expect(vi.mocked(api.unshareCalendar).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(api.shareCalendar).mock.invocationCallOrder[0],
    );
    expect(saved[0]).toMatchObject({ state: 'shared', aclRuleId: 'user:new@example.com', sharedEmail: 'new@example.com' });
  });

  it('re-enabled after a failed removal (same email, rule still there) -> re-shares without unsharing', async () => {
    const { d, saved, api } = optDeps();
    await syncOptIn(d, optIn({ state: 'error', error: 'x', aclRuleId: 'user:ath@example.com', sharedEmail: 'ath@example.com' }));
    expect(api.unshareCalendar).not.toHaveBeenCalled();
    expect(saved[0]).toMatchObject({ state: 'shared', sharedEmail: 'ath@example.com', error: '' });
  });

  it('nothing to do -> no token, no calls, no write', async () => {
    const { d, saved } = optDeps();
    await syncOptIn(d, optIn({ state: 'shared', aclRuleId: 'r', sharedEmail: 'ath@example.com' }));
    await syncOptIn(d, optIn({ enabled: false, state: 'removed' }));
    expect(d.getToken).not.toHaveBeenCalled();
    expect(saved).toEqual([]);
  });

  it('share failure -> state error with the message', async () => {
    const api = fakeApi({ shareCalendar: vi.fn(async () => { throw new CalendarError(500, 'Backend Error'); }), unshareCalendar: vi.fn() } as never);
    const { d, saved } = optDeps(api);
    await syncOptIn(d, optIn());
    expect(saved[0]).toMatchObject({ state: 'error', error: 'Backend Error', aclRuleId: '', sharedEmail: '' });
  });

  it('share failure after the old rule was removed -> records that no rule exists any more', async () => {
    const api = fakeApi({ shareCalendar: vi.fn(async () => { throw new CalendarError(400, 'Invalid'); }), unshareCalendar: vi.fn(async () => undefined) } as never);
    const { d, saved } = optDeps(api);
    await syncOptIn(d, optIn({ email: 'new@example.com', state: 'shared', aclRuleId: 'r-old', sharedEmail: 'ath@example.com' }));
    expect(saved[0]).toMatchObject({ state: 'error', aclRuleId: '', sharedEmail: '' });
  });

  it('unshare failure -> state error, rule id and sharedEmail kept (the share still exists)', async () => {
    const api = fakeApi({ shareCalendar: vi.fn(), unshareCalendar: vi.fn(async () => { throw new CalendarError(500, 'boom'); }) } as never);
    const { d, saved } = optDeps(api);
    await syncOptIn(d, optIn({ enabled: false, state: 'shared', aclRuleId: 'r1', sharedEmail: 'ath@example.com' }));
    expect(saved[0]).toMatchObject({ state: 'error', error: 'boom', aclRuleId: 'r1', sharedEmail: 'ath@example.com' });
  });

  it('403 -> error asks the coach to reconnect with full calendar permission', async () => {
    const api = fakeApi({ shareCalendar: vi.fn(async () => { throw new CalendarError(403, 'Forbidden'); }), unshareCalendar: vi.fn() } as never);
    const { d, saved } = optDeps(api);
    await syncOptIn(d, optIn());
    expect(saved[0].state).toBe('error');
    expect(saved[0].error.startsWith(SHARE_FORBIDDEN_ERROR)).toBe(true);
    expect(saved[0].error).toMatch(/reconnect/i);
    expect(saved[0].error).toMatch(/full calendar permission/i);
  });

  it('401 -> invalidates the token and records the error', async () => {
    const api = fakeApi({ shareCalendar: vi.fn(async () => { throw new CalendarError(401, 'Invalid Credentials'); }), unshareCalendar: vi.fn() } as never);
    const { d, saved } = optDeps(api);
    await syncOptIn(d, optIn());
    expect(invalidateToken).toHaveBeenCalled();
    expect(saved[0].state).toBe('error');
  });

  it('no token -> writes nothing (the hook asks for Reconnect)', async () => {
    const { d, saved, api } = optDeps();
    d.getToken.mockRejectedValueOnce(new Error('no token'));
    await syncOptIn(d, optIn());
    expect(api.shareCalendar).not.toHaveBeenCalled();
    expect(saved).toEqual([]);
  });

  it('share succeeded but saving failed -> does not throw and does not overwrite with an error', async () => {
    const { d, saved } = optDeps();
    d.saveOptIn.mockRejectedValueOnce(new Error('denied'));
    await expect(syncOptIn(d, optIn())).resolves.toBeUndefined();
    expect(saved).toEqual([]);
    expect(d.saveOptIn).toHaveBeenCalledTimes(1);
  });
});

describe('runSync: write-back failures and deleted calendars', () => {
  it('upsert ok but the success write fails -> the error keeps the NEW eventId (retry PUTs, no duplicate)', async () => {
    const { d, saved } = deps();
    d.save.mockImplementationOnce(async () => {
      throw new Error('offline');
    });
    const res = await runSync(d, planSyncOps([session()]));
    expect(res).toEqual({ ok: 0, failed: 1 });
    expect(saved).toHaveLength(1);
    expect(saved[0].sync).toMatchObject({ state: 'error', eventId: 'ev-new', error: 'offline' });
    // The retry of that error doc updates the event it created.
    const { d: d2 } = deps();
    await runSync(d2, planSyncOps(saved));
    expect(d2.api.upsertEvent).toHaveBeenCalledWith('tok', 'cal1', 'ev-new', expect.anything());
  });

  it('calendar deleted in Google (404 on create) -> calendarGone, a new calendar, the op retried once', async () => {
    let n = 0;
    const api = fakeApi({
      upsertEvent: vi.fn(async (_t: string, cal: string) => {
        if (cal === 'calOld') throw new CalendarError(404, 'Not Found');
        return 'ev-in-new-cal';
      }),
    } as never);
    const { d, saved } = deps(api);
    d.ensureCalendar.mockImplementation(async () => (n++ === 0 ? 'calOld' : 'calNew'));
    const gone = vi.fn(async () => undefined);
    const res = await runSync({ ...d, calendarGone: gone }, planSyncOps([session(), session({ id: 'ps2' })]));
    expect(res).toEqual({ ok: 2, failed: 0 });
    expect(gone).toHaveBeenCalledWith('calOld');
    expect(gone).toHaveBeenCalledTimes(1);
    expect(d.ensureCalendar).toHaveBeenCalledTimes(2); // second op reuses the new calendar
    expect(saved.map((s) => s.sync.eventId)).toEqual(['ev-in-new-cal', 'ev-in-new-cal']);
  });

  it('a 404 that persists after recreating is an error, not a loop', async () => {
    const api = fakeApi({ upsertEvent: vi.fn(async () => { throw new CalendarError(404, 'Not Found'); }) } as never);
    const { d, saved } = deps(api);
    const gone = vi.fn(async () => undefined);
    const res = await runSync({ ...d, calendarGone: gone }, planSyncOps([session()]));
    expect(res).toEqual({ ok: 0, failed: 1 });
    expect(gone).toHaveBeenCalledTimes(1);
    expect(api.upsertEvent).toHaveBeenCalledTimes(2);
    expect(saved[0].sync.state).toBe('error');
  });

  it('syncOptIn: calendar deleted in Google (404 on ACL create) -> calendarGone, recreated, shared', async () => {
    const share = vi.fn(async (_t: string, cal: string, email: string) => {
      if (cal === 'calA') throw new CalendarError(404, 'Not Found');
      return `user:${email}`;
    });
    const { d, saved } = optDeps(fakeApi({ shareCalendar: share, unshareCalendar: vi.fn(async () => undefined) } as never));
    d.ensureCalendar.mockResolvedValueOnce('calA').mockResolvedValueOnce('calB');
    const gone = vi.fn(async () => undefined);
    await syncOptIn({ ...d, calendarGone: gone }, optIn({ state: 'shared', aclRuleId: 'old', sharedEmail: 'x@example.com' }));
    expect(gone).toHaveBeenCalledWith('calA');
    expect(share).toHaveBeenLastCalledWith('tok', 'calB', 'ath@example.com');
    expect(saved[0]).toMatchObject({ state: 'shared', aclRuleId: 'user:ath@example.com', sharedEmail: 'ath@example.com' });
  });
});

describe('coach-wide sync selection', () => {
  it('mergeSyncSessions dedupes by id, the window copy wins', () => {
    const coachWide = [session({ id: 'x', title: 'old' }), session({ id: 'y', athleteId: 'a2' })];
    const merged = mergeSyncSessions([session({ id: 'x', title: 'new' })], coachWide);
    expect(merged.map((s) => [s.id, s.title])).toEqual([['x', 'new'], ['y', 'Fingers']]);
  });

  it('groupOpsByAthlete: one group per current athlete, run-start athlete first, unknown athletes dropped', () => {
    const ops = planSyncOps([
      session({ id: '1', athleteId: 'a1' }),
      session({ id: '2', athleteId: 'a2' }),
      session({ id: '3', athleteId: 'a1', status: 'deleted', sync: { state: 'pending', eventId: 'e', error: '', syncedHash: '' } }),
      session({ id: '4', athleteId: 'gone' }),
      session({ id: '5', athleteId: 'a3' }),
    ]);
    const groups = groupOpsByAthlete(ops, ['a1', 'a2', 'a3'], 'a2');
    expect(groups.map((g) => [g.athleteId, g.ops.map((o) => o.session.id)])).toEqual([
      ['a2', ['2']],
      ['a1', ['1', '3']],
      ['a3', ['5']],
    ]);
    // Every op of a group belongs to that group's athlete (no cross-athlete calendar).
    for (const g of groups) expect(g.ops.every((o) => o.session.athleteId === g.athleteId)).toBe(true);
    expect(groupOpsByAthlete(ops, ['a1', 'a2', 'a3'], '').map((g) => g.athleteId)).toEqual(['a1', 'a2', 'a3']);
  });

  it('unsyncedSummary counts every current athlete, outside any window, incl. tombstones', () => {
    const sessions = [
      session({ id: '1', athleteId: 'a1', date: '2027-03-01' }),
      session({ id: '2', athleteId: 'a2', sync: { state: 'error', eventId: '', error: 'quota', syncedHash: '' } }),
      session({ id: '3', athleteId: 'a2', status: 'deleted' }),
      session({ id: '4', athleteId: 'a2', status: 'draft' }),
      session({ id: '5', athleteId: 'gone' }),
    ];
    expect(unsyncedSummary(sessions, new Set(['a1', 'a2']))).toEqual({ unsynced: 3, lastError: 'quota' });
  });
});
