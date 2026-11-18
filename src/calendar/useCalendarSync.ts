import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as calendarApi from './calendarApi';
import { getAccessToken, isCalendarConfigured, preloadGis, revokeAccess } from './googleAuth';
import {
  attemptKey,
  groupOpsByAthlete,
  mergeSyncSessions,
  optInAttemptKey,
  optInNeedsAction,
  optInsToSync,
  pendingShareRemovals,
  planSyncOps,
  retryableOps,
  runCalendarId,
  runSync,
  syncOptIn,
  unsyncedSummary,
} from './syncEngine';
import {
  clearPlanningCalendarId,
  getPlanning,
  recordOptInShare,
  removePlannedSession,
  resetCalendarLinks,
  setPlanningCalendarId,
  updateSessionSync,
} from '../planner/plannerService';
import type { AthletePlanning, CalendarOptIn, PlannedSession } from '../planner/types';

const DEBOUNCE_MS = 1200;
const flagKey = (coachId: string) => `cruxline.gcalSync.${coachId}`;

function readFlag(coachId: string): boolean {
  try {
    return !!coachId && localStorage.getItem(flagKey(coachId)) === '1';
  } catch {
    return false;
  }
}
function clearFlag(coachId: string): void {
  try {
    localStorage.removeItem(flagKey(coachId));
  } catch {
    /* storage unavailable */
  }
}
function writeFlag(coachId: string): void {
  try {
    localStorage.setItem(flagKey(coachId), '1');
  } catch {
    /* storage unavailable: connection lasts for this page only */
  }
}

export type CalendarSyncHint = '' | 'loading' | 'connectFailed' | 'reconnect' | 'disconnectFailed' | 'disconnectShares';

export interface CalendarSync {
  configured: boolean;
  connected: boolean;
  needsReconnect: boolean;
  syncing: boolean;
  /** Sessions (incl. tombstones) of ALL the coach's athletes that are not in Google yet. */
  unsynced: number;
  /** First such sync error message, for a tooltip. */
  lastError: string;
  /** Athletes whose calendar share failed (and still needs action). */
  shareErrors: number;
  /** First such error message, for a tooltip. */
  shareError: string;
  hint: CalendarSyncHint;
  /** Google's own error text for a failed Connect (shown under the hint). */
  hintDetail: string;
  /** Call directly from a click handler (opens Google's popup inside the gesture). */
  connect: () => void;
  retry: () => void;
  /** True while Disconnect is resetting the calendar links. */
  disconnecting: boolean;
  /** Stop syncing to the current Google account and forget its calendars (see resetCalendarLinks). */
  disconnect: () => Promise<void>;
}

interface Args {
  teamId: string;
  coachId: string;
  athleteId: string;
  athleteName: string;
  planning: AthletePlanning | null;
  sessions: PlannedSession[]; // raw, incl. 'deleted' tombstones
  loading: boolean;
  /** Coach-wide sync.state pending/error sessions, any athlete/date (useCoachUnsyncedSessions). */
  pendingSessions: PlannedSession[];
  pendingLoading: boolean;
  /** The coach's current athletes (id + name for the calendar title). */
  athletes: { id: string; name: string }[];
  /** All of the coach's calendar opt-ins (useCoachOptIns), not only the selected athlete's. */
  optIns: CalendarOptIn[];
  optInsLoading: boolean;
}

/**
 * Keeps every athlete's unsynced sessions in Google Calendar — the coach-wide pending/error
 * queue plus the selected athlete's loaded window — each on THAT athlete's own calendar, and
 * every athlete's calendar share in line with their opt-in (also on their own calendar).
 * Automatic runs only ever use a silent token; on failure it asks for "Reconnect" instead
 * of popping up a window. Debounced and single-flight; an attempt that failed is not
 * retried automatically until the session changes, the planner is reopened, or Retry.
 */
