import type { WeeklyCalendarBlock, WeeklyCalendarDay } from '../types/climbing';
import type { AthleteDay } from './types';

/**
 * Overlays one athlete's athleteDays docs on legacy weekly-calendar days.
 * Days without an athleteDays doc keep their legacy values. An empty
 * athleteDays.goal keeps the coach-written dailyGoal.
 */
export function mergeAthleteDays(
  days: WeeklyCalendarDay[],
  ownerDays: AthleteDay[]
): WeeklyCalendarDay[] {
  return days.map((d) => {
    const ad = ownerDays.find((a) => a.date === d.date);
    return ad
      ? {
          ...d,
          dailyGoal: ad.goal || d.dailyGoal,
          athleteSummary: ad.summary,
          hasPainFlag: ad.hasPainFlag,
          painNote: ad.painNote,
        }
      : d;
  });
}

export interface PainDay {
  date: string;
  calendarTitle: string;
  painNote: string;
  summary: string;
}

/**
 * Pain-flagged dates for an athlete, newest first, one entry per date.
 * athleteDays docs win over legacy calendar days for the same date.
 * Legacy flags come from calendars targeted at the athlete (and squad
 * calendars when includeSquad is true).
 */
export function athletePainDays(
  athleteId: string,
  calendars: WeeklyCalendarBlock[],
  athleteDays: AthleteDay[],
  includeSquad: boolean
): PainDay[] {
  const own = new Map(athleteDays.filter((a) => a.athleteId === athleteId).map((a) => [a.date, a]));
  const relevant = calendars.filter(
    (c) => c.targetAthleteId === athleteId || (includeSquad && c.targetAthleteId === 'all')
  );
  const byDate = new Map<string, PainDay>();

  for (const cal of relevant) {
    for (const day of cal.days) {
      if (own.has(day.date) || !day.hasPainFlag || byDate.has(day.date)) continue;
      byDate.set(day.date, {
        date: day.date,
        calendarTitle: cal.title,
        painNote: day.painNote,
        summary: day.athleteSummary,
      });
    }
  }

  for (const ad of own.values()) {
    if (!ad.hasPainFlag) continue;
    const cal = calendars.find(
      (c) =>
        (c.targetAthleteId === athleteId || c.targetAthleteId === 'all') &&
        c.days.some((d) => d.date === ad.date)
    );
    byDate.set(ad.date, {
      date: ad.date,
      calendarTitle: cal?.title || '',
      painNote: ad.painNote,
      summary: ad.summary,
    });
  }

  return [...byDate.values()].sort((a, b) => b.date.localeCompare(a.date));
}

/**
 * Payload for a coach inline save of a weekly calendar's legacy `days`.
 * Starts from the stored legacy days and patches in only the inline fields
 * (summary / pain) the coach edited, and only on dates with no athlete
 * overlay. Athlete-owned athleteDays values are never written into the
 * calendar (they would leak to every squad member).
 */
export function buildCoachInlineDays(
  legacyDays: WeeklyCalendarDay[],
  draftDays: WeeklyCalendarDay[],
  overlay: AthleteDay[]
): WeeklyCalendarDay[] {
  const overlaid = new Set(overlay.map((a) => a.date));
  return legacyDays.map((d) => {
    if (overlaid.has(d.date)) return d;
    const draft = draftDays.find((x) => x.date === d.date);
    if (!draft) return d;
    return {
      ...d,
      athleteSummary: draft.athleteSummary,
      hasPainFlag: draft.hasPainFlag,
      painNote: draft.painNote,
    };
  });
}
