import type {
  AthleteProfile,
  BenchmarkTest,
  BenchmarkType,
  Discipline,
  GradeScale,
  MesocyclePhase,
  SessionType,
  TrainingSession,
  WeekDayPrescription,
} from '../types/climbing';

export interface GradeEntry {
  index: number;
  vScale: string;
  font: string;
}

export const BOULDER_GRADES: GradeEntry[] = [
  { index: 0, vScale: 'V0', font: '4' },
  { index: 1, vScale: 'V1', font: '5' },
  { index: 2, vScale: 'V2', font: '5+' },
  { index: 3, vScale: 'V3', font: '6A' },
  { index: 4, vScale: 'V4', font: '6B+' },
  { index: 5, vScale: 'V5', font: '6C+' },
  { index: 6, vScale: 'V6', font: '7A' },
  { index: 7, vScale: 'V7', font: '7A+' },
  { index: 8, vScale: 'V8', font: '7B+' },
  { index: 9, vScale: 'V9', font: '7C' },
  { index: 10, vScale: 'V10', font: '7C+' },
  { index: 11, vScale: 'V11', font: '8A' },
  { index: 12, vScale: 'V12', font: '8A+' },
  { index: 13, vScale: 'V13', font: '8B' },
  { index: 14, vScale: 'V14', font: '8B+' },
  { index: 15, vScale: 'V15', font: '8C' },
  { index: 16, vScale: 'V16', font: '8C+' },
  { index: 17, vScale: 'V17', font: '9A' },
];

export function formatGrade(index: number, scale: GradeScale, dual = false): string {
  const clamped = Math.max(0, Math.min(17, Math.round(index)));
  const entry = BOULDER_GRADES[clamped];
  if (!entry) return 'V0';
  if (dual) {
    return scale === 'v_scale' ? `${entry.vScale} (${entry.font})` : `${entry.font} (${entry.vScale})`;
  }
  return scale === 'v_scale' ? entry.vScale : entry.font;
}

export const DISCIPLINE_LABELS: Record<Discipline, string> = {
  bouldering: 'Bouldering',
  sport: 'Sport Climbing',
  trad: 'Trad Climbing',
  mixed: 'Lead / Mixed',
};

export const SESSION_TYPES: SessionType[] = [
  'Limit Bouldering',
  'Board Climbing',
  'Strength',
  'Endurance',
  'Technique',
  'Comp Simulation',
  'Recovery',
];

export const MESOCYCLE_PHASES: MesocyclePhase[] = [
  'Base',
  'Strength',
  'Power',
  'Comp Peak',
  'Deload',
];

export const BENCHMARK_PROTOCOLS: Record<
  BenchmarkType,
  { label: string; shortLabel: string; unit: 'kg' | 'seconds' | 'cm'; description: string; usesAddedWeight: boolean }
> = {
  max_hang_20mm: {
    label: '20mm Edge Max Hang (7s)',
    shortLabel: '20mm Max Hang',
    unit: 'kg',
    description: 'Half-crimp 7-second maximal hang on 20mm flat edge. Total load = Body Weight + Added kg.',
    usesAddedWeight: true,
  },
  repeaters_7_3: {
    label: '7:3 Repeaters (20mm Edge)',
    shortLabel: '7:3 Repeaters',
    unit: 'seconds',
    description: 'Total time under tension (7s on / 3s off) at target load on 20mm edge.',
    usesAddedWeight: true,
  },
  weighted_pullup: {
    label: 'Weighted Pull-Up (1–2RM)',
    shortLabel: 'Weighted Pull-Up',
    unit: 'kg',
    description: 'Maximal strict pronated pull-up. Total load = Body Weight + Added kg.',
    usesAddedWeight: true,
  },
  pinch_lift: {
    label: 'Pinch Block Lift (Single Hand)',
    shortLabel: 'Pinch Block',
    unit: 'kg',
    description: 'Maximal external weight lifted cleanly on wide pinch block.',
    usesAddedWeight: false,
  },
  power_jump: {
    label: 'Explosive Reach / Broad Jump',
    shortLabel: 'Power Reach',
    unit: 'cm',
    description: 'Two-hand slap reach or standing broad jump distance in centimeters.',
    usesAddedWeight: false,
  },
};

export const RPE_DESCRIPTORS: Record<number, string> = {
  1: 'Very Light · Mobility / Warm-up',
  2: 'Light · Easy recovery movement',
  3: 'Moderate · Sub-maximal drills',
  4: 'Somewhat Hard · Steady aerobic volume',
  5: 'Hard · Solid gym working sets',
  6: 'Hard+ · Challenging flash/project level',
  7: 'Very Hard · High intensity board / 4x4s',
  8: 'Very Hard+ · Near-limit bouldering',
  9: 'Near Max · Maximal recruitment & fingers',
  10: 'Maximal · Competition finals effort',
};

