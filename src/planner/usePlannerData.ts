import { useEffect, useMemo, useState } from 'react';
import { collection, doc, onSnapshot, query, where, type Query, type QueryConstraint } from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import { addDays } from './dates';
import { getPlannerDb } from './plannerService';
import type { AthleteDay, AthletePlanning, CalendarOptIn, ChangeRequest, PlannedSession, PlannerBlock, PlannerWeek } from './types';

interface Live<T> {
  key: string;
  data: T[];
}

/**
 * Subscribes to one query. `build` returns null to stay idle. State is tagged
 * with `key` so results from a previous athlete/week never leak into the next.
 */
function useLive<T>(key: string | null, build: (db: Awaited<ReturnType<typeof getPlannerDb>>) => Query | null): { data: T[]; loading: boolean } {
  const [state, setState] = useState<Live<T>>({ key: '', data: [] });
  useEffect(() => {
    if (key === null) return;
    let unsub: (() => void) | undefined;
    let cancelled = false;
    getPlannerDb()
      .then((db) => {
        if (cancelled) return;
        const q = build(db);
        if (!q) {
          setState({ key, data: [] });
          return;
        }
        unsub = onSnapshot(
          q,
          (snap) => setState({ key, data: snap.docs.map((d) => d.data() as T) }),
          (err) => {
            console.error('planner subscription failed', key, err);
            setState({ key, data: [] });
          },
        );
      })
      .catch((err) => console.error('planner db unavailable', err));
    return () => {
      cancelled = true;
      unsub?.();
    };
    // `build` is derived from `key` only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  if (key === null) return { data: [], loading: false };
  return state.key === key ? { data: state.data, loading: false } : { data: [], loading: true };
}

export interface PlannerData {
  block: PlannerBlock | null;
  week: PlannerWeek | null;
  sessions: PlannedSession[];
  /** Raw session docs incl. 'deleted' tombstones (calendar sync input). */
  syncSessions: PlannedSession[];
  days: AthleteDay[];
  requests: ChangeRequest[];
  planning: AthletePlanning | null;
  optIn: CalendarOptIn | null;
  loading: boolean;
}

export function usePlannerData(athleteId: string | null, sunday: string): PlannerData {
  const { user, userAccount } = useAuth();
  const uid = user?.uid ?? null;
  const teamId = userAccount?.teamId ?? '';
  const isCoach = userAccount?.role === 'coach';
  const ready = !!(athleteId && uid && teamId);
  const base = ready ? `${teamId}|${isCoach ? 'c' : 'a'}|${uid}|${athleteId}` : null;

  const from = addDays(sunday, -7);
  const to = addDays(sunday, 13);

  const c = (name: string) => (db: Awaited<ReturnType<typeof getPlannerDb>>) => collection(db, 'teams', teamId, name);

  /** Athlete reads must carry the filters the rules demand. */
  const withRole = (athleteFilters: QueryConstraint[], coachFilters: QueryConstraint[] = []) =>
    isCoach ? coachFilters : athleteFilters;

  const blocks = useLive<PlannerBlock>(base && `${base}|blk`, (db) =>
    query(
      c('plannerBlocks')(db),
      where('athleteId', '==', athleteId),
      ...withRole([where('assignedUids', 'array-contains', uid)]),
    ),
  );
  const weeks = useLive<PlannerWeek>(base && `${base}|wk|${sunday}`, (db) =>
    query(
      c('plannerWeeks')(db),
      where('athleteId', '==', athleteId),
      where('startDate', '==', sunday),
      ...withRole([where('assignedUids', 'array-contains', uid)]),
    ),
  );
  const sessions = useLive<PlannedSession>(base && `${base}|ps|${from}|${to}`, (db) =>
    query(
      c('plannedSessions')(db),
      isCoach ? where('athleteId', '==', athleteId) : where('athleteUid', '==', uid),
      ...withRole([where('status', '==', 'confirmed')]),
      where('date', '>=', from),
      where('date', '<=', to),
    ),
  );
  const days = useLive<AthleteDay>(base && `${base}|day|${from}|${to}`, (db) =>
    query(
      c('athleteDays')(db),
      isCoach ? where('athleteId', '==', athleteId) : where('athleteUid', '==', uid),
      where('date', '>=', from),
      where('date', '<=', to),
    ),
  );
  const requests = useLive<ChangeRequest>(base && `${base}|req`, (db) =>
    query(
      c('changeRequests')(db),
      where('athleteId', '==', athleteId),
      ...withRole([where('athleteUid', '==', uid)]),
    ),
  );
  const optIns = useLive<CalendarOptIn>(base && `${base}|opt`, (db) =>
    query(
      c('calendarOptIns')(db),
      where('athleteId', '==', athleteId),
      ...withRole([where('athleteUid', '==', uid)]),
    ),
  );

  // Planning profile is coach-only (athletes have no read access).
  const [planningState, setPlanningState] = useState<{ key: string; data: AthletePlanning | null }>({ key: '', data: null });
  const planningKey = base && isCoach ? `${base}|plan` : null;
  useEffect(() => {
    if (!planningKey) return;
    let unsub: (() => void) | undefined;
    let cancelled = false;
    getPlannerDb().then((db) => {
      if (cancelled) return;
      unsub = onSnapshot(
        doc(db, 'teams', teamId, 'athletePlanning', athleteId as string),
        (snap) => setPlanningState({ key: planningKey, data: snap.exists() ? (snap.data() as AthletePlanning) : null }),
        (err) => {
          console.error('planner planning subscription failed', err);
          setPlanningState({ key: planningKey, data: null });
        },
      );
    });
    return () => {
      cancelled = true;
      unsub?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planningKey]);

  return useMemo(() => {
    // Latest block that has started on or before this week.
    const block =
      [...blocks.data]
        .filter((b) => b.startDate <= sunday)
        .sort((a, b) => b.startDate.localeCompare(a.startDate))[0] ?? null;
    const planningLoading = !!planningKey && planningState.key !== planningKey;
    return {
      block,
      week: weeks.data[0] ?? null,
      // Coach sees drafts too; tombstones ('deleted') only await calendar cleanup.
      sessions: sessions.data.filter((s) => s.status !== 'deleted'),
      syncSessions: sessions.data,
      days: days.data,
      requests: requests.data,
      planning: planningKey && planningState.key === planningKey ? planningState.data : null,
      optIn: optIns.data[0] ?? null,
      loading:
        blocks.loading || weeks.loading || sessions.loading || days.loading || requests.loading || optIns.loading || planningLoading,
    };
  }, [blocks, weeks, sessions, days, requests, optIns, planningKey, planningState, sunday]);
}

/**
 * Every calendar opt-in of the coach's team athletes (coach only; rules allow the team coach
 * to list). Drives athlete calendar sharing for all athletes, not only the selected one.
 */
export function useCoachOptIns(): { optIns: CalendarOptIn[]; loading: boolean } {
  const { user, userAccount } = useAuth();
  const uid = user?.uid ?? '';
  const teamId = userAccount?.teamId ?? '';
  const key = uid && teamId && userAccount?.role === 'coach' ? `${teamId}|c|${uid}|optins` : null;
  const live = useLive<CalendarOptIn>(key, (db) =>
    query(collection(db, 'teams', teamId, 'calendarOptIns'), where('coachId', '==', uid)),
  );
  return { optIns: live.data, loading: live.loading };
}

/**
 * Every planned session of the coach that is not in Google yet: sync.state 'pending' or 'error'
 * (confirmed edits, and 'deleted' tombstones, which stay pending/error until removed). Any
 * athlete, any date — the calendar sync's coach-wide queue, independent of the open week.
 */
export function useCoachUnsyncedSessions(): { sessions: PlannedSession[]; loading: boolean } {
  const { user, userAccount } = useAuth();
  const uid = user?.uid ?? '';
  const teamId = userAccount?.teamId ?? '';
  const key = uid && teamId && userAccount?.role === 'coach' ? `${teamId}|c|${uid}|unsynced` : null;
  const live = useLive<PlannedSession>(key, (db) =>
    query(
      collection(db, 'teams', teamId, 'plannedSessions'),
      where('coachId', '==', uid),
      where('sync.state', 'in', ['pending', 'error']),
    ),
  );
  return { sessions: live.data, loading: live.loading };
}
