import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  SCHEMA_LIMITS,
  type AthleteDebriefEntry,
  type AthleteDossier,
  type AthleteProfile,
  type BenchmarkTest,
  type BenchmarkType,
  type Discipline,
  type ExerciseOrRouteItem,
  type GradeScale,
  type Invite,
  type Mesocycle,
  type MesocyclePhase,
  type MobilityProtocol,
  type MobilityProtocolItem,
  type MobilityProtocolType,
  type SeasonMilestone,
  type SeasonPhaseTag,
  type SessionType,
  type StaffRoleCategory,
  type SupportStaffMember,
  type TrainingSession,
  type TrainingSheet,
  type TrainingSheetRow,
  type WeekDayPrescription,
  type WeeklyCalendarBlock,
  type WeeklyCalendarDay,
} from '../types/climbing';
import { createId, daysAgoIso, generateInviteCode, todayIso } from '../utils/climbing';
import { db, handleFirestoreError, OperationType } from './config';

function clampString(val: string, maxLen: number): string {
  return val.trim().slice(0, maxLen);
}

function clampNum(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

export async function createCoachTeamWorkspace(params: {
  uid: string;
  displayName: string;
  email: string;
  teamName: string;
  defaultGradeScale: GradeScale;
}): Promise<string> {
  const teamId = createId('team');
  const safeName = clampString(params.teamName, SCHEMA_LIMITS.MAX_TEAM_NAME_LEN) || 'Climbing Squad';
  const safeCoachName = clampString(params.displayName, SCHEMA_LIMITS.MAX_NAME_LEN) || 'Head Coach';
  const safeEmail = clampString(params.email, 160) || 'coach@example.com';

  const batch = writeBatch(db);
  batch.set(doc(db, 'teams', teamId), {
    id: teamId,
    name: safeName,
    coachId: params.uid,
    coachName: safeCoachName,
    defaultGradeScale: params.defaultGradeScale,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'users', params.uid), {
    uid: params.uid,
    displayName: safeCoachName,
    role: 'coach',
    teamId,
    athleteId: '',
    inviteCode: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'users', params.uid, 'private', 'info'), {
    uid: params.uid,
    email: safeEmail,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return teamId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `teams/${teamId}`);
  }
}

export async function lookupInviteCode(rawCode: string): Promise<Invite | null> {
  const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (code.length < 4 || code.length > 24) return null;

  const path = `invites/${code}`;
  try {
    const snap = await getDoc(doc(db, 'invites', code));
    if (!snap.exists()) return null;
    return snap.data() as Invite;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function claimAthleteInvite(params: {
  uid: string;
  displayName: string;
  email: string;
  inviteCode: string;
}): Promise<Invite> {
  const code = params.inviteCode.trim().toUpperCase();
  const invite = await lookupInviteCode(code);
  if (!invite) {
    throw new Error('Invite code not found. Double-check the code from your coach.');
  }
  if (invite.claimedByUid && invite.claimedByUid !== params.uid) {
    throw new Error('This invite code has already been claimed by another athlete account.');
  }

  const safeDisplayName =
    clampString(params.displayName, SCHEMA_LIMITS.MAX_NAME_LEN) || invite.athleteName;
  const safeEmail = clampString(params.email, 160) || 'athlete@example.com';

  const batch = writeBatch(db);
  batch.update(doc(db, 'invites', code), {
    claimedByUid: params.uid,
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'users', params.uid), {
    uid: params.uid,
    displayName: safeDisplayName,
    role: 'athlete',
    teamId: invite.teamId,
    athleteId: invite.athleteId,
    inviteCode: code,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'users', params.uid, 'private', 'info'), {
    uid: params.uid,
    email: safeEmail,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'teams', invite.teamId, 'athletes', invite.athleteId), {
    linkedUid: params.uid,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return invite;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `invites/${code}`);
  }
}

export async function createAthleteProfile(params: {
  teamId: string;
  coachId: string;
  teamName: string;
  name: string;
  age: number;
  primaryDiscipline: Discipline;
  category: string;
  bodyWeightKg: number;
  preferredGradeScale: GradeScale;
  notes: string;
}): Promise<string> {
  const athleteId = createId('ath');
  const inviteCode = generateInviteCode();
  const safeName = clampString(params.name, SCHEMA_LIMITS.MAX_NAME_LEN);
  const safeCategory = clampString(params.category, SCHEMA_LIMITS.MAX_CATEGORY_LEN) || 'Senior';
  const safeNotes = clampString(params.notes, SCHEMA_LIMITS.MAX_ATHLETE_NOTES_LEN);
  const safeAge = Math.round(clampNum(params.age, SCHEMA_LIMITS.MIN_AGE, SCHEMA_LIMITS.MAX_AGE));
  const safeWeight = Number(
    clampNum(params.bodyWeightKg, SCHEMA_LIMITS.MIN_WEIGHT_KG, SCHEMA_LIMITS.MAX_WEIGHT_KG).toFixed(1)
  );

  const batch = writeBatch(db);
  batch.set(doc(db, 'teams', params.teamId, 'athletes', athleteId), {
    id: athleteId,
    teamId: params.teamId,
    coachId: params.coachId,
    name: safeName,
    age: safeAge,
    primaryDiscipline: params.primaryDiscipline,
    category: safeCategory,
    bodyWeightKg: safeWeight,
    preferredGradeScale: params.preferredGradeScale,
    notes: safeNotes,
    inviteCode,
    linkedUid: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'invites', inviteCode), {
    inviteCode,
    teamId: params.teamId,
    teamName: clampString(params.teamName, SCHEMA_LIMITS.MAX_TEAM_NAME_LEN) || 'Climbing Squad',
    coachId: params.coachId,
    athleteId,
    athleteName: safeName,
    claimedByUid: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return athleteId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `teams/${params.teamId}/athletes/${athleteId}`);
  }
}

export async function createBulkAthletes(params: {
  teamId: string;
  coachId: string;
  teamName: string;
  athletes: Array<{
    name: string;
    age: number;
    primaryDiscipline: Discipline;
    category: string;
    bodyWeightKg: number;
    preferredGradeScale: GradeScale;
    notes: string;
  }>;
}): Promise<number> {
  const batch = writeBatch(db);
  let count = 0;

  for (const item of params.athletes.slice(0, 15)) {
    const safeName = clampString(item.name, SCHEMA_LIMITS.MAX_NAME_LEN);
    if (!safeName) continue;
    const athleteId = createId('ath');
    const inviteCode = generateInviteCode();
    batch.set(doc(db, 'teams', params.teamId, 'athletes', athleteId), {
      id: athleteId,
      teamId: params.teamId,
      coachId: params.coachId,
      name: safeName,
      age: Math.round(clampNum(item.age, SCHEMA_LIMITS.MIN_AGE, SCHEMA_LIMITS.MAX_AGE)),
      primaryDiscipline: item.primaryDiscipline,
      category: clampString(item.category, SCHEMA_LIMITS.MAX_CATEGORY_LEN) || 'Senior',
      bodyWeightKg: Number(
        clampNum(item.bodyWeightKg, SCHEMA_LIMITS.MIN_WEIGHT_KG, SCHEMA_LIMITS.MAX_WEIGHT_KG).toFixed(1)
      ),
      preferredGradeScale: item.preferredGradeScale,
      notes: clampString(item.notes, SCHEMA_LIMITS.MAX_ATHLETE_NOTES_LEN),
      inviteCode,
      linkedUid: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'invites', inviteCode), {
      inviteCode,
      teamId: params.teamId,
      teamName: clampString(params.teamName, SCHEMA_LIMITS.MAX_TEAM_NAME_LEN) || 'Climbing Squad',
      coachId: params.coachId,
      athleteId,
      athleteName: safeName,
      claimedByUid: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    count += 1;
  }

  if (count === 0) return 0;

  try {
    await batch.commit();
    return count;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `teams/${params.teamId}/athletes`);
  }
}

export async function updateAthleteProfile(
  teamId: string,
  athleteId: string,
  updates: Partial<
    Pick<
      AthleteProfile,
      'name' | 'age' | 'primaryDiscipline' | 'category' | 'bodyWeightKg' | 'preferredGradeScale' | 'notes'
    >
  >,
  isAthleteSelf = false
): Promise<void> {
  const path = `teams/${teamId}/athletes/${athleteId}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (isAthleteSelf) {
    if (updates.bodyWeightKg !== undefined) {
      payload.bodyWeightKg = Number(
        clampNum(updates.bodyWeightKg, SCHEMA_LIMITS.MIN_WEIGHT_KG, SCHEMA_LIMITS.MAX_WEIGHT_KG).toFixed(1)
      );
    }
    if (updates.preferredGradeScale !== undefined) {
      payload.preferredGradeScale = updates.preferredGradeScale;
    }
  } else {
    if (updates.name !== undefined) {
      payload.name = clampString(updates.name, SCHEMA_LIMITS.MAX_NAME_LEN);
    }
    if (updates.age !== undefined) {
      payload.age = Math.round(clampNum(updates.age, SCHEMA_LIMITS.MIN_AGE, SCHEMA_LIMITS.MAX_AGE));
    }
    if (updates.primaryDiscipline !== undefined) {
      payload.primaryDiscipline = updates.primaryDiscipline;
    }
    if (updates.category !== undefined) {
      payload.category = clampString(updates.category, SCHEMA_LIMITS.MAX_CATEGORY_LEN) || 'Senior';
    }
    if (updates.bodyWeightKg !== undefined) {
      payload.bodyWeightKg = Number(
        clampNum(updates.bodyWeightKg, SCHEMA_LIMITS.MIN_WEIGHT_KG, SCHEMA_LIMITS.MAX_WEIGHT_KG).toFixed(1)
      );
    }
    if (updates.preferredGradeScale !== undefined) {
      payload.preferredGradeScale = updates.preferredGradeScale;
    }
    if (updates.notes !== undefined) {
      payload.notes = clampString(updates.notes, SCHEMA_LIMITS.MAX_ATHLETE_NOTES_LEN);
    }
  }

  try {
    await updateDoc(doc(db, 'teams', teamId, 'athletes', athleteId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAthleteProfile(
  teamId: string,
  athleteId: string,
  inviteCode?: string
): Promise<void> {
  const path = `teams/${teamId}/athletes/${athleteId}`;
  const batch = writeBatch(db);
  batch.delete(doc(db, 'teams', teamId, 'athletes', athleteId));
  if (inviteCode) {
    batch.delete(doc(db, 'invites', inviteCode));
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateTeamSettings(
  teamId: string,
  updates: { name?: string; defaultGradeScale?: GradeScale }
): Promise<void> {
  const path = `teams/${teamId}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.name !== undefined) {
    payload.name = clampString(updates.name, SCHEMA_LIMITS.MAX_TEAM_NAME_LEN) || 'Climbing Squad';
  }
  if (updates.defaultGradeScale !== undefined) {
    payload.defaultGradeScale = updates.defaultGradeScale;
  }
  try {
    await updateDoc(doc(db, 'teams', teamId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveTrainingSession(params: {
  existingSession?: TrainingSession;
  teamId: string;
  coachId: string;
  athleteId: string;
  athleteUid: string;
  authorUid: string;
  actorRole: 'coach' | 'athlete';
  date: string;
  sessionType: SessionType;
  durationMinutes: number;
  rpe: number;
  maxGradeIndex: number;
  problemsAttempted: number;
  problemsSent: number;
  readinessScore: number;
  exercisesOrRoutes: ExerciseOrRouteItem[];
  coachComments: string;
  athleteFeedback: string;
}): Promise<string> {
  const safeDuration = Math.round(
    clampNum(params.durationMinutes, SCHEMA_LIMITS.MIN_DURATION, SCHEMA_LIMITS.MAX_DURATION)
  );
  const safeRpe = Math.round(clampNum(params.rpe, SCHEMA_LIMITS.MIN_RPE, SCHEMA_LIMITS.MAX_RPE));
  const safeLoad = Math.round(clampNum(safeDuration * safeRpe, 1, 3600));
  const safeMaxGrade = Math.round(clampNum(params.maxGradeIndex, 0, 17));
  const safeAttempted = Math.round(clampNum(params.problemsAttempted, 0, 250));
  const safeSent = Math.round(clampNum(params.problemsSent, 0, 250));
  const safeReadiness = Math.round(clampNum(params.readinessScore, 1, 5));
  const safeExercises = params.exercisesOrRoutes.slice(0, SCHEMA_LIMITS.MAX_EXERCISES).map((item) => ({
    id: clampString(item.id, 64) || createId('ex'),
    name: clampString(item.name, 100) || 'Climb / Exercise',
    gradeIndex:
      item.gradeIndex === null || item.gradeIndex === undefined
        ? null
        : Math.round(clampNum(item.gradeIndex, 0, 17)),
    setsReps: clampString(item.setsReps || '', 40),
    attempts: Math.round(clampNum(item.attempts, 0, 50)),
    sent: Boolean(item.sent),
  }));
  const safeCoachComments = clampString(params.coachComments, SCHEMA_LIMITS.MAX_SESSION_COMMENT_LEN);
  const safeAthleteFeedback = clampString(params.athleteFeedback, SCHEMA_LIMITS.MAX_SESSION_COMMENT_LEN);

  if (params.existingSession) {
    const sid = params.existingSession.id;
    const path = `teams/${params.teamId}/sessions/${sid}`;
    const isCoach = params.actorRole === 'coach';
    const isAuthor = params.existingSession.authorUid === params.authorUid;

    let payload: Record<string, unknown>;
    if (isCoach) {
      payload = {
        athleteUid: params.athleteUid,
        date: params.date,
        sessionType: params.sessionType,
        durationMinutes: safeDuration,
        rpe: safeRpe,
        load: safeLoad,
        maxGradeIndex: safeMaxGrade,
        problemsAttempted: safeAttempted,
        problemsSent: safeSent,
        readinessScore: safeReadiness,
        exercisesOrRoutes: safeExercises,
        coachComments: safeCoachComments,
        updatedAt: serverTimestamp(),
      };
    } else if (isAuthor) {
      payload = {
        date: params.date,
        sessionType: params.sessionType,
        durationMinutes: safeDuration,
        rpe: safeRpe,
        load: safeLoad,
        maxGradeIndex: safeMaxGrade,
        problemsAttempted: safeAttempted,
        problemsSent: safeSent,
        readinessScore: safeReadiness,
        exercisesOrRoutes: safeExercises,
        athleteFeedback: safeAthleteFeedback,
        updatedAt: serverTimestamp(),
      };
    } else {
      payload = {
        athleteFeedback: safeAthleteFeedback,
        updatedAt: serverTimestamp(),
      };
    }

    try {
      await updateDoc(doc(db, 'teams', params.teamId, 'sessions', sid), payload);
      return sid;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  } else {
    const sid = createId('ses');
    const path = `teams/${params.teamId}/sessions/${sid}`;
    try {
      await setDoc(doc(db, 'teams', params.teamId, 'sessions', sid), {
        id: sid,
        teamId: params.teamId,
        coachId: params.coachId,
        athleteId: params.athleteId,
        athleteUid: params.athleteUid,
        authorUid: params.authorUid,
        date: params.date,
        sessionType: params.sessionType,
        durationMinutes: safeDuration,
        rpe: safeRpe,
        load: safeLoad,
        maxGradeIndex: safeMaxGrade,
        problemsAttempted: safeAttempted,
        problemsSent: safeSent,
        readinessScore: safeReadiness,
        exercisesOrRoutes: safeExercises,
        coachComments: params.actorRole === 'coach' ? safeCoachComments : '',
        athleteFeedback: safeAthleteFeedback,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return sid;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }
}

export async function deleteTrainingSession(teamId: string, sessionId: string): Promise<void> {
  const path = `teams/${teamId}/sessions/${sessionId}`;
  try {
    await deleteDoc(doc(db, 'teams', teamId, 'sessions', sessionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveBenchmarkTest(params: {
  existingId?: string;
  teamId: string;
  coachId: string;
  athleteId: string;
  athleteUid: string;
  authorUid: string;
  date: string;
  testType: BenchmarkType;
  rawValue: number;
  addedWeightKg: number;
  bodyWeightKg: number;
  bwPercent: number;
  unit: 'kg' | 'seconds' | 'cm';
  notes: string;
}): Promise<string> {
  const safeBodyWeight = Number(
    clampNum(params.bodyWeightKg, SCHEMA_LIMITS.MIN_WEIGHT_KG, SCHEMA_LIMITS.MAX_WEIGHT_KG).toFixed(1)
  );
  const safeAdded = Number(clampNum(params.addedWeightKg, -60, 200).toFixed(1));
  const safeRaw = Number(clampNum(params.rawValue, 0, 500).toFixed(1));
  const safeBwPercent = Number(clampNum(params.bwPercent, 0, 400).toFixed(1));
  const safeNotes = clampString(params.notes, SCHEMA_LIMITS.MAX_BENCHMARK_NOTES_LEN);

  if (params.existingId) {
    const path = `teams/${params.teamId}/benchmarks/${params.existingId}`;
    try {
      await updateDoc(doc(db, 'teams', params.teamId, 'benchmarks', params.existingId), {
        date: params.date,
        testType: params.testType,
        rawValue: safeRaw,
        addedWeightKg: safeAdded,
        bodyWeightKg: safeBodyWeight,
        bwPercent: safeBwPercent,
        unit: params.unit,
        notes: safeNotes,
        updatedAt: serverTimestamp(),
      });
      return params.existingId;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  } else {
    const bid = createId('bmk');
    const path = `teams/${params.teamId}/benchmarks/${bid}`;
    try {
      await setDoc(doc(db, 'teams', params.teamId, 'benchmarks', bid), {
        id: bid,
        teamId: params.teamId,
        coachId: params.coachId,
        athleteId: params.athleteId,
        athleteUid: params.athleteUid,
        authorUid: params.authorUid,
        date: params.date,
        testType: params.testType,
        rawValue: safeRaw,
        addedWeightKg: safeAdded,
        bodyWeightKg: safeBodyWeight,
        bwPercent: safeBwPercent,
        unit: params.unit,
        notes: safeNotes,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return bid;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }
}

export async function deleteBenchmarkTest(teamId: string, benchmarkId: string): Promise<void> {
  const path = `teams/${teamId}/benchmarks/${benchmarkId}`;
  try {
    await deleteDoc(doc(db, 'teams', teamId, 'benchmarks', benchmarkId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveMesocycle(params: {
  existingId?: string;
  teamId: string;
  coachId: string;
  title: string;
  phase: MesocyclePhase;
  startDate: string;
  endDate: string;
  targetAthleteId: string;
  targetAthleteUid: string;
  assignedUids: string[];
  notes: string;
  weekDays: WeekDayPrescription[];
}): Promise<string> {
  const safeTitle = clampString(params.title, SCHEMA_LIMITS.MAX_MESOCYCLE_TITLE_LEN) || 'Training Block';
  const safeNotes = clampString(params.notes, SCHEMA_LIMITS.MAX_MESOCYCLE_NOTES_LEN);
  const safeAssigned = Array.from(new Set(params.assignedUids.filter(Boolean))).slice(
    0,
    SCHEMA_LIMITS.MAX_ASSIGNED_UIDS
  );
  const safeWeekDays = params.weekDays.slice(0, 7).map((d, idx) => ({
    dayIndex: idx,
    dayName: d.dayName,
    isRestDay: Boolean(d.isRestDay),
    focus: d.isRestDay ? 'Rest' : d.focus,
    targetDurationMin: d.isRestDay ? 0 : Math.round(clampNum(d.targetDurationMin, 10, 360)),
    targetRpeMin: Math.round(clampNum(d.targetRpeMin, 1, 10)),
    targetRpeMax: Math.round(clampNum(d.targetRpeMax, 1, 10)),
    drills: d.drills.slice(0, 12).map((dr) => clampString(dr, 80)).filter(Boolean),
    notes: clampString(d.notes, 300),
  }));

  if (params.existingId) {
    const path = `teams/${params.teamId}/mesocycles/${params.existingId}`;
    try {
      await updateDoc(doc(db, 'teams', params.teamId, 'mesocycles', params.existingId), {
        title: safeTitle,
        phase: params.phase,
        startDate: params.startDate,
        endDate: params.endDate,
        targetAthleteId: params.targetAthleteId,
        targetAthleteUid: params.targetAthleteUid,
        assignedUids: safeAssigned,
        notes: safeNotes,
        weekDays: safeWeekDays,
        updatedAt: serverTimestamp(),
      });
      return params.existingId;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  } else {
    const mid = createId('meso');
    const path = `teams/${params.teamId}/mesocycles/${mid}`;
    try {
      await setDoc(doc(db, 'teams', params.teamId, 'mesocycles', mid), {
        id: mid,
        teamId: params.teamId,
        coachId: params.coachId,
        title: safeTitle,
        phase: params.phase,
        startDate: params.startDate,
        endDate: params.endDate,
        targetAthleteId: params.targetAthleteId,
        targetAthleteUid: params.targetAthleteUid,
        assignedUids: safeAssigned,
        notes: safeNotes,
        weekDays: safeWeekDays,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return mid;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }
}

export async function deleteMesocycle(teamId: string, mesocycleId: string): Promise<void> {
  const path = `teams/${teamId}/mesocycles/${mesocycleId}`;
  try {
    await deleteDoc(doc(db, 'teams', teamId, 'mesocycles', mesocycleId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveTrainingSheet(params: {
  existingId?: string;
  teamId: string;
  coachId: string;
  title: string;
  startLabel: string;
  targetAthleteId: string;
  targetAthleteUid: string;
  assignedUids: string[];
  notes: string;
  hasFeedbackCols?: boolean;
  weekLabels: string[];
  rows: TrainingSheetRow[];
}): Promise<string> {
  const safeTitle =
    clampString(params.title, SCHEMA_LIMITS.MAX_SHEET_TITLE_LEN) || 'Training Sheet';
  const safeStartLabel = clampString(params.startLabel, SCHEMA_LIMITS.MAX_SHEET_START_LEN);
  const safeNotes = clampString(params.notes, SCHEMA_LIMITS.MAX_SHEET_NOTES_LEN);
  const safeAssigned = Array.from(new Set(params.assignedUids.filter(Boolean))).slice(
    0,
    SCHEMA_LIMITS.MAX_ASSIGNED_UIDS
  );
  const safeWeekLabels = params.weekLabels
    .slice(0, SCHEMA_LIMITS.MAX_SHEET_WEEKS)
    .map((w, idx) => clampString(w, 60) || `Week ${idx + 1}`);
  if (safeWeekLabels.length === 0) safeWeekLabels.push('Week 1');

  const safeRows = params.rows
    .slice(0, SCHEMA_LIMITS.MAX_SHEET_ROWS)
    .map((r) => ({
      id: clampString(r.id, 64) || createId('row'),
      category: clampString(r.category, 120),
      details: clampString(r.details, 800),
      weekTargets: safeWeekLabels.map((_, idx) => clampString(r.weekTargets[idx] || '', 60)),
      weekFeedback: safeWeekLabels.map((_, idx) =>
        clampString(r.weekFeedback?.[idx] || '', 120)
      ),
      rowNote: clampString(r.rowNote || '', 200),
      rowType: r.rowType === 'section' ? ('section' as const) : ('exercise' as const),
      linkedSessionType: r.linkedSessionType || 'Strength',
    }))
    .filter((r) => r.category.length > 0 || r.details.length > 0);

  if (safeRows.length === 0) {
    safeRows.push({
      id: createId('row'),
      category: 'Training',
      details: '',
      weekTargets: safeWeekLabels.map(() => ''),
      weekFeedback: safeWeekLabels.map(() => ''),
      rowNote: '',
      rowType: 'exercise',
      linkedSessionType: 'Strength',
    });
  }

  const hasFeedbackCols = Boolean(params.hasFeedbackCols);

  if (params.existingId) {
    const path = `teams/${params.teamId}/trainingSheets/${params.existingId}`;
    try {
      await updateDoc(doc(db, 'teams', params.teamId, 'trainingSheets', params.existingId), {
        title: safeTitle,
        startLabel: safeStartLabel,
        targetAthleteId: params.targetAthleteId,
        targetAthleteUid: params.targetAthleteUid,
        assignedUids: safeAssigned,
        notes: safeNotes,
        hasFeedbackCols,
        weekLabels: safeWeekLabels,
        rows: safeRows,
        updatedAt: serverTimestamp(),
      });
      return params.existingId;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  } else {
    const sid = createId('sht');
    const path = `teams/${params.teamId}/trainingSheets/${sid}`;
    try {
      await setDoc(doc(db, 'teams', params.teamId, 'trainingSheets', sid), {
        id: sid,
        teamId: params.teamId,
        coachId: params.coachId,
        title: safeTitle,
        startLabel: safeStartLabel,
        targetAthleteId: params.targetAthleteId,
        targetAthleteUid: params.targetAthleteUid,
        assignedUids: safeAssigned,
        notes: safeNotes,
        hasFeedbackCols,
        weekLabels: safeWeekLabels,
        rows: safeRows,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return sid;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }
}

/**
 * Saves inline matrix feedback. Coaches write the legacy `rows[].weekFeedback`
 * on the sheet; athletes write `sheetFeedback/{sheetId}` (they can no longer
 * write the sheet itself).
 */
export async function updateTrainingSheetFeedback(
  teamId: string,
  sheetId: string,
  weekLabelsCount: number,
  rows: TrainingSheetRow[],
  /** The sheet's current coachId / assignedUids (mirrored onto the feedback doc on every write). */
  asAthlete?: { coachId: string; assignedUids: string[] }
): Promise<void> {
  if (asAthlete) {
    const fbPath = `teams/${teamId}/sheetFeedback/${sheetId}`;
    const feedback: Record<string, string[]> = {};
    for (const r of rows.slice(0, SCHEMA_LIMITS.MAX_SHEET_ROWS)) {
      if (!r.id) continue;
      feedback[r.id] = Array.from({ length: weekLabelsCount }, (_, idx) =>
        clampString(r.weekFeedback?.[idx] || '', 120)
      );
    }
    const ref = doc(db, 'teams', teamId, 'sheetFeedback', sheetId);
    try {
      // Decide create vs update from the server, not from the (possibly stale) local list.
      const snap = await getDoc(ref);
      if (snap.exists()) {
        await updateDoc(ref, {
          feedback,
          coachId: asAthlete.coachId,
          assignedUids: asAthlete.assignedUids,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          id: sheetId,
          teamId,
          coachId: asAthlete.coachId,
          sheetId,
          assignedUids: asAthlete.assignedUids,
          feedback,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, fbPath);
    }
    return;
  }

  const path = `teams/${teamId}/trainingSheets/${sheetId}`;
  const safeRows = rows.slice(0, SCHEMA_LIMITS.MAX_SHEET_ROWS).map((r) => ({
    id: clampString(r.id, 64) || createId('row'),
    category: clampString(r.category, 120),
    details: clampString(r.details, 800),
    weekTargets: Array.from({ length: weekLabelsCount }, (_, idx) =>
      clampString(r.weekTargets[idx] || '', 60)
    ),
    weekFeedback: Array.from({ length: weekLabelsCount }, (_, idx) =>
      clampString(r.weekFeedback?.[idx] || '', 120)
    ),
    rowNote: clampString(r.rowNote || '', 200),
    rowType: r.rowType === 'section' ? ('section' as const) : ('exercise' as const),
    linkedSessionType: r.linkedSessionType || 'Strength',
  }));

  try {
    await updateDoc(doc(db, 'teams', teamId, 'trainingSheets', sheetId), {
      rows: safeRows,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTrainingSheet(teamId: string, sheetId: string): Promise<void> {
  const path = `teams/${teamId}/trainingSheets/${sheetId}`;
  try {
    await deleteDoc(doc(db, 'teams', teamId, 'trainingSheets', sheetId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function normalizeCalendarDays(startDate: string, days: WeeklyCalendarDay[]): WeeklyCalendarDay[] {
  const fallbackStart = SCHEMA_LIMITS.DATE_REGEX.test(startDate) ? startDate : todayIso();
  return Array.from({ length: 7 }, (_, idx) => {
    const existing = days[idx];
    const iso =
      existing && SCHEMA_LIMITS.DATE_REGEX.test(existing.date)
        ? existing.date
        : daysAgoIso(-idx, fallbackStart);
    return {
      dayIndex: idx,
      date: iso,
      blocks: (existing?.blocks || [])
        .slice(0, 10)
        .map((b) => clampString(b, 140))
        .filter(Boolean),
      amSession: clampString(existing?.amSession || '', 300),
      pmSession: clampString(existing?.pmSession || '', 300),
      gradeRange: clampString(existing?.gradeRange || '', 60),
      dailyGoal: clampString(existing?.dailyGoal || '', 300),
      athleteSummary: clampString(existing?.athleteSummary || '', 1500),
      hasPainFlag: Boolean(existing?.hasPainFlag),
      painNote: clampString(existing?.painNote || '', 300),
    };
  });
}

export async function saveWeeklyCalendar(params: {
  existingId?: string;
  teamId: string;
  coachId: string;
  title: string;
  startDate: string;
  endDate: string;
  targetAthleteId: string;
  targetAthleteUid: string;
  assignedUids: string[];
  isCampMode: boolean;
  weeklyGoals: string;
  weeklyCoachNotes: string;
  weeklyStrengthSummary: string;
  days: WeeklyCalendarDay[];
}): Promise<string> {
  const safeStart = SCHEMA_LIMITS.DATE_REGEX.test(params.startDate) ? params.startDate : todayIso();
  const safeEnd = SCHEMA_LIMITS.DATE_REGEX.test(params.endDate)
    ? params.endDate
    : daysAgoIso(-6, safeStart);
  const safeTitle =
    clampString(params.title, SCHEMA_LIMITS.MAX_SHEET_TITLE_LEN) || `${safeStart} – ${safeEnd}`;
  const safeAssigned = Array.from(new Set(params.assignedUids.filter(Boolean))).slice(
    0,
    SCHEMA_LIMITS.MAX_ASSIGNED_UIDS
  );
  const safeDays = normalizeCalendarDays(safeStart, params.days);

  if (params.existingId) {
    const path = `teams/${params.teamId}/weeklyCalendars/${params.existingId}`;
    try {
      await updateDoc(doc(db, 'teams', params.teamId, 'weeklyCalendars', params.existingId), {
        title: safeTitle,
        startDate: safeStart,
        endDate: safeEnd,
        targetAthleteId: params.targetAthleteId,
        targetAthleteUid: params.targetAthleteUid,
        assignedUids: safeAssigned,
        isCampMode: Boolean(params.isCampMode),
        weeklyGoals: clampString(params.weeklyGoals, SCHEMA_LIMITS.MAX_CALENDAR_NOTES_LEN),
        weeklyCoachNotes: clampString(params.weeklyCoachNotes, SCHEMA_LIMITS.MAX_CALENDAR_NOTES_LEN),
        weeklyStrengthSummary: clampString(
          params.weeklyStrengthSummary,
          SCHEMA_LIMITS.MAX_CALENDAR_NOTES_LEN
        ),
        days: safeDays,
        updatedAt: serverTimestamp(),
      });
      return params.existingId;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  } else {
    const cid = createId('cal');
    const path = `teams/${params.teamId}/weeklyCalendars/${cid}`;
    try {
      await setDoc(doc(db, 'teams', params.teamId, 'weeklyCalendars', cid), {
        id: cid,
        teamId: params.teamId,
        coachId: params.coachId,
        title: safeTitle,
        startDate: safeStart,
        endDate: safeEnd,
        targetAthleteId: params.targetAthleteId,
        targetAthleteUid: params.targetAthleteUid,
        assignedUids: safeAssigned,
        isCampMode: Boolean(params.isCampMode),
        weeklyGoals: clampString(params.weeklyGoals, SCHEMA_LIMITS.MAX_CALENDAR_NOTES_LEN),
        weeklyCoachNotes: clampString(params.weeklyCoachNotes, SCHEMA_LIMITS.MAX_CALENDAR_NOTES_LEN),
        weeklyStrengthSummary: clampString(
          params.weeklyStrengthSummary,
          SCHEMA_LIMITS.MAX_CALENDAR_NOTES_LEN
        ),
        days: safeDays,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return cid;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }
}

/**
 * Saves inline daily summary / pain edits. Coaches write the legacy calendar
 * `days`; athletes write one `athleteDays/{athleteId}_{date}` doc per changed
 * day (they can no longer write the calendar itself).
 */
export async function updateCalendarDaysOnly(
  teamId: string,
  calendarId: string,
  startDate: string,
  days: WeeklyCalendarDay[],
  asAthlete?: {
    coachId: string;
    athleteId: string;
    athleteUid: string;
    /** Days as currently displayed (athleteDays merged over legacy); only changed days are written. */
    baselineDays: WeeklyCalendarDay[];
    /** Dates that already have an athleteDays doc. */
    existingDates: ReadonlySet<string>;
  }
): Promise<void> {
  const safeDays = normalizeCalendarDays(startDate, days);
  if (asAthlete) {
    const athPath = `teams/${teamId}/athleteDays`;
    const baseDays = normalizeCalendarDays(startDate, asAthlete.baselineDays);
    const batch = writeBatch(db);
    let writes = 0;
    for (const day of safeDays) {
      const base = baseDays.find((b) => b.date === day.date);
      const summary = day.athleteSummary.slice(0, 1000);
      const painNote = day.painNote.slice(0, 500);
      if (
        base &&
        base.athleteSummary === day.athleteSummary &&
        base.hasPainFlag === day.hasPainFlag &&
        base.painNote === day.painNote
      ) {
        continue;
      }
      const dayId = `${asAthlete.athleteId}_${day.date}`;
      const ref = doc(db, 'teams', teamId, 'athleteDays', dayId);
      if (asAthlete.existingDates.has(day.date)) {
        batch.update(ref, {
          summary,
          hasPainFlag: day.hasPainFlag,
          painNote,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(ref, {
          id: dayId,
          teamId,
          coachId: asAthlete.coachId,
          athleteId: asAthlete.athleteId,
          athleteUid: asAthlete.athleteUid,
          date: day.date,
          // Goal stays coach-owned on the calendar; UI falls back to dailyGoal when empty.
          goal: '',
          summary,
          readiness: null,
          hasPainFlag: day.hasPainFlag,
          painNote,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      writes += 1;
    }
    if (writes === 0) return;
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, athPath);
    }
    return;
  }

  const path = `teams/${teamId}/weeklyCalendars/${calendarId}`;
  try {
    await updateDoc(doc(db, 'teams', teamId, 'weeklyCalendars', calendarId), {
      days: safeDays,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteWeeklyCalendar(teamId: string, calendarId: string): Promise<void> {
  const path = `teams/${teamId}/weeklyCalendars/${calendarId}`;
  try {
    await deleteDoc(doc(db, 'teams', teamId, 'weeklyCalendars', calendarId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveAthleteDossier(params: {
  existsAlready: boolean;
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
}): Promise<void> {
  const path = `teams/${params.teamId}/athleteDossiers/${params.athleteId}`;
  const safeDebriefs = params.debriefs.slice(0, SCHEMA_LIMITS.MAX_DEBRIEFS).map((d) => ({
    id: clampString(d.id, 64) || createId('deb'),
    date: SCHEMA_LIMITS.DATE_REGEX.test(d.date) ? d.date : todayIso(),
    title: clampString(d.title, 120) || 'Debrief',
    conclusions: clampString(d.conclusions, 1500),
  }));

  if (params.existsAlready) {
    try {
      await updateDoc(doc(db, 'teams', params.teamId, 'athleteDossiers', params.athleteId), {
        athleteUid: params.athleteUid,
        background: clampString(params.background, SCHEMA_LIMITS.MAX_DOSSIER_FIELD_LEN),
        shortTermGoals: clampString(params.shortTermGoals, SCHEMA_LIMITS.MAX_DOSSIER_FIELD_LEN),
        longTermGoals: clampString(params.longTermGoals, SCHEMA_LIMITS.MAX_DOSSIER_FIELD_LEN),
        injuryHistory: clampString(params.injuryHistory, SCHEMA_LIMITS.MAX_DOSSIER_FIELD_LEN),
        painManagementFocus: clampString(
          params.painManagementFocus,
          SCHEMA_LIMITS.MAX_DOSSIER_FIELD_LEN
        ),
        availability: clampString(params.availability, SCHEMA_LIMITS.MAX_DOSSIER_FIELD_LEN),
        debriefs: safeDebriefs,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  } else {
    try {
      await setDoc(doc(db, 'teams', params.teamId, 'athleteDossiers', params.athleteId), {
        id: params.athleteId,
        teamId: params.teamId,
        coachId: params.coachId,
        athleteId: params.athleteId,
        athleteUid: params.athleteUid,
        background: clampString(params.background, SCHEMA_LIMITS.MAX_DOSSIER_FIELD_LEN),
        shortTermGoals: clampString(params.shortTermGoals, SCHEMA_LIMITS.MAX_DOSSIER_FIELD_LEN),
        longTermGoals: clampString(params.longTermGoals, SCHEMA_LIMITS.MAX_DOSSIER_FIELD_LEN),
        injuryHistory: clampString(params.injuryHistory, SCHEMA_LIMITS.MAX_DOSSIER_FIELD_LEN),
        painManagementFocus: clampString(
          params.painManagementFocus,
          SCHEMA_LIMITS.MAX_DOSSIER_FIELD_LEN
        ),
        availability: clampString(params.availability, SCHEMA_LIMITS.MAX_DOSSIER_FIELD_LEN),
        debriefs: safeDebriefs,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }
}

export async function saveMobilityProtocol(params: {
  existingId?: string;
  teamId: string;
  coachId: string;
  title: string;
  protocolType: MobilityProtocolType;
  targetAthleteId: string;
  targetAthleteUid: string;
  assignedUids: string[];
  notes: string;
  items: MobilityProtocolItem[];
  weeklySplitMap: string[];
}): Promise<string> {
  const safeTitle =
    clampString(params.title, SCHEMA_LIMITS.MAX_SHEET_TITLE_LEN) || 'Mobility Protocol';
  const safeAssigned = Array.from(new Set(params.assignedUids.filter(Boolean))).slice(
    0,
    SCHEMA_LIMITS.MAX_ASSIGNED_UIDS
  );
  const safeItems = params.items
    .slice(0, SCHEMA_LIMITS.MAX_PROTOCOL_ITEMS)
    .map((item) => ({
      id: clampString(item.id, 64) || createId('mob'),
      splitCode: clampString(item.splitCode || '', 16),
      category: clampString(item.category, 120),
      details: clampString(item.details, 800),
    }))
    .filter((i) => i.category.length > 0 || i.details.length > 0);
  const safeMap = Array.from({ length: 7 }, (_, idx) =>
    clampString(params.weeklySplitMap[idx] || '', 120)
  );

  if (params.existingId) {
    const path = `teams/${params.teamId}/mobilityProtocols/${params.existingId}`;
    try {
      await updateDoc(doc(db, 'teams', params.teamId, 'mobilityProtocols', params.existingId), {
        title: safeTitle,
        protocolType: params.protocolType,
        targetAthleteId: params.targetAthleteId,
        targetAthleteUid: params.targetAthleteUid,
        assignedUids: safeAssigned,
        notes: clampString(params.notes, SCHEMA_LIMITS.MAX_SHEET_NOTES_LEN),
        items: safeItems,
        weeklySplitMap: safeMap,
        updatedAt: serverTimestamp(),
      });
      return params.existingId;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  } else {
    const pid = createId('mob');
    const path = `teams/${params.teamId}/mobilityProtocols/${pid}`;
    try {
      await setDoc(doc(db, 'teams', params.teamId, 'mobilityProtocols', pid), {
        id: pid,
        teamId: params.teamId,
        coachId: params.coachId,
        title: safeTitle,
        protocolType: params.protocolType,
        targetAthleteId: params.targetAthleteId,
        targetAthleteUid: params.targetAthleteUid,
        assignedUids: safeAssigned,
        notes: clampString(params.notes, SCHEMA_LIMITS.MAX_SHEET_NOTES_LEN),
        items: safeItems,
        weeklySplitMap: safeMap,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return pid;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }
}

export async function deleteMobilityProtocol(teamId: string, protocolId: string): Promise<void> {
  const path = `teams/${teamId}/mobilityProtocols/${protocolId}`;
  try {
    await deleteDoc(doc(db, 'teams', teamId, 'mobilityProtocols', protocolId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveSupportStaffMember(params: {
  existingId?: string;
  teamId: string;
  coachId: string;
  assignedUids: string[];
  name: string;
  roleCategory: StaffRoleCategory;
  roleLabel: string;
  contactInfo: string;
  notes: string;
}): Promise<string> {
  const safeAssigned = Array.from(new Set(params.assignedUids.filter(Boolean))).slice(
    0,
    SCHEMA_LIMITS.MAX_ASSIGNED_UIDS
  );
  const safeName = clampString(params.name, SCHEMA_LIMITS.MAX_NAME_LEN) || 'Staff Member';
  const safeRole = clampString(params.roleLabel, 80) || 'Support';

  if (params.existingId) {
    const path = `teams/${params.teamId}/staffContacts/${params.existingId}`;
    try {
      await updateDoc(doc(db, 'teams', params.teamId, 'staffContacts', params.existingId), {
        assignedUids: safeAssigned,
        name: safeName,
        roleCategory: params.roleCategory,
        roleLabel: safeRole,
        contactInfo: clampString(params.contactInfo, 160),
        notes: clampString(params.notes, 600),
        updatedAt: serverTimestamp(),
      });
      return params.existingId;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  } else {
    const cid = createId('stf');
    const path = `teams/${params.teamId}/staffContacts/${cid}`;
    try {
      await setDoc(doc(db, 'teams', params.teamId, 'staffContacts', cid), {
        id: cid,
        teamId: params.teamId,
        coachId: params.coachId,
        assignedUids: safeAssigned,
        name: safeName,
        roleCategory: params.roleCategory,
        roleLabel: safeRole,
        contactInfo: clampString(params.contactInfo, 160),
        notes: clampString(params.notes, 600),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return cid;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }
}

export async function deleteSupportStaffMember(teamId: string, contactId: string): Promise<void> {
  const path = `teams/${teamId}/staffContacts/${contactId}`;
  try {
    await deleteDoc(doc(db, 'teams', teamId, 'staffContacts', contactId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveSeasonMilestone(params: {
  existingId?: string;
  teamId: string;
  coachId: string;
  assignedUids: string[];
  title: string;
  date: string;
  phaseTag: SeasonPhaseTag;
  category: string;
  notes: string;
}): Promise<string> {
  const safeAssigned = Array.from(new Set(params.assignedUids.filter(Boolean))).slice(
    0,
    SCHEMA_LIMITS.MAX_ASSIGNED_UIDS
  );
  const safeTitle = clampString(params.title, 120) || 'Milestone';
  const safeDate = SCHEMA_LIMITS.DATE_REGEX.test(params.date) ? params.date : todayIso();

  if (params.existingId) {
    const path = `teams/${params.teamId}/seasonMilestones/${params.existingId}`;
    try {
      await updateDoc(doc(db, 'teams', params.teamId, 'seasonMilestones', params.existingId), {
        assignedUids: safeAssigned,
        title: safeTitle,
        date: safeDate,
        phaseTag: params.phaseTag,
        category: clampString(params.category, 60),
        notes: clampString(params.notes, 800),
        updatedAt: serverTimestamp(),
      });
      return params.existingId;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  } else {
    const mid = createId('mls');
    const path = `teams/${params.teamId}/seasonMilestones/${mid}`;
    try {
      await setDoc(doc(db, 'teams', params.teamId, 'seasonMilestones', mid), {
        id: mid,
        teamId: params.teamId,
        coachId: params.coachId,
        assignedUids: safeAssigned,
        title: safeTitle,
        date: safeDate,
        phaseTag: params.phaseTag,
        category: clampString(params.category, 60),
        notes: clampString(params.notes, 800),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return mid;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }
}

export async function deleteSeasonMilestone(teamId: string, milestoneId: string): Promise<void> {
  const path = `teams/${teamId}/seasonMilestones/${milestoneId}`;
  try {
    await deleteDoc(doc(db, 'teams', teamId, 'seasonMilestones', milestoneId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncLinkedAthleteRecords(params: {
  teamId: string;
  athletes: AthleteProfile[];
  sessions: TrainingSession[];
  benchmarks: BenchmarkTest[];
  mesocycles: Mesocycle[];
  trainingSheets?: TrainingSheet[];
  weeklyCalendars?: WeeklyCalendarBlock[];
  athleteDossiers?: AthleteDossier[];
  mobilityProtocols?: MobilityProtocol[];
  staffContacts?: SupportStaffMember[];
  seasonMilestones?: SeasonMilestone[];
}): Promise<void> {
  const linkedByAthleteId = new Map<string, string>();
  const allLinkedUids: string[] = [];

  for (const a of params.athletes) {
    if (a.linkedUid) {
      linkedByAthleteId.set(a.id, a.linkedUid);
      allLinkedUids.push(a.linkedUid);
    }
  }

  const boundedSquadUids = Array.from(new Set(allLinkedUids)).slice(
    0,
    SCHEMA_LIMITS.MAX_ASSIGNED_UIDS
  );

  const batch = writeBatch(db);
  let mutations = 0;

  for (const s of params.sessions) {
    const targetUid = linkedByAthleteId.get(s.athleteId) || '';
    if (targetUid && s.athleteUid !== targetUid) {
      batch.update(doc(db, 'teams', params.teamId, 'sessions', s.id), {
        athleteUid: targetUid,
        updatedAt: serverTimestamp(),
      });
      mutations += 1;
    }
  }

  for (const b of params.benchmarks) {
    const targetUid = linkedByAthleteId.get(b.athleteId) || '';
    if (targetUid && b.athleteUid !== targetUid) {
      batch.update(doc(db, 'teams', params.teamId, 'benchmarks', b.id), {
        athleteUid: targetUid,
        updatedAt: serverTimestamp(),
      });
      mutations += 1;
    }
  }

  for (const m of params.mesocycles) {
    const expectedUids =
      m.targetAthleteId === 'all'
        ? boundedSquadUids
        : linkedByAthleteId.get(m.targetAthleteId)
          ? [linkedByAthleteId.get(m.targetAthleteId)!]
          : [];
    const currentSet = new Set(m.assignedUids);
    const needsUpdate = expectedUids.some((u) => !currentSet.has(u));
    if (needsUpdate) {
      batch.update(doc(db, 'teams', params.teamId, 'mesocycles', m.id), {
        assignedUids: expectedUids,
        targetAthleteUid:
          m.targetAthleteId === 'all' ? '' : linkedByAthleteId.get(m.targetAthleteId) || '',
        updatedAt: serverTimestamp(),
      });
      mutations += 1;
    }
  }

  for (const s of params.trainingSheets || []) {
    const expectedUids =
      s.targetAthleteId === 'all'
        ? boundedSquadUids
        : linkedByAthleteId.get(s.targetAthleteId)
          ? [linkedByAthleteId.get(s.targetAthleteId)!]
          : [];
    const currentSet = new Set(s.assignedUids);
    const needsUpdate = expectedUids.some((u) => !currentSet.has(u));
    if (needsUpdate) {
      batch.update(doc(db, 'teams', params.teamId, 'trainingSheets', s.id), {
        assignedUids: expectedUids,
        targetAthleteUid:
          s.targetAthleteId === 'all' ? '' : linkedByAthleteId.get(s.targetAthleteId) || '',
        updatedAt: serverTimestamp(),
      });
      mutations += 1;
    }
  }

  for (const cal of params.weeklyCalendars || []) {
    const expectedUids =
      cal.targetAthleteId === 'all'
        ? boundedSquadUids
        : linkedByAthleteId.get(cal.targetAthleteId)
          ? [linkedByAthleteId.get(cal.targetAthleteId)!]
          : [];
    const currentSet = new Set(cal.assignedUids);
    const needsUpdate = expectedUids.some((u) => !currentSet.has(u));
    if (needsUpdate) {
      batch.update(doc(db, 'teams', params.teamId, 'weeklyCalendars', cal.id), {
        assignedUids: expectedUids,
        targetAthleteUid:
          cal.targetAthleteId === 'all' ? '' : linkedByAthleteId.get(cal.targetAthleteId) || '',
        updatedAt: serverTimestamp(),
      });
      mutations += 1;
    }
  }

  for (const dos of params.athleteDossiers || []) {
    const targetUid = linkedByAthleteId.get(dos.athleteId) || '';
    if (targetUid && dos.athleteUid !== targetUid) {
      batch.update(doc(db, 'teams', params.teamId, 'athleteDossiers', dos.id), {
        athleteUid: targetUid,
        updatedAt: serverTimestamp(),
      });
      mutations += 1;
    }
  }

  for (const mob of params.mobilityProtocols || []) {
    const expectedUids =
      mob.targetAthleteId === 'all'
        ? boundedSquadUids
        : linkedByAthleteId.get(mob.targetAthleteId)
          ? [linkedByAthleteId.get(mob.targetAthleteId)!]
          : [];
    const currentSet = new Set(mob.assignedUids);
    const needsUpdate = expectedUids.some((u) => !currentSet.has(u));
    if (needsUpdate) {
      batch.update(doc(db, 'teams', params.teamId, 'mobilityProtocols', mob.id), {
        assignedUids: expectedUids,
        targetAthleteUid:
          mob.targetAthleteId === 'all' ? '' : linkedByAthleteId.get(mob.targetAthleteId) || '',
        updatedAt: serverTimestamp(),
      });
      mutations += 1;
    }
  }

  for (const stf of params.staffContacts || []) {
    const currentSet = new Set(stf.assignedUids);
    if (boundedSquadUids.some((u) => !currentSet.has(u))) {
      batch.update(doc(db, 'teams', params.teamId, 'staffContacts', stf.id), {
        assignedUids: boundedSquadUids,
        updatedAt: serverTimestamp(),
      });
      mutations += 1;
    }
  }

  for (const mls of params.seasonMilestones || []) {
    const currentSet = new Set(mls.assignedUids);
    if (boundedSquadUids.some((u) => !currentSet.has(u))) {
      batch.update(doc(db, 'teams', params.teamId, 'seasonMilestones', mls.id), {
        assignedUids: boundedSquadUids,
        updatedAt: serverTimestamp(),
      });
      mutations += 1;
    }
  }

  if (mutations > 0) {
    try {
      await batch.commit();
    } catch (error) {
      console.error('Background athlete UID sync skipped:', error);
    }
  }
}
