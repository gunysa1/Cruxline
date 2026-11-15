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