export function useCalendarSync(args: Args): CalendarSync {
  const configured = isCalendarConfigured();
  const [connected, setConnected] = useState(() => configured && readFlag(args.coachId));
  const [needsReconnect, setNeedsReconnect] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [hint, setHint] = useState<CalendarSyncHint>('');
  const [hintDetail, setHintDetail] = useState('');
  const [disconnecting, setDisconnecting] = useState(false);
  const [kickCount, setKickCount] = useState(0);

  const latest = useRef(args);
  latest.current = args;
  const running = useRef(false);
  const rerun = useRef(false);
  const failed = useRef(new Map<string, string>());
  const knownEventIds = useRef(new Map<string, string>());
  const calendarIds = useRef(new Map<string, string>());
  const shareAttempts = useRef(new Map<string, string>());

  useEffect(() => {
    if (configured) void preloadGis();
  }, [configured]);

  useEffect(() => {
    setConnected(configured && readFlag(args.coachId));
  }, [configured, args.coachId]);

  // Planner open / athlete switch = a retry of earlier failures.
  useEffect(() => {
    failed.current.clear();
  }, [args.athleteId]);

  const goneCalendars = useRef(new Set<string>());

  /** The calendar of `athleteId`, from this hook's cache or that athlete's OWN planning doc; created if missing. */
  const ensureCalendarFor = useCallback(
    async (teamId: string, coachId: string, athleteId: string, athleteName: string, planning: AthletePlanning | null) => {
      const known = runCalendarId(athleteId, planning, calendarIds.current);
      if (known && !goneCalendars.current.has(known)) return known;
      const t = await getAccessToken({ interactive: false });
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const created = await calendarApi.createCalendar(t, `Cruxline · ${athleteName}`, tz);
      const stored = await setPlanningCalendarId(teamId, coachId, athleteId, created);
      calendarIds.current.set(athleteId, stored);
      return stored;
    },
    [],
  );

  /** Google says `calendarId` no longer exists (deleted by hand): forget it so it is recreated. */
  const calendarGoneFor = useCallback(async (teamId: string, athleteId: string, calendarId: string) => {
    goneCalendars.current.add(calendarId);
    if (calendarIds.current.get(athleteId) === calendarId) calendarIds.current.delete(athleteId);
    await clearPlanningCalendarId(teamId, athleteId, calendarId);
  }, []);

  const runOnce = useCallback(async () => {
    const a = latest.current;
    if (!a.teamId) return;
    // Coach-wide queue (any athlete, any date) + the selected athlete's loaded window.
    const sources = mergeSyncSessions(
      a.athleteId && !a.loading ? a.sessions : [],
      a.pendingLoading ? [] : a.pendingSessions,
    );
    const ops = retryableOps(planSyncOps(sources), failed.current, knownEventIds.current);
    const groups = groupOpsByAthlete(ops, a.athletes.map((x) => x.id), a.athleteId);
    const shares = a.optInsLoading
      ? []
      : optInsToSync(a.optIns, new Set(a.athletes.map((x) => x.id)), shareAttempts.current);
    if (groups.length === 0 && shares.length === 0) return;
    setSyncing(true);

    try {
      await getAccessToken({ interactive: false }); // cached afterwards; bail out early if it fails
    } catch {
      setNeedsReconnect(true);
      return; // nothing written: sessions stay pending and are counted as "not synced"
    }

    // Everything below uses the run-start snapshot `a`, never latest.current (athlete may switch).
    const { teamId, coachId } = a;
    let tokenFailed = false;
    const getToken = async () => {
      try {
        return await getAccessToken({ interactive: false });
      } catch (e) {
        tokenFailed = true;
        setNeedsReconnect(true);
        throw e;
      }
    };
    /** THIS athlete's planning: the run-start snapshot only if it is theirs, else their own doc by id. */
    const planningOf = async (athleteId: string): Promise<AthletePlanning | null> => {
      if (calendarIds.current.has(athleteId)) return null; // cache wins in runCalendarId
      if (a.planning && a.planning.athleteId === athleteId) return a.planning;
      return getPlanning(teamId, athleteId);
    };
    const nameOf = (athleteId: string) => a.athletes.find((x) => x.id === athleteId)?.name ?? '';

    // One group per athlete, each on that athlete's own calendar. A switch of the selected
    // athlete does not abort the queue: every op already carries its own athlete.
    for (const group of groups) {
      if (tokenFailed) break;
      const athleteId = group.athleteId;
      let calendarId = '';
      const deps: Parameters<typeof runSync>[0] = {
        getToken,
        api: calendarApi,
        ensureCalendar: async () =>
          (calendarId = await ensureCalendarFor(teamId, coachId, athleteId, nameOf(athleteId), await planningOf(athleteId))),
        calendarGone: (gone) => calendarGoneFor(teamId, athleteId, gone),
        save: async (s) => {
          if (s.sync.state === 'error') failed.current.set(s.id, attemptKey(s));
          else failed.current.delete(s.id);
          if (s.sync.eventId) knownEventIds.current.set(s.id, s.sync.eventId);
          const exists = await updateSessionSync(teamId, s.id, s.sync);
          if (!exists && s.sync.state === 'synced' && s.sync.eventId && calendarId) {
            // Deleted in Cruxline while its event was being created: don't leave the event behind.
            try {
              await calendarApi.deleteEvent(await getAccessToken({ interactive: false }), calendarId, s.sync.eventId);
            } catch (e) {
              console.error('calendar sync: orphan event cleanup failed', s.id, e);
            }
          }
        },
        remove: async (s) => {
          knownEventIds.current.delete(s.id);
          failed.current.delete(s.id);
          await removePlannedSession(teamId, s.id);
        },
      };
      for (const op of group.ops) {
        if (tokenFailed) break;
        await runSync(deps, [op]);
      }
    }

    // Calendar sharing for every athlete that needs it, one at a time. Each uses THAT
    // athlete's calendar: cache, else their own planning doc fetched by id, else created.
    // Never the selected athlete's planning for anyone else.
    for (const o of shares) {
      if (tokenFailed) break;
      shareAttempts.current.set(o.athleteId, optInAttemptKey(o));
      await syncOptIn(
        {
          getToken,
          api: calendarApi,
          ensureCalendar: async () => {
            const own = calendarIds.current.has(o.athleteId) ? null : await getPlanning(teamId, o.athleteId);
            return ensureCalendarFor(teamId, coachId, o.athleteId, nameOf(o.athleteId), own);
          },
          calendarGone: (gone) => calendarGoneFor(teamId, o.athleteId, gone),
          saveOptIn: (next) => recordOptInShare(teamId, next),
        },
        o,
      );
    }
  }, [ensureCalendarFor, calendarGoneFor]);

  const kick = useCallback(async () => {
    if (running.current) {
      rerun.current = true;
      return;
    }
    running.current = true;
    try {
      await runOnce();
    } catch (e) {
      console.error('calendar sync failed', e);
    } finally {
      running.current = false;
      setSyncing(false);
      if (rerun.current) {
        rerun.current = false;
        setKickCount((n) => n + 1); // schedule another debounced pass
      }
    }
  }, [runOnce]);

  const active = configured && connected && !needsReconnect;
  useEffect(() => {
    if (!active || args.loading || args.pendingLoading) return;
    const timer = setTimeout(() => void kick(), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [
    active,
    args.loading,
    args.pendingLoading,
    args.athleteId,
    args.sessions,
    args.pendingSessions,
    args.planning,
    args.optIns,
    args.optInsLoading,
    kickCount,
    kick,
  ]);

  const connect = useCallback(() => {
    if (!configured) return;
    setHint('');
    setHintDetail('');
    // No await before this call: the popup must open inside the click gesture.
    getAccessToken({ interactive: true }).then(
      () => {
        writeFlag(latest.current.coachId);
        failed.current.clear();
        shareAttempts.current.clear();
        setConnected(true);
        setNeedsReconnect(false);
        setKickCount((n) => n + 1);
      },
      (e: unknown) => {
        const msg = e instanceof Error ? e.message : String(e);
        setHint(/still loading/i.test(msg) ? 'loading' : /permission not granted/i.test(msg) ? 'reconnect' : 'connectFailed');
        setHintDetail(msg);
      },
    );
  }, [configured]);

  const disconnect = useCallback(async () => {
    const { teamId, coachId } = latest.current;
    if (!teamId || !coachId) return;
    setDisconnecting(true);
    setHint('');
    setHintDetail('');
    setConnected(false); // stops new sync runs
    // Let a run already in flight finish so it cannot write old-account ids after the reset.
    for (let i = 0; i < 60 && running.current; i++) await new Promise((r) => setTimeout(r, 500));
    // Shares that should already be gone (sharing turned off / email changed) must be removed
    // NOW, with this account's token: after the reset nothing would remember them.
    const stale = pendingShareRemovals(latest.current.optIns);
    if (stale.length) {
      try {
        const token = await getAccessToken({ interactive: false });
        for (const o of stale) {
          const calendarId =
            calendarIds.current.get(o.athleteId) || (await getPlanning(teamId, o.athleteId))?.googleCalendarId || '';
          if (calendarId) await calendarApi.unshareCalendar(token, calendarId, o.aclRuleId); // 404 = already gone
        }
      } catch (e) {
        setConnected(true);
        setNeedsReconnect(true);
        setHint('disconnectShares');
        setHintDetail(e instanceof Error ? e.message : String(e));
        setDisconnecting(false);
        return;
      }
    }
    try {
      await resetCalendarLinks(teamId, coachId);
    } catch (e) {
      // Nothing was revoked yet: stay connected so the coach can try again.
      setConnected(true);
      setHint('disconnectFailed');
      setHintDetail(e instanceof Error ? e.message : String(e));
      setDisconnecting(false);
      return;
    }
    clearFlag(coachId);
    calendarIds.current.clear();
    knownEventIds.current.clear();
    failed.current.clear();
    shareAttempts.current.clear();
    goneCalendars.current.clear();
    setNeedsReconnect(false);
    try {
      await revokeAccess();
    } catch (e) {
      console.error('calendar disconnect: revoke failed', e);
    }
    setDisconnecting(false);
  }, []);

  const retry = useCallback(() => {
    failed.current.clear();
    shareAttempts.current.clear();
    setKickCount((n) => n + 1);
  }, []);

  const { unsynced, lastError } = useMemo(
    () =>
      unsyncedSummary(
        mergeSyncSessions(args.loading ? [] : args.sessions, args.pendingSessions),
        new Set(args.athletes.map((x) => x.id)),
      ),
    [args.sessions, args.loading, args.pendingSessions, args.athletes],
  );

  const { shareErrors, shareError } = useMemo(() => {
    const ids = new Set(args.athletes.map((x) => x.id));
    const errs = args.optIns.filter((o) => ids.has(o.athleteId) && o.state === 'error' && optInNeedsAction(o));
    return { shareErrors: errs.length, shareError: errs[0]?.error ?? '' };
  }, [args.optIns, args.athletes]);

  return { configured, connected, needsReconnect, syncing, unsynced, lastError, shareErrors, shareError, hint, hintDetail, connect, retry, disconnecting, disconnect };
}
