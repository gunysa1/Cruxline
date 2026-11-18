// Pushes a coach's confirmed planned sessions to Google Calendar. Runs in the coach's browser;
// no server. runSync never throws and never drops a session: every failure is written back
// as sync.state 'error' (tombstones stay until their event delete succeeds).
import type * as calendarApi from './calendarApi';
import { invalidateToken } from './googleAuth';
import { syncHash } from '../planner/plannerService';
import type { CalendarOptIn, PlannedSession } from '../planner/types';

export { syncHash };

export type SyncOp = { kind: 'upsert'; session: PlannedSession } | { kind: 'delete'; session: PlannedSession };

export function planSyncOps(sessions: PlannedSession[]): SyncOp[] {
  const ops: SyncOp[] = [];
  for (const s of sessions) {
    if (s.status === 'deleted') {
      ops.push({ kind: 'delete', session: s });
    } else if (s.status === 'confirmed' && (s.sync?.state !== 'synced' || s.sync?.syncedHash !== syncHash(s))) {
      ops.push({ kind: 'upsert', session: s });
    }
  }
  return ops;
}

export interface SyncDeps {
  getToken: () => Promise<string>;
  api: typeof calendarApi;
  ensureCalendar: () => Promise<string>;
  save: (s: PlannedSession) => Promise<void>;
  remove: (s: PlannedSession) => Promise<void>;
  /**
   * The calendar itself is gone (deleted by hand in Google): forget `calendarId` (clear the
   * stored googleCalendarId) so the next ensureCalendar creates a new one.
   */
  calendarGone?: (calendarId: string) => Promise<void>;
}

/**
 * A 404 from creating an event / ACL rule means the calendar itself no longer exists
 * (upsertEvent already turns a missing EVENT into a create).
 */
export function isCalendarGone(e: unknown, api: Pick<typeof calendarApi, 'CalendarError'>): boolean {
  return e instanceof api.CalendarError && e.status === 404;
}

const MAX_ERROR = 500;

function messageOf(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  return (m || 'Unknown error').slice(0, MAX_ERROR);
}

function timeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export async function runSync(deps: SyncDeps, ops: SyncOp[]): Promise<{ ok: number; failed: number }> {
  let ok = 0;
  let failed = 0;
  if (ops.length === 0) return { ok, failed };

  const tz = timeZone();
  let token: Promise<string> | null = null;
  let calendarId: Promise<string> | null = null;
  const getToken = () => (token ??= deps.getToken());
  const getCalendar = () => (calendarId ??= getToken().then(() => deps.ensureCalendar()));

  const markError = async (s: PlannedSession, e: unknown) => {
    failed += 1;
    try {
      await deps.save({ ...s, sync: { ...s.sync, state: 'error', error: messageOf(e) } });
    } catch (saveErr) {
      console.error('calendar sync: could not record error', s.id, saveErr);
    }
  };

  for (const op of ops) {
    const s = op.session;
    let newEventId = '';
    try {
      if (op.kind === 'delete') {
        if (s.sync?.eventId) {
          await deps.api.deleteEvent(await getToken(), await getCalendar(), s.sync.eventId);
        }
        await deps.remove(s);
      } else {
        for (let attempt = 0; ; attempt++) {
          const t = await getToken();
          const cal = await getCalendar();
          try {
            newEventId = await deps.api.upsertEvent(t, cal, s.sync?.eventId ?? '', deps.api.toEventBody(s, tz));
            break;
          } catch (e) {
            if (attempt > 0 || !deps.calendarGone || !isCalendarGone(e, deps.api)) throw e;
            await deps.calendarGone(cal);
            calendarId = null; // recreated by the next getCalendar()
          }
        }
        await deps.save({ ...s, sync: { state: 'synced', eventId: newEventId, error: '', syncedHash: syncHash(s) } });
      }
      ok += 1;
    } catch (e) {
      if (e instanceof deps.api.CalendarError && e.status === 401) {
        invalidateToken();
        token = null; // the next op asks for a fresh (silent) token
      }
      // An event created before a failing write-back must be remembered: a retry then PUTs
      // that event instead of POSTing a duplicate.
      await markError(newEventId ? { ...s, sync: { ...s.sync, eventId: newEventId } } : s, e);
    }
  }
  return { ok, failed };
}

