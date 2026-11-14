import type { Timestamp } from 'firebase/firestore';

export type UserRole = 'coach' | 'athlete';
export type GradeScale = 'v_scale' | 'font';
export type Discipline = 'bouldering' | 'sport' | 'trad' | 'mixed';

export type SessionType =
  | 'Limit Bouldering'
  | 'Strength'
  | 'Endurance'
  | 'Technique'
  | 'Board Climbing'
  | 'Comp Simulation'
  | 'Recovery';

export type BenchmarkType =
  | 'max_hang_20mm'
  | 'repeaters_7_3'
  | 'weighted_pullup'
  | 'pinch_lift'
  | 'power_jump';

export type MesocyclePhase = 'Base' | 'Strength' | 'Power' | 'Comp Peak' | 'Deload';

export interface ExerciseOrRouteItem {
  id: string;
  name: string;
  gradeIndex: number | null;
  setsReps: string;
  attempts: number;
  sent: boolean;
}

export interface WeekDayPrescription {
  dayIndex: number; // 0 = Mon .. 6 = Sun
  dayName: string;
  isRestDay: boolean;
  focus: SessionType | 'Rest';
  targetDurationMin: number;
  targetRpeMin: number;
  targetRpeMax: number;
  drills: string[];
  notes: string;
}

export interface UserAccount {
  uid: string;
  displayName: string;
  role: UserRole;
  teamId: string;
  athleteId: string;
  inviteCode: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Team {
  id: string;
  name: string;
  coachId: string;
  coachName: string;
  defaultGradeScale: GradeScale;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Invite {
  inviteCode: string;
  teamId: string;
  teamName: string;
  coachId: string;
  athleteId: string;
  athleteName: string;
  claimedByUid: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AthleteProfile {
  id: string;
  teamId: string;
  coachId: string;
  name: string;
  age: number;
  primaryDiscipline: Discipline;
  category: string;
  bodyWeightKg: number;
  preferredGradeScale: GradeScale;
  notes: string;
  inviteCode: string;
  linkedUid: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface TrainingSession {
  id: string;
  teamId: string;
  coachId: string;
  athleteId: string;
  athleteUid: string;
  authorUid: string;
  date: string; // YYYY-MM-DD
  sessionType: SessionType;
  durationMinutes: number;
  rpe: number;
  load: number;
  maxGradeIndex: number;
  problemsAttempted: number;
  problemsSent: number;
  readinessScore: number;
  exercisesOrRoutes: ExerciseOrRouteItem[];
  coachComments: string;
  athleteFeedback: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface BenchmarkTest {
  id: string;
  teamId: string;
  coachId: string;
  athleteId: string;
  athleteUid: string;
  authorUid: string;
  date: string; // YYYY-MM-DD
  testType: BenchmarkType;
  rawValue: number;
  addedWeightKg: number;
  bodyWeightKg: number;
  bwPercent: number;
  unit: 'kg' | 'seconds' | 'cm';
  notes: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Mesocycle {
  id: string;
  teamId: string;
  coachId: string;
  title: string;
  phase: MesocyclePhase;
  startDate: string;
  endDate: string;
  targetAthleteId: string; // 'all' or specific athleteId
  targetAthleteUid: string;
  assignedUids: string[];
  notes: string;
  weekDays: WeekDayPrescription[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export const SCHEMA_LIMITS = {
  ID_REGEX: /^[a-zA-Z0-9_-]+$/,
  DATE_REGEX: /^\d{4}-\d{2}-\d{2}$/,
  MAX_NAME_LEN: 80,
  MAX_TEAM_NAME_LEN: 80,
  MAX_CATEGORY_LEN: 40,
  MAX_ATHLETE_NOTES_LEN: 2000,
  MAX_SESSION_COMMENT_LEN: 1500,
  MAX_BENCHMARK_NOTES_LEN: 600,
  MAX_MESOCYCLE_TITLE_LEN: 100,
  MAX_MESOCYCLE_NOTES_LEN: 1200,
  MAX_EXERCISES: 40,
  MAX_ASSIGNED_UIDS: 25,
  MIN_DURATION: 1,
  MAX_DURATION: 360,
  MIN_RPE: 1,
  MAX_RPE: 10,
  MIN_AGE: 6,
  MAX_AGE: 99,
  MIN_WEIGHT_KG: 20,
  MAX_WEIGHT_KG: 200,
} as const;
