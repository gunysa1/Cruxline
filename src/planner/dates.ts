import type { PlannerBlock } from './types';

function parse(date: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}

function fmt(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Sunday on or before `date`. */
export function weekStart(date: string): string {
  const d = parse(date);
  d.setDate(d.getDate() - d.getDay());
  return fmt(d);
}

export function addDays(date: string, n: number): string {
  const d = parse(date);
  d.setDate(d.getDate() + n);
  return fmt(d);
}

export function weekDates(sunday: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(sunday, i));
}

/** 0-based week index of `sunday` within the block, or null if outside it. */
export function blockWeekIndex(
  block: Pick<PlannerBlock, 'startDate' | 'weekCount'>,
  sunday: string,
): number | null {
  const diff = Math.round((parse(sunday).getTime() - parse(block.startDate).getTime()) / 86400000);
  if (diff < 0 || diff % 7 !== 0) return null;
  const idx = diff / 7;
  return idx < block.weekCount ? idx : null;
}

const HHMM = /^([01][0-9]|2[0-3]):([0-5][0-9])$/;

/** Minutes from `start` to `end` (HH:MM), or null if either is missing/invalid or end ≤ start. */
export function durationFromTimes(start: string, end: string): number | null {
  const a = HHMM.exec(start);
  const b = HHMM.exec(end);
  if (!a || !b) return null;
  const mins = Number(b[1]) * 60 + Number(b[2]) - (Number(a[1]) * 60 + Number(a[2]));
  return mins > 0 ? mins : null;
}