/** Identity of a sync attempt: same content + status + event = same outcome expected. */
export function attemptKey(s: PlannedSession): string {
  return `${s.status}|${s.sync?.eventId ?? ''}|${syncHash(s)}`;
}

/**
 * Loop guard for automatic runs: skips ops whose identical attempt already failed this
 * session (cleared on planner open / manual retry / reconnect), and patches in event ids
 * learned from a just-finished upsert the snapshot may not show yet (no duplicate events).
 */
export function retryableOps(
  ops: SyncOp[],
  failed: ReadonlyMap<string, string>,
  knownEventIds: ReadonlyMap<string, string>,
): SyncOp[] {
  return ops
    .filter((op) => failed.get(op.session.id) !== attemptKey(op.session))
    .map((op) => {
      const known = knownEventIds.get(op.session.id);
      if (op.kind !== 'upsert' || op.session.sync?.eventId || !known) return op;
      return { kind: 'upsert', session: { ...op.session, sync: { ...op.session.sync, eventId: known } } };
    });
}

/**
 * The calendar a sync run for `athleteId` may write to: this run's own cache entry, else the
 * planning snapshot captured at run start — only if it belongs to the same athlete. '' means
 * "create one". Never consult the latest (possibly switched) snapshot here.
 */
export function runCalendarId(
  athleteId: string,
  runStartPlanning: { athleteId: string; googleCalendarId: string } | null,
  cache: ReadonlyMap<string, string>,
): string {
  const cached = cache.get(athleteId);
  if (cached) return cached;
  if (runStartPlanning && runStartPlanning.athleteId === athleteId) return runStartPlanning.googleCalendarId || '';
  return '';
}

/**
 * Sessions the sync loop considers: the selected athlete's loaded window (may include
 * hash-mismatched docs) plus every coach-wide pending/error doc (any athlete, any date,
 * incl. tombstones). Deduped by id; the window copy wins.
 */
export function mergeSyncSessions(windowSessions: PlannedSession[], coachWide: PlannedSession[]): PlannedSession[] {
  const byId = new Map<string, PlannedSession>();
  for (const s of coachWide) byId.set(s.id, s);
  for (const s of windowSessions) byId.set(s.id, s);
  return [...byId.values()];
}

/**
 * Ops grouped per athlete — each group is synced on THAT athlete's own calendar. Only the
 * coach's current athletes (in roster order), with `first` (the run-start athlete) first.
 * Ops of unknown athletes are dropped (no calendar name, not the coach's athlete any more).
 */
export function groupOpsByAthlete(
  ops: SyncOp[],
  athleteOrder: readonly string[],
  first: string,
): Array<{ athleteId: string; ops: SyncOp[] }> {
  const known = new Set(athleteOrder);
  const byAthlete = new Map<string, SyncOp[]>();
  for (const op of ops) {
    const id = op.session.athleteId;
    if (!known.has(id)) continue;
    const list = byAthlete.get(id);
    if (list) list.push(op);
    else byAthlete.set(id, [op]);
  }
  const order = first && known.has(first) ? [first, ...athleteOrder.filter((x) => x !== first)] : [...athleteOrder];
  return order.filter((id) => byAthlete.has(id)).map((athleteId) => ({ athleteId, ops: byAthlete.get(athleteId)! }));
}

/** Toolbar summary across all of the coach's current athletes. */
export function unsyncedSummary(
  sessions: PlannedSession[],
  athleteIds: ReadonlySet<string>,
): { unsynced: number; lastError: string } {
  const ops = planSyncOps(sessions.filter((s) => athleteIds.has(s.athleteId)));
  const err = ops.find((o) => o.session.sync?.state === 'error')?.session.sync.error ?? '';
  return { unsynced: ops.length, lastError: err };
}

// ---------------------------------------------------------------------------
// Athlete calendar sharing (read-only ACL on the athlete's "Cruxline · <name>" calendar)
// ---------------------------------------------------------------------------

/** Prefix of the error stored when Google refuses the ACL change (403); the UI localizes it. */
export const SHARE_FORBIDDEN_ERROR = 'calendar-share-forbidden';

/** Does Google's state differ from what the athlete asked for? */
export function optInNeedsAction(o: CalendarOptIn): boolean {
  if (o.enabled) return o.state !== 'shared' || (o.sharedEmail ?? '') !== o.email;
  return !!o.aclRuleId;
}

