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
  /** Set when the log answers "How did it go?" for a planned session; frozen after create. */
  plannedSessionId?: string;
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

export interface TrainingSheetRow {
  id: string;
  category: string;
  details: string;
  weekTargets: string[];
  weekFeedback?: string[];
  rowNote?: string;
  rowType?: 'exercise' | 'section';
  linkedSessionType: SessionType;
}

export interface TrainingSheet {
  id: string;
  teamId: string;
  coachId: string;
  title: string;
  startLabel: string;
  targetAthleteId: string; // 'all' or specific athleteId
  targetAthleteUid: string;
  assignedUids: string[];
  notes: string;
  hasFeedbackCols?: boolean;
  weekLabels: string[];
  rows: TrainingSheetRow[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

/** Athlete-written feedback for a training sheet; doc id == sheetId. */
export interface SheetFeedback {
  id: string;
  teamId: string;
  coachId: string;
  sheetId: string;
  assignedUids: string[];
  feedback: Record<string, string[]>; // rowId -> per-week feedback
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface WeeklyCalendarDay {
  dayIndex: number; // 0 = Sun .. 6 = Sat
  date: string; // YYYY-MM-DD
  blocks: string[]; // stacked daily training blocks
  amSession: string; // camp dual-session morning
  pmSession: string; // camp dual-session afternoon
  gradeRange: string; // optional grade bracket (e.g. 7b+ - 8a+)
  dailyGoal: string; // מטרות
  athleteSummary: string; // סיכום
  hasPainFlag: boolean;
  painNote: string;
}

export interface WeeklyCalendarBlock {
  id: string;
  teamId: string;
  coachId: string;
  title: string;
  startDate: string; // YYYY-MM-DD (Sunday)
  endDate: string; // YYYY-MM-DD (Saturday)
  targetAthleteId: string;
  targetAthleteUid: string;
  assignedUids: string[];
  isCampMode: boolean;
  weeklyGoals: string;
  weeklyCoachNotes: string;
  weeklyStrengthSummary: string;
  days: WeeklyCalendarDay[]; // always 7 days Sun-Sat
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AthleteDebriefEntry {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  conclusions: string;
}

export interface AthleteDossier {
  id: string; // matches athleteId
  teamId: string;
  coachId: string;
  athleteId: string;
  athleteUid: string;
  background: string;
  shortTermGoals: string;
  longTermGoals: string;
  injuryHistory: string;
  painManagementFocus: string;
  availability: string;
  debriefs: AthleteDebriefEntry[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type MobilityProtocolType = 'mobility' | 'split_template';

export interface MobilityProtocolItem {
  id: string;
  splitCode: string; // e.g., '', 'A', 'B', 'C', 'D'
  category: string; // Exercise name or workout type
  details: string; // Prescription / sets / reps / rest
}

export interface MobilityProtocol {
  id: string;
  teamId: string;
  coachId: string;
  title: string;
  protocolType: MobilityProtocolType;
  targetAthleteId: string;
  targetAthleteUid: string;
  assignedUids: string[];
  notes: string;
  items: MobilityProtocolItem[];
  weeklySplitMap: string[]; // 7 slots Sun..Sat
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type StaffRoleCategory = 'medical' | 'nutrition' | 'wada' | 'delegation' | 'coaching' | 'other';

export interface SupportStaffMember {
  id: string;
  teamId: string;
  coachId: string;
  assignedUids: string[];
  name: string;
  roleCategory: StaffRoleCategory;
  roleLabel: string;
  contactInfo: string;
  notes: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type SeasonPhaseTag =
  | 'competition'
  | 'base_strength'
  | 'max_strength'
  | 'power'
  | 'base_endurance'
  | 'route_endurance'
  | 'high_intensity_interval'
  | 'treatment'
  | 'deload';

export interface SeasonMilestone {
  id: string;
  teamId: string;
  coachId: string;
  assignedUids: string[];
  title: string;
  date: string; // YYYY-MM-DD
  phaseTag: SeasonPhaseTag;
  category: string;
  notes: string;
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
  MAX_SHEET_TITLE_LEN: 120,
  MAX_SHEET_START_LEN: 60,
  MAX_SHEET_NOTES_LEN: 1500,
  MAX_SHEET_WEEKS: 16,
  MAX_SHEET_ROWS: 50,
  MAX_CALENDAR_NOTES_LEN: 2000,
  MAX_DOSSIER_FIELD_LEN: 2500,
  MAX_DEBRIEFS: 25,
  MAX_PROTOCOL_ITEMS: 40,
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
