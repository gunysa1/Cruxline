import { addDays, blockWeekIndex, weekDates } from './dates';
import type {
  AthletePlanning, BlockRow, DraftSession, LoadRule, PlannedSession, PlannerBlock, PlannerWeek, TrainingSlot,
} from './types';

/**
 * Structured so the UI can render it in any language; `message` is an English fallback.
 */
export type DraftWarning =
  | { kind: 'outsideBlock'; message: string; sunday: string }
  | { kind: 'unmetTarget'; message: string; rowId: string; exercise: string; placed: number; needed: number }
  | { kind: 'ruleViolation'; message: string; rule: 'maxConsecutive'; days: number; date: string }
  | { kind: 'ruleViolation'; message: string; rule: 'notDayAfter'; group: string; afterGroup: string; date: string };

type RuleViolation = Extract<DraftWarning, { kind: 'ruleViolation' }>;
type RuleViolationInput = RuleViolation extends infer R ? (R extends RuleViolation ? Omit<R, 'kind' | 'message'> : never) : never;

interface Slot extends TrainingSlot {
  date: string;
  groups: Set<string>;
  rows: BlockRow[];
}

const BLOCKING_CONTEXT = new Set(['busy', 'travel', 'competition']);

/**
 * Does a confirmed session take this slot (same date assumed)? Overlapping times; if either side
 * has no times (all-day session or untimed slot), the same place.
 */
export function slotOverlaps(
  slot: Pick<TrainingSlot, 'startTime' | 'endTime' | 'place'>,
  session: Pick<PlannedSession, 'startTime' | 'endTime' | 'place'>,
): boolean {
  const timed = (x: { startTime: string; endTime: string }) => !!x.startTime && !!x.endTime;
  if (timed(slot) && timed(session)) return session.startTime < slot.endTime && slot.startTime < session.endTime;
  return (slot.place ?? '').trim().toLowerCase() === (session.place ?? '').trim().toLowerCase();
}

/** Longest run of consecutive days in `days` that contains `date`. */
function runThrough(days: Set<string>, date: string): number {
  let n = 1;
  for (let d = addDays(date, -1); days.has(d); d = addDays(d, -1)) n++;
  for (let d = addDays(date, 1); days.has(d); d = addDays(d, 1)) n++;
  return n;
}

/**
 * Proposes a week of sessions for one athlete. Pure and deterministic.
 *
 * Notes on interpretation:
 * - The day before `sunday` is also considered for maxConsecutive / notDayAfter, but only via
 *   confirmed sessions (nothing is ever drafted outside the week).
 * - A confirmed session's groups are resolved via rowIds -> block row group; if none of its rowIds
 *   resolve, its sessionType string is used as its group. Confirmed sessions with status 'deleted' are ignored.
 * - Confirmed sessions make their day a training day.
 * - Re-drafting after a partial confirm: each in-week confirmed (non-deleted) session counts once
 *   toward every row in its rowIds (so only the remainder of timesPerWeek is drafted, and never a
 *   second time on that date), and it occupies a slot on its date when their times overlap — or,
 *   when either side has no times (all-day), when they share the place. Occupied slots are not reused.
 *   unmetTarget's placed/needed include confirmed placements.
 */
