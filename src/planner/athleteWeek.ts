import type { SaveTrainingSessionParams } from '../firebase/trainingSessionPayload';
import type { AthleteProfile, TrainingSession } from '../types/climbing';
import { addDays, durationFromTimes, weekDates } from './dates';
import type { AthleteDay, CalendarOptIn, ChangeRequest, PlannedSession, PlannerWeek } from './types';

const MAX_MINUTES = 360;

export type PlannedLogResult = { ok: true; params: SaveTrainingSessionParams } | { ok: false; error: 'minutes' | 'rpe' };

/**
 * saveTrainingSession params for an athlete's "How did it go?" on a planned
 * session. Duration is end − start when the session has times, else the
 * athlete-entered minutes (integer 1–360).
 */
export function buildPlannedLog(input: {
  teamId: string;
  athlete: Pick<AthleteProfile, 'id' | 'coachId' | 'linkedUid'>;
  uid: string;
  session: PlannedSession;
  day: AthleteDay | null | undefined;
  rpe: number;
  minutes: string;
  note?: string;
  existing?: TrainingSession | null;
}): PlannedLogResult {
  const { session, existing } = input;
  if (!Number.isInteger(input.rpe) || input.rpe < 1 || input.rpe > 10) return { ok: false, error: 'rpe' };

  let duration = durationFromTimes(session.startTime, session.endTime);
  if (duration === null) {
    const m = input.minutes.trim();
    const n = /^\d+$/.test(m) ? Number(m) : NaN;
    if (!Number.isInteger(n) || n < 1 || n > MAX_MINUTES) return { ok: false, error: 'minutes' };
    duration = n;
  }

  return {
    ok: true,
    params: {
      existingSession: existing ?? undefined,
      teamId: input.teamId,
      coachId: existing?.coachId ?? input.athlete.coachId,
      athleteId: input.athlete.id,
      athleteUid: existing?.athleteUid ?? input.uid,
      authorUid: existing?.authorUid ?? input.uid,
      actorRole: 'athlete',
      date: session.date,
      sessionType: session.sessionType,
      durationMinutes: Math.min(duration, MAX_MINUTES),
      rpe: input.rpe,
      maxGradeIndex: existing?.maxGradeIndex ?? 0,
      problemsAttempted: existing?.problemsAttempted ?? 0,
      problemsSent: existing?.problemsSent ?? 0,
      readinessScore: input.day?.readiness ?? 3,
      exercisesOrRoutes: existing?.exercisesOrRoutes ?? [],
      coachComments: existing?.coachComments ?? '',
      athleteFeedback: input.note ?? existing?.athleteFeedback ?? '',
      plannedSessionId: existing?.plannedSessionId ?? session.id,
    },
  };
}

/** The athlete's log for a planned session, if any. */
export function findPlannedLog(logs: TrainingSession[], plannedSessionId: string): TrainingSession | null {
  return logs.find((l) => l.plannedSessionId === plannedSessionId) ?? null;
}

export function yesterdaySummary(days: AthleteDay[], date: string): string {
  const prev = addDays(date, -1);
  return days.find((d) => d.date === prev)?.summary ?? '';
}

export interface StripMarker {
  date: string;
  sessionCount: number;
  isRest: boolean;
  hasCompetition: boolean;
  /** Every session that day has a log. */
  allLogged: boolean;
}

export function weekStripMarkers(
  sunday: string,
  sessions: PlannedSession[],
  week: Pick<PlannerWeek, 'days'> | null,
  logs: TrainingSession[],
): StripMarker[] {
  const logged = new Set(logs.map((l) => l.plannedSessionId).filter(Boolean));
  return weekDates(sunday).map((date) => {
    const mine = sessions.filter((s) => s.date === date && s.status === 'confirmed');
    const wd = week?.days.find((d) => d.date === date);
    return {
      date,
      sessionCount: mine.length,
      isRest: !!wd?.isRest,
      hasCompetition: !!wd?.context.some((c) => c.kind === 'competition'),
      allLogged: mine.length > 0 && mine.every((s) => logged.has(s.id)),
    };
  });
}

/** Requests about a date the athlete should still see (pending first, then decided). */
export function dayRequests(requests: ChangeRequest[], date: string): ChangeRequest[] {
  return requests
    .filter((r) => r.date === date && r.status !== 'withdrawn')
    .sort((a, b) => Number(b.status === 'pending') - Number(a.status === 'pending'));
}

export type OptInStatus = 'off' | 'pending' | 'shared' | 'error';

/**
 * What the athlete sees about calendar sharing. The athlete can't reset the coach-owned
 * `state`, so "Shared" also requires the shared email to match the current one.
 */
export function optInStatus(
  o: Pick<CalendarOptIn, 'enabled' | 'state' | 'email' | 'aclRuleId' | 'sharedEmail'> | null,
): OptInStatus {
  if (!o) return 'off';
  if (o.enabled) {
    if (o.state === 'error') return 'error';
    return o.state === 'shared' && (o.sharedEmail ?? '') === o.email ? 'shared' : 'pending';
  }
  // Turned off but still shared in Google: waiting for the coach to remove access.
  if (!o.aclRuleId) return 'off';
  return o.state === 'error' ? 'error' : 'pending';
}