/**
 * Opt-ins whose current Google share must be REMOVED (sharing turned off, or the email changed
 * so the old address's share is stale). Disconnect removes these with the current account's
 * token first: once the links are reset, nothing could delete them any more.
 */
export function pendingShareRemovals(optIns: CalendarOptIn[]): CalendarOptIn[] {
  return optIns.filter((o) => !!o.aclRuleId && (!o.enabled || (o.sharedEmail ?? '') !== o.email));
}

/** Identity of a sharing attempt: the same inputs are expected to give the same outcome. */
export function optInAttemptKey(o: CalendarOptIn): string {
  return `${o.enabled ? 1 : 0}|${o.email}|${o.aclRuleId}|${o.sharedEmail ?? ''}`;
}

/**
 * Opt-ins the coach's browser should process now: the coach's current athletes only, needing
 * action, and not already attempted with identical inputs this planner session.
 */
export function optInsToSync(
  optIns: CalendarOptIn[],
  athleteIds: ReadonlySet<string>,
  attempted: ReadonlyMap<string, string>,
): CalendarOptIn[] {
  return optIns.filter(
    (o) => athleteIds.has(o.athleteId) && optInNeedsAction(o) && attempted.get(o.athleteId) !== optInAttemptKey(o),
  );
}

export interface OptInDeps {
  getToken: () => Promise<string>;
  api: typeof calendarApi;
  /** The calendar of THIS opt-in's athlete (created if missing). */
  ensureCalendar: () => Promise<string>;
  saveOptIn: (o: CalendarOptIn) => Promise<void>;
  /** As SyncDeps.calendarGone: forget this athlete's deleted calendar so it is recreated. */
  calendarGone?: (calendarId: string) => Promise<void>;
}

function shareErrorOf(e: unknown, api: typeof calendarApi): string {
  if (e instanceof api.CalendarError && e.status === 403) {
    return `${SHARE_FORBIDDEN_ERROR}: Google refused to share the calendar (403 ${e.message}). Reconnect Google Calendar with full calendar permission.`.slice(0, MAX_ERROR);
  }
  return messageOf(e);
}

/**
 * Brings one athlete's Google share in line with their opt-in. Never throws. A missing token
 * writes nothing (the caller shows Reconnect); a Google failure is recorded as state 'error'
 * with aclRuleId/sharedEmail describing what actually still exists in Google.
 */
export async function syncOptIn(deps: OptInDeps, o: CalendarOptIn): Promise<void> {
  if (!optInNeedsAction(o)) return;
  let token: string;
  try {
    token = await deps.getToken();
  } catch {
    return;
  }

  let aclRuleId = o.aclRuleId;
  let sharedEmail = o.sharedEmail ?? '';
  let next: CalendarOptIn;
  try {
    let calendarId = await deps.ensureCalendar();
    if (o.enabled) {
      if (aclRuleId && sharedEmail !== o.email) {
        await deps.api.unshareCalendar(token, calendarId, aclRuleId); // 404 = already gone
        aclRuleId = '';
        sharedEmail = '';
      }
      let ruleId: string;
      try {
        ruleId = await deps.api.shareCalendar(token, calendarId, o.email);
      } catch (e) {
        if (!deps.calendarGone || !isCalendarGone(e, deps.api)) throw e;
        // The calendar was deleted in Google (its ACL rules went with it): recreate and share.
        aclRuleId = '';
        sharedEmail = '';
        await deps.calendarGone(calendarId);
        calendarId = await deps.ensureCalendar();
        ruleId = await deps.api.shareCalendar(token, calendarId, o.email);
      }
      next = { ...o, state: 'shared', aclRuleId: ruleId, sharedEmail: o.email, error: '' };
    } else {
      await deps.api.unshareCalendar(token, calendarId, aclRuleId);
      next = { ...o, state: 'removed', aclRuleId: '', sharedEmail: '', error: '' };
    }
  } catch (e) {
    if (e instanceof deps.api.CalendarError && e.status === 401) invalidateToken();
    next = { ...o, state: 'error', aclRuleId, sharedEmail, error: shareErrorOf(e, deps.api) };
  }

  try {
    await deps.saveOptIn(next);
  } catch (saveErr) {
    // Google may already reflect `next`; the next run re-shares (idempotent) or re-unshares (404 ok).
    console.error('calendar sharing: could not record outcome', o.athleteId, saveErr);
  }
}
