import type { Timestamp } from 'firebase/firestore';
import type { SessionType } from '../types/climbing';

interface PlannerDoc {
  id: string;
  teamId: string;
  coachId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type SessionStatus = 'draft' | 'confirmed' | 'deleted'; // 'deleted' = tombstone awaiting event delete
export type SyncState = 'none' | 'pending' | 'synced' | 'error';

export interface BlockRow {
  id: string;
  category: string;
  exercise: string;
  group: string;
  sessionType: SessionType;
  targets: string[]; // length == weekCount
  timesPerWeek: number[]; // length == weekCount
}

export interface PlannerBlock extends PlannerDoc {
  athleteId: string;
  athleteUid: string;
  assignedUids: string[];
  title: string;
  startDate: string; // Sunday
  weekCount: number;
  weekLabels: string[];
  rows: BlockRow[];
}

export interface PlannedSession extends PlannerDoc {
  athleteId: string;
  athleteUid: string;
  date: string;
  startTime: string;
  endTime: string;
  place: string;
  title: string;
  sessionType: SessionType;
  rowIds: string[];
  prescription: string;
  gradeRange: string;
  status: SessionStatus;
  sync: { state: SyncState; eventId: string; error: string; syncedHash: string };
}

export type DayContextKind = 'school' | 'team' | 'competition' | 'travel' | 'busy' | 'other';

export interface DayContextItem {
  kind: DayContextKind;
  label: string;
  startTime: string;
  endTime: string;
}

export interface PlannerWeekDay {
  date: string;
  isRest: boolean;
  context: DayContextItem[];
}

export interface PlannerWeek extends PlannerDoc {
  athleteId: string;
  athleteUid: string;
  assignedUids: string[];
  startDate: string;
  days: PlannerWeekDay[]; // 7
  weeklyGoals: string;
  weeklyCoachNotes: string;
  weeklyStrengthSummary: string;
}

export interface AthleteDay extends PlannerDoc {
  athleteId: string;
  athleteUid: string;
  date: string;
  goal: string;
  summary: string;
  readiness: number | null;
  hasPainFlag: boolean;
  painNote: string;
}

export type RequestStatus = 'pending' | 'approved' | 'rejected' | 'withdrawn';

export interface ChangeRequest extends PlannerDoc {
  athleteId: string;
  athleteUid: string;
  sessionIds: string[];
  date: string;
  message: string;
  proposedDate: string;
  proposedStartTime: string;
  proposedEndTime: string;
  status: RequestStatus;
  coachReply: string;
}

export interface TrainingSlot {
  dayIndex: number; // 0=Sun
  startTime: string;
  endTime: string;
  place: string;
  label: string;
}

export type LoadRule =
  | { type: 'maxConsecutive'; days: number } // "3-1" -> days: 3
  | { type: 'notDayAfter'; group: string; afterGroup: string } // no campus after endurance
  | { type: 'beforeRest'; group: string } // intervals before rest (soft)
  | { type: 'taperBeforeCompetition'; days: number }; // no drafts N days before a competition day

export interface AthletePlanning extends PlannerDoc {
  athleteId: string;
  slots: TrainingSlot[];
  rules: LoadRule[];
  maxGroupsPerSession: number; // default 2
  googleCalendarId: string;
}

export interface DraftSession {
  date: string;
  startTime: string;
  endTime: string;
  place: string;
  title: string;
  sessionType: SessionType;
  rowIds: string[];
  prescription: string;
}

export interface CalendarOptIn extends PlannerDoc {
  athleteId: string;
  athleteUid: string;
  enabled: boolean;
  email: string;
  state: 'pending' | 'shared' | 'removed' | 'error';
  aclRuleId: string;
  /** Coach-owned: the email the ACL rule `aclRuleId` actually shares with ('' = none). */
  sharedEmail: string;
  error: string;
}
