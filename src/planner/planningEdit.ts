import type { AthletePlanning, LoadRule, TrainingSlot } from './types';

export const MAX_SLOTS = 30;
export const MAX_RULES = 20;
export const MAX_GROUP_LEN = 60;
export const MAX_TEXT_LEN = 120;

export type RuleType = LoadRule['type'];
export const RULE_TYPES: RuleType[] = ['maxConsecutive', 'notDayAfter', 'beforeRest', 'taperBeforeCompetition'];

/** Single source of truth for a new athlete's profile. */
export function defaultPlanning(athleteId: string): AthletePlanning {
  return {
    id: athleteId,
    teamId: '',
    coachId: '',
    athleteId,
    slots: [],
    rules: [{ type: 'maxConsecutive', days: 3 }],
    maxGroupsPerSession: 2,
    googleCalendarId: '',
  };
}

const TIME_RE = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

function int(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : fallback;
  return Math.max(min, Math.min(max, n));
}
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const time = (v: unknown) => (typeof v === 'string' && TIME_RE.test(v) ? v : '');

export function emptySlot(dayIndex = 0): TrainingSlot {
  return { dayIndex, startTime: '', endTime: '', place: '', label: '' };
}

export function newRule(type: RuleType, group = ''): LoadRule {
  switch (type) {
    case 'maxConsecutive':
      return { type, days: 3 };
    case 'notDayAfter':
      return { type, group, afterGroup: '' };
    case 'beforeRest':
      return { type, group };
    case 'taperBeforeCompetition':
      return { type, days: 2 };
  }
}

export function normalizeSlot(s: TrainingSlot): TrainingSlot {
  const startTime = time(s.startTime);
  let endTime = time(s.endTime);
  if (!startTime) endTime = ''; // an end without a start is meaningless
  if (startTime && endTime && endTime <= startTime) endTime = '';
  return { dayIndex: int(s.dayIndex, 0, 6, 0), startTime, endTime, place: str(s.place, MAX_TEXT_LEN), label: str(s.label, MAX_TEXT_LEN) };
}

/** Returns null for rules that are incomplete (empty group names). */
export function normalizeRule(r: LoadRule): LoadRule | null {
  switch (r.type) {
    case 'maxConsecutive':
      return { type: r.type, days: int(r.days, 1, 7, 3) };
    case 'taperBeforeCompetition':
      return { type: r.type, days: int(r.days, 1, 14, 2) };
    case 'beforeRest': {
      const group = str(r.group, MAX_GROUP_LEN);
      return group ? { type: r.type, group } : null;
    }
    case 'notDayAfter': {
      const group = str(r.group, MAX_GROUP_LEN);
      const afterGroup = str(r.afterGroup, MAX_GROUP_LEN);
      return group && afterGroup ? { type: r.type, group, afterGroup } : null;
    }
    default:
      return null;
  }
}

/**
 * Produce a payload that satisfies firestore.rules. Only one rule per type is kept for
 * maxConsecutive / taperBeforeCompetition (the draft engine reads the first). Preserves
 * googleCalendarId, which calendar sync owns.
 */
export function normalizePlanning(p: AthletePlanning): AthletePlanning {
  const seen = new Set<RuleType>();
  const rules: LoadRule[] = [];
  for (const r of p.rules ?? []) {
    const n = normalizeRule(r);
    if (!n) continue;
    if ((n.type === 'maxConsecutive' || n.type === 'taperBeforeCompetition') && seen.has(n.type)) continue;
    seen.add(n.type);
    rules.push(n);
  }
  return {
    ...p,
    slots: (p.slots ?? []).slice(0, MAX_SLOTS).map(normalizeSlot),
    rules: rules.slice(0, MAX_RULES),
    maxGroupsPerSession: int(p.maxGroupsPerSession, 1, 10, 2),
    googleCalendarId: str(p.googleCalendarId, 1024),
  };
}

export function addSlot(p: AthletePlanning, dayIndex = 0): AthletePlanning {
  return p.slots.length >= MAX_SLOTS ? p : { ...p, slots: [...p.slots, emptySlot(dayIndex)] };
}
export function updateSlot(p: AthletePlanning, i: number, patch: Partial<TrainingSlot>): AthletePlanning {
  return { ...p, slots: p.slots.map((s, j) => (j === i ? { ...s, ...patch } : s)) };
}
export function removeSlot(p: AthletePlanning, i: number): AthletePlanning {
  return { ...p, slots: p.slots.filter((_, j) => j !== i) };
}

export function hasRule(p: AthletePlanning, type: RuleType): boolean {
  return p.rules.some((r) => r.type === type);
}
/** Toggle a unique-per-type rule (maxConsecutive, taperBeforeCompetition). */
export function toggleRule(p: AthletePlanning, type: RuleType): AthletePlanning {
  return hasRule(p, type)
    ? { ...p, rules: p.rules.filter((r) => r.type !== type) }
    : { ...p, rules: [...p.rules, newRule(type)] };
}
export function addRule(p: AthletePlanning, type: RuleType, group = ''): AthletePlanning {
  return p.rules.length >= MAX_RULES ? p : { ...p, rules: [...p.rules, newRule(type, group)] };
}
export function updateRule(p: AthletePlanning, i: number, rule: LoadRule): AthletePlanning {
  return { ...p, rules: p.rules.map((r, j) => (j === i ? rule : r)) };
}
export function removeRule(p: AthletePlanning, i: number): AthletePlanning {
  return { ...p, rules: p.rules.filter((_, j) => j !== i) };
}

export type PlanningIssue = 'slotEndBeforeStart' | 'slotEndWithoutStart' | 'ruleIncomplete';

/** Issues the coach should fix before saving (normalization would otherwise silently drop data). */
export function planningIssues(p: AthletePlanning): PlanningIssue[] {
  const out = new Set<PlanningIssue>();
  for (const s of p.slots) {
    if (s.endTime && !s.startTime) out.add('slotEndWithoutStart');
    else if (s.startTime && s.endTime && s.endTime <= s.startTime) out.add('slotEndBeforeStart');
  }
  for (const r of p.rules) if (!normalizeRule(r)) out.add('ruleIncomplete');
  return [...out];
}
