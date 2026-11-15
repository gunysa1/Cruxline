import type { AthleteProfile, SessionType } from '../types/climbing';
import type { UiKey } from '../i18n/translations';
import { athleteIdentity } from './blockEdit';
import { weekDates } from './dates';
import type { DraftWarning } from './draftWeek';
import type { AthletePlanning, DayContextItem, PlannedSession, PlannerWeek } from './types';

// ---------------------------------------------------------------------------
// Grid layout
// ---------------------------------------------------------------------------
export interface GridDay {
  date: string;
  sessions: PlannedSession[];
}

/** Timed sessions first (by start), then untimed; ties by title, then id. */
function compareSessions(a: PlannedSession, b: PlannedSession): number {
  if (a.startTime !== b.startTime) {
    if (!a.startTime) return 1;
    if (!b.startTime) return -1;
    return a.startTime < b.startTime ? -1 : 1;
  }
  return a.title.localeCompare(b.title) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/** The 7 days of the week (Sun..Sat) with their sessions, tombstones excluded. */
export function sessionsByDate(sessions: PlannedSession[], sunday: string): GridDay[] {
  return weekDates(sunday).map((date) => ({
    date,
    sessions: sessions.filter((s) => s.date === date && s.status !== 'deleted').sort(compareSessions),
  }));
}

/** Ids of the drafts that fall inside the week. */
export function draftIdsInWeek(sessions: PlannedSession[], sunday: string): string[] {
  const dates = new Set(weekDates(sunday));
  return sessions.filter((s) => s.status === 'draft' && dates.has(s.date)).map((s) => s.id);
}

// ---------------------------------------------------------------------------
// Week doc
// ---------------------------------------------------------------------------
/**
 * The week doc, or an empty one for this athlete, with days aligned to the 7 dates.
 * Reader identity always comes from the athlete's current link, never the stored doc.
 */
export function weekOrEmpty(
  week: PlannerWeek | null,
  sunday: string,
  athlete: Pick<AthleteProfile, 'id' | 'linkedUid'>,
): PlannerWeek {
  const base: PlannerWeek = week ?? {
    id: `${athlete.id}_${sunday}`,
    teamId: '',
    coachId: '',
    ...athleteIdentity(athlete),
    startDate: sunday,
    days: [],
    weeklyGoals: '',
    weeklyCoachNotes: '',
    weeklyStrengthSummary: '',
  };
  return {
    ...base,
    ...athleteIdentity(athlete),
    days: weekDates(sunday).map((date) => {
      const d = base.days.find((x) => x.date === date);
      return { date, isRest: !!d?.isRest, context: d?.context ?? [] };
    }),
  };
}

export function toggleRest(week: PlannerWeek, dayIndex: number): PlannerWeek {
  return { ...week, days: week.days.map((d, i) => (i === dayIndex ? { ...d, isRest: !d.isRest } : d)) };
}

export function setDayContext(week: PlannerWeek, dayIndex: number, context: DayContextItem[]): PlannerWeek {
  return { ...week, days: week.days.map((d, i) => (i === dayIndex ? { ...d, context } : d)) };
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------
const TIME_RE = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const DATE_RE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

export function isValidTime(t: string): boolean {
  return TIME_RE.test(t);
}

export type TimeError = 'startTime' | 'endTime' | 'endBeforeStart' | 'endWithoutStart';

/** Both times optional; when present they must be HH:MM and end > start. */
function validateTimes(startTime: string, endTime: string): TimeError[] {
  const errors: TimeError[] = [];
  if (startTime && !isValidTime(startTime)) errors.push('startTime');
  if (endTime && !isValidTime(endTime)) errors.push('endTime');
  if (errors.length) return errors;
  if (endTime && !startTime) errors.push('endWithoutStart');
  else if (startTime && endTime && endTime <= startTime) errors.push('endBeforeStart');
  return errors;
}

export function validateContextItem(item: DayContextItem): TimeError[] {
  return validateTimes(item.startTime.trim(), item.endTime.trim());
}

// ---------------------------------------------------------------------------
// Session editor form
// ---------------------------------------------------------------------------
export interface SessionForm {
  date: string;
  startTime: string;
  endTime: string;
  place: string;
  title: string;
  sessionType: SessionType;
  rowIds: string[];
  prescription: string;
  gradeRange: string;
}

export type SessionPatch = SessionForm;
export type SessionFormError = TimeError | 'date';

export function newSessionForm(date: string): SessionForm {
  return {
    date,
    startTime: '',
    endTime: '',
    place: '',
    title: '',
    sessionType: 'Strength',
    rowIds: [],
    prescription: '',
    gradeRange: '',
  };
}

export function formFromSession(s: PlannedSession): SessionForm {
  return {
    date: s.date,
    startTime: s.startTime,
    endTime: s.endTime,
    place: s.place,
    title: s.title,
    sessionType: s.sessionType,
    rowIds: [...s.rowIds],
    prescription: s.prescription,
    gradeRange: s.gradeRange,
  };
}

export function formToPatch(
  f: SessionForm,
): { ok: true; patch: SessionPatch } | { ok: false; errors: SessionFormError[] } {
  const startTime = f.startTime.trim();
  const endTime = f.endTime.trim();
  const errors: SessionFormError[] = [];
  if (!DATE_RE.test(f.date)) errors.push('date');
  errors.push(...validateTimes(startTime, endTime));
  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    patch: {
      date: f.date,
      startTime,
      endTime,
      place: f.place.trim(),
      title: f.title.trim(),
      sessionType: f.sessionType,
      rowIds: [...f.rowIds],
      prescription: f.prescription.trim(),
      gradeRange: f.gradeRange.trim(),
    },
  };
}

/**
 * The savePlannedSession input for an editor save. The uid comes only from the athlete's
 * current link (never the session's stored uid). `confirm` promotes; otherwise a new
 * session is a draft and an existing one keeps its status (a confirmed one is never demoted).
 */
export function sessionForSave(
  patch: SessionPatch,
  athlete: Pick<AthleteProfile, 'id' | 'linkedUid'>,
  session: Pick<PlannedSession, 'id'> | null,
  confirm: boolean,
): SessionPatch & { id?: string; athleteId: string; athleteUid: string; status?: 'draft' | 'confirmed' } {
  const { athleteId, athleteUid } = athleteIdentity(athlete);
  return {
    ...patch,
    ...(session ? { id: session.id } : {}),
    athleteId,
    athleteUid,
    ...(confirm ? { status: 'confirmed' as const } : session ? {} : { status: 'draft' as const }),
  };
}

// ---------------------------------------------------------------------------
// Draft warnings
// ---------------------------------------------------------------------------
/** Replaces `{name}` with params[name]; unknown placeholders are left as-is. */
export function fillTemplate(template: string, params: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m));
}