export function draftWeek(input: {
  block: PlannerBlock | null;
  week: PlannerWeek | null;
  sunday: string;
  planning: AthletePlanning;
  confirmed: PlannedSession[];
}): { sessions: DraftSession[]; warnings: DraftWarning[] } {
  const { block, week, sunday, planning, confirmed } = input;
  const w = block ? blockWeekIndex(block, sunday) : null;
  if (!block || w === null) {
    return {
      sessions: [],
      warnings: [{ kind: 'outsideBlock', sunday, message: `Week of ${sunday} is outside the training block.` }],
    };
  }

  const warnings: DraftWarning[] = [];
  const dates = weekDates(sunday);
  const dayBefore = addDays(sunday, -1);
  const rules: LoadRule[] = planning.rules ?? [];
  const maxGroups = Math.max(1, planning.maxGroupsPerSession || 2);
  const rowById = new Map(block.rows.map((r) => [r.id, r]));

  // Day-level state: which groups train on each day (draft + confirmed).
  const dayGroups = new Map<string, Set<string>>();
  const addGroup = (date: string, group: string | null) => {
    let s = dayGroups.get(date);
    if (!s) dayGroups.set(date, (s = new Set()));
    if (group !== null) s.add(group);
  };
  for (const c of confirmed) {
    if (c.status === 'deleted') continue;
    if (c.date !== dayBefore && !dates.includes(c.date)) continue;
    addGroup(c.date, null);
    const resolved = (c.rowIds ?? []).map((id) => rowById.get(id)?.group).filter((g): g is string => !!g);
    for (const g of resolved.length ? resolved : [String(c.sessionType)]) addGroup(c.date, g);
  }

  // Blocked days.
  const blocked = new Set<string>();
  const competitionDates: string[] = [];
  (week?.days ?? []).forEach((d) => {
    if (d.isRest || (d.context ?? []).some((c) => BLOCKING_CONTEXT.has(c.kind))) blocked.add(d.date);
    if ((d.context ?? []).some((c) => c.kind === 'competition')) competitionDates.push(d.date);
  });
  const taper = rules.find((r) => r.type === 'taperBeforeCompetition');
  if (taper && taper.type === 'taperBeforeCompetition') {
    for (const c of competitionDates) for (let i = 1; i <= taper.days; i++) blocked.add(addDays(c, -i));
  }

  // In-week confirmed sessions: per-row placements already made, and the slots they occupy.
  const inWeek = confirmed.filter((c) => c.status !== 'deleted' && dates.includes(c.date));
  const confirmedRowDates = new Map<string, Set<string>>();
  for (const c of inWeek) {
    for (const id of new Set(c.rowIds ?? [])) {
      let ds = confirmedRowDates.get(id);
      if (!ds) confirmedRowDates.set(id, (ds = new Set()));
      ds.add(c.date);
    }
  }
  const confirmedCount = (rowId: string) =>
    inWeek.filter((c) => (c.rowIds ?? []).includes(rowId)).length;
  const occupied = (date: string, slot: TrainingSlot) =>
    inWeek.some((c) => c.date === date && slotOverlaps(slot, c));

  const slots: Slot[] = (planning.slots ?? [])
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => s.dayIndex >= 0 && s.dayIndex <= 6 && !blocked.has(dates[s.dayIndex]))
    .filter(({ s }) => !occupied(dates[s.dayIndex], s))
    .map(({ s, i }) => ({ s, i, date: dates[s.dayIndex] }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.s.startTime.localeCompare(b.s.startTime) || a.i - b.i)
    .map(({ s, date }) => ({ ...s, date, groups: new Set<string>(), rows: [] }));
  const slotDays = new Set(slots.map((s) => s.date));

  const trainingDays = () => new Set(dayGroups.keys());
  const notDayAfter = rules.filter((r): r is Extract<LoadRule, { type: 'notDayAfter' }> => r.type === 'notDayAfter');
  const maxConsec = rules.find((r): r is Extract<LoadRule, { type: 'maxConsecutive' }> => r.type === 'maxConsecutive');
  const beforeRest = new Set(
    rules.filter((r): r is Extract<LoadRule, { type: 'beforeRest' }> => r.type === 'beforeRest').map((r) => r.group),
  );

  const violatesHard = (date: string, group: string): boolean => {
    if (maxConsec) {
      const days = trainingDays();
      days.add(date);
      if (runThrough(days, date) > maxConsec.days) return true;
    }
    const prev = dayGroups.get(addDays(date, -1));
    const next = dayGroups.get(addDays(date, 1));
    for (const r of notDayAfter) {
      if (group === r.group && prev?.has(r.afterGroup)) return true;
      if (group === r.afterGroup && next?.has(r.group)) return true;
    }
    return false;
  };

  const needs = block.rows
    .map((row, order) => {
      const total = row.timesPerWeek?.[w] ?? 0;
      const done = Math.min(total, confirmedCount(row.id));
      return { row, order, total, done, n: total - done };
    })
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n || a.order - b.order);

  for (const { row, n, total, done } of needs) {
    const usedDates = new Set<string>(confirmedRowDates.get(row.id) ?? []);
    let placed = 0;
    for (let k = 0; k < n; k++) {
      const candidates = slots.filter(
        (s) =>
          !usedDates.has(s.date) &&
          (s.groups.has(row.group) || s.groups.size < maxGroups) &&
          !violatesHard(s.date, row.group),
      );
      if (!candidates.length) break;
      const score = (s: Slot) =>
        (s.groups.has(row.group) ? 0 : 2) + (beforeRest.has(row.group) && slotDays.has(addDays(s.date, 1)) ? 1 : 0);
      // Stable sort keeps date order among equal scores.
      const best = candidates.map((s, i) => ({ s, i })).sort((a, b) => score(a.s) - score(b.s) || a.i - b.i)[0].s;
      best.groups.add(row.group);
      best.rows.push(row);
      usedDates.add(best.date);
      addGroup(best.date, row.group);
      placed++;
    }
    if (placed < n) {
      warnings.push({
        kind: 'unmetTarget',
        rowId: row.id,
        exercise: row.exercise,
        placed: done + placed,
        needed: total,
        message: `${row.exercise}: placed ${done + placed} of ${total} sessions (no suitable slot).`,
      });
    }
  }

  // Final hard-rule check over the whole picture (including confirmed sessions).
  const all = trainingDays();
  const flagged = new Set<string>();
  const flag = (key: string, v: RuleViolationInput, message: string) => {
    if (flagged.has(key)) return;
    flagged.add(key);
    warnings.push({ kind: 'ruleViolation', ...v, message } as RuleViolation);
  };
  const ordered = [...all].sort();
  for (const d of ordered) {
    if (maxConsec && !all.has(addDays(d, -1)) && runThrough(all, d) > maxConsec.days) {
      flag(`mc${d}`, { rule: 'maxConsecutive', days: maxConsec.days, date: d }, `More than ${maxConsec.days} consecutive training days starting ${d}.`);
    }
    for (const r of notDayAfter) {
      if (dayGroups.get(d)?.has(r.group) && dayGroups.get(addDays(d, -1))?.has(r.afterGroup)) {
        flag(`nda${d}${r.group}`, { rule: 'notDayAfter', group: r.group, afterGroup: r.afterGroup, date: d }, `${r.group} on ${d} follows ${r.afterGroup}.`);
      }
    }
  }

  const sessions: DraftSession[] = slots
    .filter((s) => s.rows.length > 0)
    .map((s) => ({
      date: s.date,
      startTime: s.startTime,
      endTime: s.endTime,
      place: s.place,
      title: s.place || s.label,
      sessionType: s.rows[0].sessionType,
      rowIds: s.rows.map((r) => r.id),
      prescription: s.rows
        .map((r) => (r.targets?.[w] ? `${r.exercise} — ${r.targets[w]}` : r.exercise))
        .join('\n'),
    }));

  return { sessions, warnings };
}
