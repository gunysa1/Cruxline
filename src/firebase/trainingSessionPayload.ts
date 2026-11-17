import { serverTimestamp } from 'firebase/firestore';
import {
  SCHEMA_LIMITS,
  type ExerciseOrRouteItem,
  type SessionType,
  type TrainingSession,
} from '../types/climbing';
import { createId } from '../utils/climbing';

export interface SaveTrainingSessionParams {
  existingSession?: TrainingSession;
  teamId: string;
  coachId: string;
  athleteId: string;
  athleteUid: string;
  authorUid: string;
  actorRole: 'coach' | 'athlete';
  date: string;
  sessionType: SessionType;
  durationMinutes: number;
  rpe: number;
  maxGradeIndex: number;
  problemsAttempted: number;
  problemsSent: number;
  readinessScore: number;
  exercisesOrRoutes: ExerciseOrRouteItem[];
  coachComments: string;
  athleteFeedback: string;
  /** Planned session this log belongs to. Set on create only; frozen afterwards. */
  plannedSessionId?: string;
}

export type TrainingSessionWrite =
  | { mode: 'create'; id: string; payload: Record<string, unknown> }
  | { mode: 'update'; id: string; payload: Record<string, unknown> };

function clampString(val: string, maxLen: number): string {
  return (val ?? '').trim().slice(0, maxLen);
}

function clampNum(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

/**
 * Sanitized Firestore payload for saving a training session log. Pure (apart
 * from server timestamps and a new id), so the exact shape can be checked
 * against the security rules in tests.
 */
export function buildTrainingSessionWrite(params: SaveTrainingSessionParams): TrainingSessionWrite {
  const safeDuration = Math.round(
    clampNum(params.durationMinutes, SCHEMA_LIMITS.MIN_DURATION, SCHEMA_LIMITS.MAX_DURATION)
  );
  const safeRpe = Math.round(clampNum(params.rpe, SCHEMA_LIMITS.MIN_RPE, SCHEMA_LIMITS.MAX_RPE));
  const safeLoad = Math.round(clampNum(safeDuration * safeRpe, 1, 3600));
  const safeMaxGrade = Math.round(clampNum(params.maxGradeIndex, 0, 17));
  const safeAttempted = Math.round(clampNum(params.problemsAttempted, 0, 250));
  const safeSent = Math.round(clampNum(params.problemsSent, 0, 250));
  const safeReadiness = Math.round(clampNum(params.readinessScore, 1, 5));
  const safeExercises = params.exercisesOrRoutes.slice(0, SCHEMA_LIMITS.MAX_EXERCISES).map((item) => ({
    id: clampString(item.id, 64) || createId('ex'),
    name: clampString(item.name, 100) || 'Climb / Exercise',
    gradeIndex:
      item.gradeIndex === null || item.gradeIndex === undefined
        ? null
        : Math.round(clampNum(item.gradeIndex, 0, 17)),
    setsReps: clampString(item.setsReps || '', 40),
    attempts: Math.round(clampNum(item.attempts, 0, 50)),
    sent: Boolean(item.sent),
  }));
  const safeCoachComments = clampString(params.coachComments, SCHEMA_LIMITS.MAX_SESSION_COMMENT_LEN);
  const safeAthleteFeedback = clampString(params.athleteFeedback, SCHEMA_LIMITS.MAX_SESSION_COMMENT_LEN);
  const plannedSessionId = clampString(params.plannedSessionId ?? '', 128);

  if (params.existingSession) {
    const existing = params.existingSession;
    const isCoach = params.actorRole === 'coach';
    const isAuthor = existing.authorUid === params.authorUid;
    // plannedSessionId is frozen after create: resend only the stored value.
    const frozen = existing.plannedSessionId !== undefined ? { plannedSessionId: existing.plannedSessionId } : {};

    let payload: Record<string, unknown>;
    if (isCoach) {
      payload = {
        athleteUid: params.athleteUid,
        date: params.date,
        sessionType: params.sessionType,
        durationMinutes: safeDuration,
        rpe: safeRpe,
        load: safeLoad,
        maxGradeIndex: safeMaxGrade,
        problemsAttempted: safeAttempted,
        problemsSent: safeSent,
        readinessScore: safeReadiness,
        exercisesOrRoutes: safeExercises,
        coachComments: safeCoachComments,
        ...frozen,
        updatedAt: serverTimestamp(),
      };
    } else if (isAuthor) {
      payload = {
        date: params.date,
        sessionType: params.sessionType,
        durationMinutes: safeDuration,
        rpe: safeRpe,
        load: safeLoad,
        maxGradeIndex: safeMaxGrade,
        problemsAttempted: safeAttempted,
        problemsSent: safeSent,
        readinessScore: safeReadiness,
        exercisesOrRoutes: safeExercises,
        athleteFeedback: safeAthleteFeedback,
        ...frozen,
        updatedAt: serverTimestamp(),
      };
    } else {
      payload = {
        athleteFeedback: safeAthleteFeedback,
        updatedAt: serverTimestamp(),
      };
    }
    return { mode: 'update', id: existing.id, payload };
  }

  const sid = createId('ses');
  return {
    mode: 'create',
    id: sid,
    payload: {
      id: sid,
      teamId: params.teamId,
      coachId: params.coachId,
      athleteId: params.athleteId,
      athleteUid: params.athleteUid,
      authorUid: params.authorUid,
      date: params.date,
      sessionType: params.sessionType,
      durationMinutes: safeDuration,
      rpe: safeRpe,
      load: safeLoad,
      maxGradeIndex: safeMaxGrade,
      problemsAttempted: safeAttempted,
      problemsSent: safeSent,
      readinessScore: safeReadiness,
      exercisesOrRoutes: safeExercises,
      coachComments: params.actorRole === 'coach' ? safeCoachComments : '',
      athleteFeedback: safeAthleteFeedback,
      ...(plannedSessionId ? { plannedSessionId } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    },
  };
}
