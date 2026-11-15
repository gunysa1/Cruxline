import type { AthleteProfile, SessionType } from '../types/climbing';
import { createId } from '../utils/climbing';
import { blockWeekIndex, weekStart } from './dates';
import type { BlockRow, PlannerBlock } from './types';

export const MAX_BLOCK_WEEKS = 8;

export type BlockDraft = Omit<PlannerBlock, 'id' | 'teamId' | 'coachId' | 'createdAt' | 'updatedAt'> & { id?: string };

const defaultLabel = (i: number) => `W${i + 1}`;

export function newRow(weekCount: number, sessionType: SessionType): BlockRow {
  return {
    id: createId('row'),
    category: '',
    exercise: '',
    group: '',
    sessionType,
    targets: Array(weekCount).fill(''),
    timesPerWeek: Array(weekCount).fill(0),
  };
}

/**
 * Who may read an athlete's planner docs, from the athlete's *current* link. Every save
 * re-derives it so an unlinked or re-linked account loses access.
 */
export function athleteIdentity(athlete: Pick<AthleteProfile, 'id' | 'linkedUid'>): {
  athleteId: string;
  athleteUid: string;
  assignedUids: string[];
} {
  const uid = athlete.linkedUid || '';
  return { athleteId: athlete.id, athleteUid: uid, assignedUids: uid ? [uid] : [] };
}

/** The block with its reader identity refreshed from the current athlete profile. */
export function blockForSave<T extends BlockDraft>(block: T, athlete: Pick<AthleteProfile, 'id' | 'linkedUid'>): T {
  const { athleteUid, assignedUids } = athleteIdentity(athlete);
  return { ...block, athleteUid, assignedUids };
}

export function newEmptyBlock(athlete: Pick<AthleteProfile, 'id' | 'linkedUid'>, startDate: string, weekCount = 4): BlockDraft {
  return {
    ...athleteIdentity(athlete),
    title: '',
    startDate: weekStart(startDate),
    weekCount,
    weekLabels: Array.from({ length: weekCount }, (_, i) => defaultLabel(i)),
    rows: [],
  };
}

/** Resize to `count` weeks (clamped 1..MAX), keeping labels and every row's arrays aligned. */
export function resizeBlockWeeks<T extends Pick<PlannerBlock, 'weekCount' | 'weekLabels' | 'rows'>>(block: T, count: number): T {
  const n = Math.max(1, Math.min(MAX_BLOCK_WEEKS, Math.round(count)));
  const fit = <V,>(arr: V[], fill: (i: number) => V) => Array.from({ length: n }, (_, i) => (i < arr.length ? arr[i] : fill(i)));
  return {
    ...block,
    weekCount: n,
    weekLabels: fit(block.weekLabels, defaultLabel),
    rows: block.rows.map((r) => ({
      ...r,
      targets: fit(r.targets, () => ''),
      timesPerWeek: fit(r.timesPerWeek, () => 0),
    })),
  };
}

export function groupRowsByCategory(rows: BlockRow[]): Array<{ category: string; rows: BlockRow[] }> {
  const out: Array<{ category: string; rows: BlockRow[] }> = [];
  for (const r of rows) {
    const g = out.find((x) => x.category === r.category);
    if (g) g.rows.push(r);
    else out.push({ category: r.category, rows: [r] });
  }
  return out;
}

/** Index of the column to highlight for the viewed week, or null if outside the block. */
export function currentWeekIndex(block: Pick<PlannerBlock, 'startDate' | 'weekCount'>, sunday: string): number | null {
  return blockWeekIndex(block, sunday);
}

/** Saved block id behind a draft key (`${athleteId}|${blockId|'new'}`), or null for an unsaved new block. */
export function savedBlockIdFromKey(key: string): string | null {
  const id = key.slice(key.indexOf('|') + 1);
  return !id || id === 'new' ? null : id;
}