/** Localized text for a draft warning; falls back to its English `message`. */
export function formatDraftWarning(
  w: DraftWarning,
  t: (key: UiKey) => string,
  formatDate: (iso: string) => string,
): string {
  switch (w.kind) {
    case 'outsideBlock':
      return fillTemplate(t('plannerWarnOutsideBlockMsg'), { date: formatDate(w.sunday) });
    case 'unmetTarget':
      return fillTemplate(t('plannerWarnUnmetTargetMsg'), { exercise: w.exercise, placed: w.placed, needed: w.needed });
    case 'ruleViolation':
      if (w.rule === 'maxConsecutive') {
        return fillTemplate(t('plannerWarnMaxConsecutiveMsg'), { days: w.days, date: formatDate(w.date) });
      }
      if (w.rule === 'notDayAfter') {
        return fillTemplate(t('plannerWarnNotDayAfterMsg'), { group: w.group, afterGroup: w.afterGroup, date: formatDate(w.date) });
      }
      return (w as { message: string }).message;
    default:
      return (w as { message: string }).message;
  }
}

// ---------------------------------------------------------------------------
// Planning profile fallback
// ---------------------------------------------------------------------------
export const DEFAULT_PLANNING: Pick<AthletePlanning, 'slots' | 'rules' | 'maxGroupsPerSession' | 'googleCalendarId'> = {
  slots: [],
  rules: [{ type: 'maxConsecutive', days: 3 }],
  maxGroupsPerSession: 2,
  googleCalendarId: '',
};

export function planningOrDefault(planning: AthletePlanning | null, athleteId: string): AthletePlanning {
  if (planning) return planning;
  return {
    id: athleteId,
    teamId: '',
    coachId: '',
    athleteId,
    ...DEFAULT_PLANNING,
    slots: [],
    rules: DEFAULT_PLANNING.rules.map((r) => ({ ...r })),
  };
}