export function todayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function daysAgoIso(days: number, fromDateStr?: string): string {
  const base = fromDateStr ? new Date(`${fromDateStr}T12:00:00`) : new Date();
  base.setDate(base.getDate() - days);
  const y = base.getFullYear();
  const m = String(base.getMonth() + 1).padStart(2, '0');
  const d = String(base.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDisplayDate(iso: string): string {
  if (!iso || iso.length !== 10) return iso;
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatShortDate(iso: string): string {
  if (!iso || iso.length !== 10) return iso;
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function generateInviteCode(): string {
  // 32 symbols = 5 bits each; masking a random byte with 31 keeps the
  // distribution uniform. 10 symbols = 50 bits of entropy.
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  let code = 'CRX';
  for (const b of bytes) {
    code += chars[b & 31];
  }
  return code;
}

export function createId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export type ReadinessStatus = 'Nominal' | 'High Load' | 'Deload Due' | 'No Recent Log';

export interface AthleteComputedMetrics {
  acuteLoad7d: number;
  chronicWeeklyAvg28d: number;
  acwr: number | null;
  sessions7d: number;
  totalSessions: number;
  latestMaxGradeIndex: number | null;
  latestReadinessScore: number | null;
  latestMaxHangBwPercent: number | null;
  totalSentAllTime: number;
  readinessStatus: ReadinessStatus;
}

export function computeAthleteMetrics(
  athlete: AthleteProfile,
  sessions: TrainingSession[],
  benchmarks: BenchmarkTest[],
  refDate = todayIso()
): AthleteComputedMetrics {
  const athleteSessions = sessions
    .filter((s) => s.athleteId === athlete.id)
    .sort((a, b) => b.date.localeCompare(a.date));

  const cutoff7 = daysAgoIso(6, refDate);
  const cutoff28 = daysAgoIso(27, refDate);

  const last7 = athleteSessions.filter((s) => s.date >= cutoff7 && s.date <= refDate);
  const last28 = athleteSessions.filter((s) => s.date >= cutoff28 && s.date <= refDate);

  const acuteLoad7d = last7.reduce((sum, s) => sum + s.load, 0);
  const total28 = last28.reduce((sum, s) => sum + s.load, 0);
  const chronicWeeklyAvg28d = Math.round(total28 / 4);

  const acwr =
    chronicWeeklyAvg28d >= 150 ? Number((acuteLoad7d / chronicWeeklyAvg28d).toFixed(2)) : null;

  const latestSession = athleteSessions[0] ?? null;
  const latestMaxGradeIndex =
    athleteSessions.length > 0
      ? Math.max(...athleteSessions.slice(0, 8).map((s) => s.maxGradeIndex))
      : null;

  const hangTests = benchmarks
    .filter((b) => b.athleteId === athlete.id && b.testType === 'max_hang_20mm')
    .sort((a, b) => b.date.localeCompare(a.date));
  const latestMaxHangBwPercent = hangTests[0]?.bwPercent ?? null;

  let readinessStatus: ReadinessStatus = 'Nominal';
  if (last7.length === 0) {
    readinessStatus = 'No Recent Log';
  } else if (acwr !== null && acwr >= 1.45) {
    readinessStatus = 'Deload Due';
  } else if ((acwr !== null && acwr >= 1.25) || (latestSession && latestSession.readinessScore <= 2)) {
    readinessStatus = 'High Load';
  }

  return {
    acuteLoad7d,
    chronicWeeklyAvg28d,
    acwr,
    sessions7d: last7.length,
    totalSessions: athleteSessions.length,
    latestMaxGradeIndex,
    latestReadinessScore: latestSession?.readinessScore ?? null,
    latestMaxHangBwPercent,
    totalSentAllTime: athleteSessions.reduce((sum, s) => sum + s.problemsSent, 0),
    readinessStatus,
  };
}

export function createDefaultWeekDays(): WeekDayPrescription[] {
  const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  return days.map((dayName, dayIndex) => {
    if (dayIndex === 2 || dayIndex === 6) {
      return {
        dayIndex,
        dayName,
        isRestDay: true,
        focus: 'Rest',
        targetDurationMin: 0,
        targetRpeMin: 1,
        targetRpeMax: 2,
        drills: [],
        notes: 'Active recovery, shoulder mobility, and skin care.',
      };
    }
    if (dayIndex === 0) {
      return {
        dayIndex,
        dayName,
        isRestDay: false,
        focus: 'Strength',
        targetDurationMin: 90,
        targetRpeMin: 7,
        targetRpeMax: 8,
        drills: ['20mm Max Hang (5x7s)', 'Weighted Pull-Ups (4x4)', 'Core Tension'],
        notes: 'Full 3-min rest between maximal fingerboard sets.',
      };
    }
    if (dayIndex === 1) {
      return {
        dayIndex,
        dayName,
        isRestDay: false,
        focus: 'Limit Bouldering',
        targetDurationMin: 110,
        targetRpeMin: 8,
        targetRpeMax: 9,
        drills: ['Progressive Warm-Up Pyramid', '4-5 Limit Projects (3-4 min rest)'],
        notes: 'Focus on steep tension moves and first-try commit.',
      };
    }
    if (dayIndex === 3) {
      return {
        dayIndex,
        dayName,
        isRestDay: false,
        focus: 'Board Climbing',
        targetDurationMin: 95,
        targetRpeMin: 7,
        targetRpeMax: 8,
        drills: ['8-10 Board Benchmarks', 'Foot-Cut Recovery Drills'],
        notes: 'Keep hips square and drive through toes.',
      };
    }
    if (dayIndex === 4) {
      return {
        dayIndex,
        dayName,
        isRestDay: false,
        focus: 'Technique',
        targetDurationMin: 75,
        targetRpeMin: 5,
        targetRpeMax: 6,
        drills: ['Silent Feet', 'Hover Hands', 'Coordinated Dynamic Movement'],
        notes: 'Sub-maximal grades with strict movement precision.',
      };
    }
    return {
      dayIndex,
      dayName,
      isRestDay: false,
      focus: 'Endurance',
      targetDurationMin: 90,
      targetRpeMin: 7,
      targetRpeMax: 8,
      drills: ['4x4s (4 rounds)', 'Density Bouldering 20 min'],
      notes: 'Maintain movement flow under forearm pump.',
    };
  });
}
