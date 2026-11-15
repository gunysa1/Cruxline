import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as calendarApi from './calendarApi';
import { getAccessToken, isCalendarConfigured, preloadGis } from './googleAuth';
import {
  attemptKey,
  optInAttemptKey,
  optInNeedsAction,
  optInsToSync,
  planSyncOps,
  retryableOps,
  runCalendarId,
  runSync,
  syncOptIn,
} from './syncEngine';
import {
  getPlanning,
  recordOptInShare,
  removePlannedSession,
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
function writeFlag(coachId: string): void {
  try {
    localStorage.setItem(flagKey(coachId), '1');
  } catch {
    /* storage unavailable: connection lasts for this page only */
  }
}

export type CalendarSyncHint = '' | 'loading' | 'connectFailed' | 'reconnect';

export interface CalendarSync {
  configured: boolean;
  connected: boolean;
  needsReconnect: boolean;
  syncing: boolean;
  /** Sessions (incl. tombstones) in the loaded window that are not in Google yet. */
  unsynced: number;
  /** First sync error message in the window, for a tooltip. */
  lastError: string;
  /** Athletes whose calendar share failed (and still needs action). */
  shareErrors: number;
  /** First such error message, for a tooltip. */
  shareError: string;
  hint: CalendarSyncHint;
  /** Call directly from a click handler (opens Google's popup inside the gesture). */
  connect: () => void;
  retry: () => void;
}

interface Args {
  teamId: string;
  coachId: string;
  athleteId: string;
  athleteName: string;
  planning: AthletePlanning | null;
  sessions: PlannedSession[]; // raw, incl. 'deleted' tombstones
  loading: boolean;
  /** The coach's current athletes (id + name for the calendar title). */
  athletes: { id: string; name: string }[];
  /** All of the coach's calendar opt-ins (useCoachOptIns), not only the selected athlete's. */
  optIns: CalendarOptIn[];
  optInsLoading: boolean;
}

/**
 * Keeps the selected athlete's loaded sessions (usePlannerData window) in Google Calendar,
 * and every athlete's calendar share in line with their opt-in (each athlete's own calendar).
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

  /** The calendar of `athleteId`, from this hook's cache or that athlete's OWN planning doc; created if missing. */
  const ensureCalendarFor = useCallback(
    async (teamId: string, coachId: string, athleteId: string, athleteName: string, planning: AthletePlanning | null) => {
      const known = runCalendarId(athleteId, planning, calendarIds.current);
      if (known) return known;
      const t = await getAccessToken({ interactive: false });
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const created = await calendarApi.createCalendar(t, `Cruxline · ${athleteName}`, tz);
      const stored = await setPlanningCalendarId(teamId, coachId, athleteId, created);
      calendarIds.current.set(athleteId, stored);
      return stored;
    },
    [],
  );

  const runOnce = useCallback(async () => {
    const a = latest.current;
    if (!a.teamId) return;
    const ops =
      a.athleteId && !a.loading ? retryableOps(planSyncOps(a.sessions), failed.current, knownEventIds.current) : [];
    const shares = a.optInsLoading
      ? []
      : optInsToSync(a.optIns, new Set(a.athletes.map((x) => x.id)), shareAttempts.current);
    if (ops.length === 0 && shares.length === 0) return;
    setSyncing(true);

    try {
      await getAccessToken({ interactive: false }); // cached afterwards; bail out early if it fails
    } catch {
      setNeedsReconnect(true);
      return; // nothing written: sessions stay pending and are counted as "not synced"
    }

    // Everything below uses the run-start snapshot `a`, never latest.current (athlete may switch).
    const { teamId, coachId, athleteId, athleteName, planning } = a;
    const switched = () => latest.current.athleteId !== athleteId;
    let calendarId = '';
    let tokenFailed = false;
    const deps: Parameters<typeof runSync>[0] = {
      getToken: async () => {
        try {
          return await getAccessToken({ interactive: false });
        } catch (e) {
          tokenFailed = true;
          setNeedsReconnect(true);
          throw e;
        }
      },
      api: calendarApi,
      ensureCalendar: async () => (calendarId = await ensureCalendarFor(teamId, coachId, athleteId, athleteName, planning)),
      save: async (s) => {
        if (s.sync.state === 'error') failed.current.set(s.id, attemptKey(s));
        else failed.current.delete(s.id);
        if (s.sync.state === 'synced' && s.sync.eventId) knownEventIds.current.set(s.id, s.sync.eventId);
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
    // One op at a time so a switch of athlete aborts the rest of this run without marking
    // errors; the next run (for whichever athlete is selected) picks them up.
    for (const op of ops) {
      if (switched() || tokenFailed) break;
      await runSync(deps, [op]);
    }

    // Calendar sharing for every athlete that needs it, one at a time. Each uses THAT
    // athlete's calendar: cache, else their own planning doc fetched by id, else created.
    // Never the selected athlete's planning (`planning` above) for anyone else.
    for (const o of shares) {
      if (tokenFailed) break;
      shareAttempts.current.set(o.athleteId, optInAttemptKey(o));
      const name = a.athletes.find((x) => x.id === o.athleteId)?.name ?? '';
      await syncOptIn(
        {
          getToken: deps.getToken,
          api: calendarApi,
          ensureCalendar: async () => {
            const own = calendarIds.current.has(o.athleteId) ? null : await getPlanning(teamId, o.athleteId);
            return ensureCalendarFor(teamId, coachId, o.athleteId, name, own);
          },
          saveOptIn: (next) => recordOptInShare(teamId, next),
        },
        o,
      );
    }
  }, [ensureCalendarFor]);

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
    if (!active || args.loading || !args.athleteId) return;
    const timer = setTimeout(() => void kick(), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [active, args.loading, args.athleteId, args.sessions, args.planning, args.optIns, args.optInsLoading, kickCount, kick]);

  const connect = useCallback(() => {
    if (!configured) return;
    setHint('');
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
      },
    );
  }, [configured]);

  const retry = useCallback(() => {
    failed.current.clear();
    shareAttempts.current.clear();
    setKickCount((n) => n + 1);
  }, []);

  const { unsynced, lastError } = useMemo(() => {
    const ops = planSyncOps(args.sessions);
    const err = ops.find((o) => o.session.sync?.state === 'error')?.session.sync.error ?? '';
    return { unsynced: ops.length, lastError: err };
  }, [args.sessions]);

  const { shareErrors, shareError } = useMemo(() => {
    const ids = new Set(args.athletes.map((x) => x.id));
    const errs = args.optIns.filter((o) => ids.has(o.athleteId) && o.state === 'error' && optInNeedsAction(o));
    return { shareErrors: errs.length, shareError: errs[0]?.error ?? '' };
  }, [args.optIns, args.athletes]);

  return { configured, connected, needsReconnect, syncing, unsynced, lastError, shareErrors, shareError, hint, connect, retry };
}
