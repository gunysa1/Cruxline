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
  type AthleteProfile,
  type BenchmarkTest,
  type BenchmarkType,
  type Discipline,
  type ExerciseOrRouteItem,
  type GradeScale,
  type Invite,
  type Mesocycle,
  type MesocyclePhase,
  type SessionType,
  type TrainingSession,
  type WeekDayPrescription,
} from '../types/climbing';
import { createId, generateInviteCode } from '../utils/climbing';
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

export async function syncLinkedAthleteRecords(params: {
  teamId: string;
  athletes: AthleteProfile[];
  sessions: TrainingSession[];
  benchmarks: BenchmarkTest[];
  mesocycles: Mesocycle[];
}): Promise<void> {
  const linkedByAthleteId = new Map<string, string>();
  const allLinkedUids: string[] = [];

  for (const a of params.athletes) {
    if (a.linkedUid) {
      linkedByAthleteId.set(a.id, a.linkedUid);
      allLinkedUids.push(a.linkedUid);
    }
  }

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
        ? allLinkedUids.slice(0, SCHEMA_LIMITS.MAX_ASSIGNED_UIDS)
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

  if (mutations > 0) {
    try {
      await batch.commit();
    } catch (error) {
      console.error('Background athlete UID sync skipped:', error);
    }
  }
}
