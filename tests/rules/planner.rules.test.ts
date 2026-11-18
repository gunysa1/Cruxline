import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import * as svc from '../../src/planner/plannerService';
import { buildTrainingSessionWrite } from '../../src/firebase/trainingSessionPayload';
import { buildPlannedLog } from '../../src/planner/athleteWeek';
import type { TrainingSession } from '../../src/types/climbing';
import type { CalendarOptIn, PlannedSession } from '../../src/planner/types';
import { optInNeedsAction } from '../../src/calendar/syncEngine';
import { A1, A2, ATH1, ATH2, COACH, TEAM, createEnv, dbAs, seedDocs, seedTeam } from './setup';

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await createEnv();
});

afterAll(async () => {
  await env?.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await seedTeam(env);
});

const coach = () => dbAs(env, COACH);
const ath1 = () => dbAs(env, ATH1);
const ath2 = () => dbAs(env, ATH2);
const p = (sub: string, id: string) => `teams/${TEAM}/${sub}/${id}`;
const stamps = () => ({ createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
const seeded = () => {
  const t = Timestamp.fromDate(new Date('2026-11-01T00:00:00Z'));
  return { createdAt: t, updatedAt: t };
};

// ---------------------------------------------------------------------------
// Document factories (valid by default)
// ---------------------------------------------------------------------------
const blockData = (id = 'blk1') => ({
  id,
  teamId: TEAM,
  coachId: COACH,
  athleteId: A1,
  athleteUid: ATH1,
  assignedUids: [ATH1],
  title: 'Autumn block',
  startDate: '2026-11-15',
  weekCount: 4,
  weekLabels: ['W1', 'W2', 'W3', 'W4'],
  rows: [
    {
      id: 'r1',
      category: 'fingers',
      exercise: 'Max hangs',
      group: 'fingers',
      sessionType: 'Strength',
      targets: ['3 sets', '3 sets', '4 sets', '-'],
      timesPerWeek: [2, 2, 2, 1],
    },
  ],
});

const sessionData = (id = 'ps1', status = 'confirmed', athleteUid = ATH1, athleteId = A1) => ({
  id,
  teamId: TEAM,
  coachId: COACH,
  athleteId,
  athleteUid,
  date: '2026-11-17',
  startTime: '17:00',
  endTime: '19:00',
  place: 'Gym',
  title: 'Fingers + pull',
  sessionType: 'Strength',
  rowIds: ['r1'],
  prescription: 'Max hangs 3x10s',
  gradeRange: '',
  status,
  sync: { state: 'none', eventId: '', error: '', syncedHash: '' },
});

const day = (date: string) => ({ date, isRest: false, context: [] as unknown[] });
const weekData = (id = `${A1}_2026-11-15`) => ({
  id,
  teamId: TEAM,
  coachId: COACH,
  athleteId: A1,
  athleteUid: ATH1,
  assignedUids: [ATH1],
  startDate: '2026-11-15',
  days: ['15', '16', '17', '18', '19', '20', '21'].map((d) => day(`2026-11-${d}`)),
  weeklyGoals: '',
  weeklyCoachNotes: '',
  weeklyStrengthSummary: '',
});

const planningData = (id = A1) => ({
  id,
  teamId: TEAM,
  coachId: COACH,
  athleteId: A1,
  slots: [{ dayIndex: 1, startTime: '17:00', endTime: '19:00', place: 'Gym', label: 'Team practice' }],
  rules: [{ type: 'maxConsecutive', days: 3 }],
  maxGroupsPerSession: 2,
  googleCalendarId: '',
});

const athleteDayData = (date = '2026-11-17', athleteUid = ATH1) => ({
  id: `${A1}_${date}`,
  teamId: TEAM,
  coachId: COACH,
  athleteId: A1,
  athleteUid,
  date,
  goal: 'Stay relaxed',
  summary: '',
  readiness: 4,
  hasPainFlag: false,
  painNote: '',
});

const requestData = (id = 'req1', status = 'pending') => ({
  id,
  teamId: TEAM,
  coachId: COACH,
  athleteId: A1,
  athleteUid: ATH1,
  sessionIds: ['ps1'],
  date: '2026-11-17',
  message: 'Can we move this to Wednesday?',
  proposedDate: '2026-11-18',
  proposedStartTime: '',
  proposedEndTime: '',
  status,
  coachReply: '',
});

const optInData = (state = 'pending') => ({
  id: A1,
  teamId: TEAM,
  coachId: COACH,
  athleteId: A1,
  athleteUid: ATH1,
  enabled: true,
  email: 'ath1@example.com',
  state,
  aclRuleId: '',
  sharedEmail: '',
  error: '',
});

const trainingLog = (id = 'log1') => ({
  id,
  teamId: TEAM,
  coachId: COACH,
  athleteId: A1,
  athleteUid: ATH1,
  authorUid: ATH1,
  date: '2026-11-17',
  sessionType: 'Strength',
  durationMinutes: 120,
  rpe: 7,
  load: 840,
  maxGradeIndex: 0,
  problemsAttempted: 0,
  problemsSent: 0,
  readinessScore: 4,
  exercisesOrRoutes: [],
  coachComments: '',
  athleteFeedback: '',
  plannedSessionId: 'ps1',
});

// ---------------------------------------------------------------------------
// Coach-written collections
// ---------------------------------------------------------------------------
describe('coach-written planner collections', () => {
  const cases: Array<[string, string, () => Record<string, unknown>]> = [
    ['plannerBlocks', 'blk1', () => blockData('blk1')],
    ['plannedSessions', 'ps1', () => sessionData('ps1')],
    ['plannerWeeks', `${A1}_2026-11-15`, () => weekData()],
    ['athletePlanning', A1, () => planningData()],
  ];

  for (const [sub, id, make] of cases) {
    it(`coach creates ${sub}`, async () => {
      await assertSucceeds(setDoc(doc(coach(), p(sub, id)), { ...make(), ...stamps() }));
    });

    it(`athlete ath1 cannot create ${sub}`, async () => {
      await assertFails(setDoc(doc(ath1(), p(sub, id)), { ...make(), coachId: ATH1, ...stamps() }));
      await assertFails(setDoc(doc(ath1(), p(sub, id)), { ...make(), ...stamps() }));
    });

    it(`unverified coach cannot create ${sub}`, async () => {
      await assertFails(setDoc(doc(dbAs(env, COACH, false), p(sub, id)), { ...make(), ...stamps() }));
    });

    it(`coach create of ${sub} requires id == doc id and server timestamps`, async () => {
      await assertFails(setDoc(doc(coach(), p(sub, id)), { ...make(), id: 'other', ...stamps() }));
      await assertFails(setDoc(doc(coach(), p(sub, id)), { ...make(), ...seeded() }));
    });

    it(`coach updates and deletes ${sub}; athlete cannot`, async () => {
      await seedDocs(env, { [p(sub, id)]: { ...make(), ...seeded() } });
      await assertFails(updateDoc(doc(ath1(), p(sub, id)), { updatedAt: serverTimestamp() }));
      await assertFails(deleteDoc(doc(ath1(), p(sub, id))));
      await assertSucceeds(updateDoc(doc(coach(), p(sub, id)), { updatedAt: serverTimestamp() }));
      await assertFails(updateDoc(doc(coach(), p(sub, id)), { coachId: 'coach2', updatedAt: serverTimestamp() }));
      await assertSucceeds(deleteDoc(doc(coach(), p(sub, id))));
    });
  }

  it('plannerWeeks id must be athleteId_startDate', async () => {
    await assertFails(setDoc(doc(coach(), p('plannerWeeks', 'w1')), { ...weekData('w1'), ...stamps() }));
  });

  it('plannerBlocks / plannerWeeks: assigned athlete reads, others cannot', async () => {
    await seedDocs(env, {
      [p('plannerBlocks', 'blk1')]: { ...blockData('blk1'), ...seeded() },
      [p('plannerWeeks', `${A1}_2026-11-15`)]: { ...weekData(), ...seeded() },
    });
    await assertSucceeds(getDoc(doc(ath1(), p('plannerBlocks', 'blk1'))));
    await assertSucceeds(getDoc(doc(ath1(), p('plannerWeeks', `${A1}_2026-11-15`))));
    await assertFails(getDoc(doc(ath2(), p('plannerBlocks', 'blk1'))));
    await assertFails(getDoc(doc(ath2(), p('plannerWeeks', `${A1}_2026-11-15`))));
    await assertSucceeds(getDocs(query(collection(ath1(), `teams/${TEAM}/plannerBlocks`), where('assignedUids', 'array-contains', ATH1))));
    await assertFails(getDocs(collection(ath1(), `teams/${TEAM}/plannerBlocks`)));
    await assertSucceeds(getDocs(collection(coach(), `teams/${TEAM}/plannerBlocks`)));
  });

  it('athletePlanning is coach-only', async () => {
    await seedDocs(env, { [p('athletePlanning', A1)]: { ...planningData(), ...seeded() } });
    await assertFails(getDoc(doc(ath1(), p('athletePlanning', A1))));
    await assertFails(getDocs(collection(ath1(), `teams/${TEAM}/athletePlanning`)));
    await assertSucceeds(getDoc(doc(coach(), p('athletePlanning', A1))));
  });
});

// ---------------------------------------------------------------------------
// Planned sessions: athletes only see their own confirmed sessions
// ---------------------------------------------------------------------------
describe('plannedSessions reads', () => {
  beforeEach(async () => {
    await seedDocs(env, {
      [p('plannedSessions', 'ps1')]: { ...sessionData('ps1', 'confirmed'), ...seeded() },
      [p('plannedSessions', 'ps2')]: { ...sessionData('ps2', 'draft'), ...seeded() },
      [p('plannedSessions', 'ps3')]: { ...sessionData('ps3', 'confirmed', ATH2, A2), ...seeded() },
    });
  });

  it('ath1 gets a confirmed session', async () => {
    await assertSucceeds(getDoc(doc(ath1(), p('plannedSessions', 'ps1'))));
  });

  it('ath1 cannot get a draft session', async () => {
    await assertFails(getDoc(doc(ath1(), p('plannedSessions', 'ps2'))));
  });

  it("ath1 cannot get another athlete's confirmed session", async () => {
    await assertFails(getDoc(doc(ath1(), p('plannedSessions', 'ps3'))));
  });

  it('ath1 lists with athleteUid + status filters', async () => {
    const q = query(
      collection(ath1(), `teams/${TEAM}/plannedSessions`),
      where('athleteUid', '==', ATH1),
      where('status', '==', 'confirmed'),
    );
    await assertSucceeds(getDocs(q));
  });

  it('ath1 list without the status filter fails', async () => {
    const q = query(collection(ath1(), `teams/${TEAM}/plannedSessions`), where('athleteUid', '==', ATH1));
    await assertFails(getDocs(q));
  });

  it('coach lists all sessions', async () => {
    await assertSucceeds(getDocs(collection(coach(), `teams/${TEAM}/plannedSessions`)));
  });

  it('athlete cannot confirm or edit a session', async () => {
    await assertFails(updateDoc(doc(ath1(), p('plannedSessions', 'ps2')), { status: 'confirmed', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(ath1(), p('plannedSessions', 'ps1')), { prescription: 'rest', updatedAt: serverTimestamp() }));
  });

  it("coach cannot move a session to another athlete (athleteId frozen)", async () => {
    await assertFails(updateDoc(doc(coach(), p('plannedSessions', 'ps1')), { athleteId: A2, athleteUid: ATH2, updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(coach(), p('plannedSessions', 'ps1')), { athleteId: A2, updatedAt: serverTimestamp() }));
  });

  it('coach can change only athleteUid (re-link)', async () => {
    await assertSucceeds(updateDoc(doc(coach(), p('plannedSessions', 'ps1')), { athleteUid: 'newUid', updatedAt: serverTimestamp() }));
  });

  it('rejects invalid session status / sync shape', async () => {
    await assertFails(setDoc(doc(coach(), p('plannedSessions', 'ps9')), { ...sessionData('ps9', 'bogus'), ...stamps() }));
    await assertFails(
      setDoc(doc(coach(), p('plannedSessions', 'ps9')), {
        ...sessionData('ps9'),
        sync: { state: 'none', eventId: '', error: '', syncedHash: '', extra: 1 },
        ...stamps(),
      }),
    );
  });
});

// ---------------------------------------------------------------------------
// Athlete days
// ---------------------------------------------------------------------------
describe('athleteDays', () => {
  const id = `${A1}_2026-11-17`;

  it('ath1 writes athleteDays/a1_2026-11-17', async () => {
    await assertSucceeds(setDoc(doc(ath1(), p('athleteDays', id)), { ...athleteDayData(), ...stamps() }));
  });

  it('another athlete ath2 cannot write it', async () => {
    await assertFails(setDoc(doc(ath2(), p('athleteDays', id)), { ...athleteDayData('2026-11-17', ATH2), ...stamps() }));
    await assertFails(setDoc(doc(ath2(), p('athleteDays', id)), { ...athleteDayData(), ...stamps() }));
  });

  it('doc id must match athleteId_date', async () => {
    await assertFails(
      setDoc(doc(ath1(), p('athleteDays', `${A1}_2026-11-18`)), { ...athleteDayData('2026-11-17'), id: `${A1}_2026-11-18`, ...stamps() }),
    );
  });

  it('field limits', async () => {
    const write = (patch: Record<string, unknown>) =>
      setDoc(doc(ath1(), p('athleteDays', id)), { ...athleteDayData(), ...patch, ...stamps() });
    await assertFails(write({ readiness: 6 }));
    await assertFails(write({ readiness: 0 }));
    await assertFails(write({ goal: 'x'.repeat(1001) }));
    await assertFails(write({ summary: 'x'.repeat(1001) }));
    await assertFails(write({ painNote: 'x'.repeat(501) }));
    await assertSucceeds(write({ readiness: null, goal: 'x'.repeat(1000), painNote: 'x'.repeat(500) }));
  });

  it('coach cannot write; coach can read', async () => {
    await assertFails(setDoc(doc(coach(), p('athleteDays', id)), { ...athleteDayData(), ...stamps() }));
    await seedDocs(env, { [p('athleteDays', id)]: { ...athleteDayData(), ...seeded() } });
    await assertFails(updateDoc(doc(coach(), p('athleteDays', id)), { summary: 'x', updatedAt: serverTimestamp() }));
    await assertSucceeds(getDoc(doc(coach(), p('athleteDays', id))));
    await assertSucceeds(getDocs(collection(coach(), `teams/${TEAM}/athleteDays`)));
  });

  it('ath1 updates own fields only; ath2 cannot read', async () => {
    await seedDocs(env, { [p('athleteDays', id)]: { ...athleteDayData(), ...seeded() } });
    await assertSucceeds(updateDoc(doc(ath1(), p('athleteDays', id)), { summary: 'Good', hasPainFlag: true, updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(ath1(), p('athleteDays', id)), { date: '2026-11-18', updatedAt: serverTimestamp() }));
    await assertFails(deleteDoc(doc(ath1(), p('athleteDays', id))));
    await assertSucceeds(getDocs(query(collection(ath1(), `teams/${TEAM}/athleteDays`), where('athleteUid', '==', ATH1))));
    await assertFails(getDocs(collection(ath1(), `teams/${TEAM}/athleteDays`)));
    await assertFails(getDoc(doc(ath2(), p('athleteDays', id))));
  });
});

// ---------------------------------------------------------------------------
// Change requests
// ---------------------------------------------------------------------------
describe('changeRequests', () => {
  const path = p('changeRequests', 'req1');

  it('ath1 creates a pending request', async () => {
    await assertSucceeds(setDoc(doc(ath1(), path), { ...requestData(), ...stamps() }));
  });

  it("ath1 cannot create with status 'approved' or a coach reply", async () => {
    await assertFails(setDoc(doc(ath1(), path), { ...requestData('req1', 'approved'), ...stamps() }));
    await assertFails(setDoc(doc(ath1(), path), { ...requestData(), coachReply: 'ok', ...stamps() }));
  });

  it('ath2 cannot create a request for athlete a1; coach cannot create', async () => {
    await assertFails(setDoc(doc(ath2(), path), { ...requestData(), athleteUid: ATH2, ...stamps() }));
    await assertFails(setDoc(doc(coach(), path), { ...requestData(), ...stamps() }));
  });

  describe('with a pending request', () => {
    beforeEach(async () => {
      await seedDocs(env, { [path]: { ...requestData(), ...seeded() } });
    });

    it('ath1 withdraws', async () => {
      await assertSucceeds(updateDoc(doc(ath1(), path), { status: 'withdrawn', updatedAt: serverTimestamp() }));
    });

    it("ath1 cannot set 'approved' or edit other fields", async () => {
      await assertFails(updateDoc(doc(ath1(), path), { status: 'approved', updatedAt: serverTimestamp() }));
      await assertFails(updateDoc(doc(ath1(), path), { status: 'withdrawn', message: 'changed', updatedAt: serverTimestamp() }));
    });

    it('coach approves with reply', async () => {
      await assertSucceeds(updateDoc(doc(coach(), path), { status: 'approved', coachReply: 'Done', updatedAt: serverTimestamp() }));
    });

    it('coach cannot edit message or withdraw', async () => {
      await assertFails(updateDoc(doc(coach(), path), { message: 'changed', updatedAt: serverTimestamp() }));
      await assertFails(updateDoc(doc(coach(), path), { status: 'approved', message: 'changed', updatedAt: serverTimestamp() }));
      await assertFails(updateDoc(doc(coach(), path), { status: 'withdrawn', updatedAt: serverTimestamp() }));
    });

    it('nobody but admin deletes', async () => {
      await assertFails(deleteDoc(doc(ath1(), path)));
      await assertFails(deleteDoc(doc(coach(), path)));
    });

    it('reads: owner and coach yes, ath2 no', async () => {
      await assertSucceeds(getDoc(doc(ath1(), path)));
      await assertSucceeds(getDoc(doc(coach(), path)));
      await assertFails(getDoc(doc(ath2(), path)));
      await assertSucceeds(getDocs(query(collection(ath1(), `teams/${TEAM}/changeRequests`), where('athleteUid', '==', ATH1))));
      await assertFails(getDocs(collection(ath1(), `teams/${TEAM}/changeRequests`)));
    });
  });

  it('a decided request cannot be re-decided or withdrawn', async () => {
    await seedDocs(env, { [path]: { ...requestData('req1', 'rejected'), ...seeded() } });
    await assertFails(updateDoc(doc(coach(), path), { status: 'approved', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(ath1(), path), { status: 'withdrawn', updatedAt: serverTimestamp() }));
  });
});

// ---------------------------------------------------------------------------
// Calendar opt-ins
// ---------------------------------------------------------------------------
describe('calendarOptIns', () => {
  const path = p('calendarOptIns', A1);

  it('ath1 creates a pending opt-in; not with a coach-owned state', async () => {
    await assertFails(setDoc(doc(ath1(), path), { ...optInData('shared'), ...stamps() }));
    await assertFails(setDoc(doc(ath1(), path), { ...optInData(), email: 'not-an-email', ...stamps() }));
    await assertFails(setDoc(doc(ath2(), path), { ...optInData(), athleteUid: ATH2, ...stamps() }));
    await assertFails(setDoc(doc(ath1(), path), { ...optInData(), sharedEmail: 'ath1@example.com', ...stamps() }));
    const { sharedEmail: _omit, ...withoutSharedEmail } = optInData();
    await assertFails(setDoc(doc(ath1(), path), { ...withoutSharedEmail, ...stamps() }));
    await assertSucceeds(setDoc(doc(ath1(), path), { ...optInData(), ...stamps() }));
  });

  describe('with an existing opt-in', () => {
    beforeEach(async () => {
      await seedDocs(env, { [path]: { ...optInData(), ...seeded() } });
    });

    it('ath1 updates opt-in email', async () => {
      await assertSucceeds(updateDoc(doc(ath1(), path), { email: 'new@example.com', updatedAt: serverTimestamp() }));
    });

    it('ath1 cannot use an invalid or over-long email', async () => {
      await assertFails(updateDoc(doc(ath1(), path), { email: 'a b@example.com', updatedAt: serverTimestamp() }));
      await assertFails(updateDoc(doc(ath1(), path), { email: `${'x'.repeat(250)}@e.co`, updatedAt: serverTimestamp() }));
    });

    it("ath1 cannot set state 'shared'", async () => {
      await assertFails(updateDoc(doc(ath1(), path), { state: 'shared', updatedAt: serverTimestamp() }));
    });

    it('coach sets state / aclRuleId', async () => {
      await assertSucceeds(updateDoc(doc(coach(), path), { state: 'shared', aclRuleId: 'user:ath1@example.com', updatedAt: serverTimestamp() }));
    });

    it('ath1 cannot write sharedEmail or aclRuleId', async () => {
      await assertFails(updateDoc(doc(ath1(), path), { sharedEmail: 'ath1@example.com', updatedAt: serverTimestamp() }));
      await assertFails(updateDoc(doc(ath1(), path), { email: 'n@example.com', sharedEmail: 'n@example.com', updatedAt: serverTimestamp() }));
      await assertFails(updateDoc(doc(ath1(), path), { aclRuleId: 'x', updatedAt: serverTimestamp() }));
    });

    it('coach records a share: state + aclRuleId + sharedEmail + error', async () => {
      await assertSucceeds(
        updateDoc(doc(coach(), path), {
          state: 'shared',
          aclRuleId: 'user:ath1@example.com',
          sharedEmail: 'ath1@example.com',
          error: '',
          updatedAt: serverTimestamp(),
        }),
      );
      await assertFails(updateDoc(doc(coach(), path), { sharedEmail: 'x'.repeat(255), updatedAt: serverTimestamp() }));
      await assertFails(updateDoc(doc(coach(), path), { sharedEmail: 5, updatedAt: serverTimestamp() }));
    });

    it('coach cannot change email', async () => {
      await assertFails(updateDoc(doc(coach(), path), { email: 'evil@example.com', updatedAt: serverTimestamp() }));
    });

    it('reads: owner and coach yes, ath2 no', async () => {
      await assertSucceeds(getDoc(doc(ath1(), path)));
      await assertSucceeds(getDoc(doc(coach(), path)));
      await assertFails(getDoc(doc(ath2(), path)));
      await assertFails(getDocs(collection(ath1(), `teams/${TEAM}/calendarOptIns`)));
    });

    it('coach lists all opt-ins of the team by coachId (useCoachOptIns)', async () => {
      await assertSucceeds(getDocs(query(collection(coach(), `teams/${TEAM}/calendarOptIns`), where('coachId', '==', COACH))));
    });
  });
});

// ---------------------------------------------------------------------------
// Training session logs linked to planned sessions
// ---------------------------------------------------------------------------
describe('sessions.plannedSessionId', () => {
  it('ath1 logs a session with plannedSessionId', async () => {
    await assertSucceeds(setDoc(doc(ath1(), p('sessions', 'log1')), { ...trainingLog(), ...stamps() }));
  });

  it('plannedSessionId stays optional', async () => {
    const { plannedSessionId: _omit, ...rest } = trainingLog('log2');
    await assertSucceeds(setDoc(doc(ath1(), p('sessions', 'log2')), { ...rest, ...stamps() }));
  });

  it('the real saveTrainingSession payload (athlete, plannedSessionId) passes create and edit', async () => {
    const planned = { ...sessionData('ps1'), ...seeded() } as unknown as PlannedSession;
    const athlete = { id: A1, coachId: COACH, linkedUid: ATH1 };
    const built = buildPlannedLog({ teamId: TEAM, athlete, uid: ATH1, session: planned, day: null, rpe: 7, minutes: '' });
    if (!built.ok) throw new Error('expected params');
    const created = buildTrainingSessionWrite(built.params);
    expect(created.mode).toBe('create');
    await assertSucceeds(setDoc(doc(ath1(), p('sessions', created.id)), created.payload));
    const stored = (await getDoc(doc(coach(), p('sessions', created.id)))).data() as TrainingSession;
    expect(stored).toMatchObject({ plannedSessionId: 'ps1', durationMinutes: 120, rpe: 7, load: 840, readinessScore: 3 });

    const edit = buildPlannedLog({ teamId: TEAM, athlete, uid: ATH1, session: planned, day: null, rpe: 5, minutes: '', existing: stored });
    if (!edit.ok) throw new Error('expected params');
    const updated = buildTrainingSessionWrite(edit.params);
    expect(updated.mode).toBe('update');
    await assertSucceeds(updateDoc(doc(ath1(), p('sessions', created.id)), updated.payload));
    expect((await getDoc(doc(coach(), p('sessions', created.id)))).data()).toMatchObject({ plannedSessionId: 'ps1', rpe: 5, load: 600 });

    // plannedSessionId is frozen after create.
    await assertFails(updateDoc(doc(ath1(), p('sessions', created.id)), { plannedSessionId: 'ps9', updatedAt: serverTimestamp() }));
  });

  it('plannedSessionId must be a string <= 128', async () => {
    await assertFails(setDoc(doc(ath1(), p('sessions', 'log3')), { ...trainingLog('log3'), plannedSessionId: 'x'.repeat(129), ...stamps() }));
    await assertFails(setDoc(doc(ath1(), p('sessions', 'log3')), { ...trainingLog('log3'), plannedSessionId: 5, ...stamps() }));
  });
});

// ---------------------------------------------------------------------------
// plannerService against the emulator (payloads must pass the rules)
// ---------------------------------------------------------------------------
describe('plannerService', () => {
  const SUN = '2026-11-15';
  const getData = async (path: string) => (await getDoc(doc(coach(), path))).data();
  const draft = (date: string) => ({
    date,
    startTime: '17:00',
    endTime: '19:00',
    place: 'Gym',
    title: 'Fingers',
    sessionType: 'Strength' as const,
    rowIds: ['r1'],
    prescription: 'Max hangs',
  });

  describe('as coach', () => {
    beforeEach(() => svc.setPlannerDb(coach()));

    it('saveBlock creates then updates (createdAt preserved)', async () => {
      const b = blockData();
      const { id: _id, teamId: _t, coachId: _c, ...input } = b;
      const id = await svc.saveBlock(TEAM, COACH, input as never);
      const first = await getData(p('plannerBlocks', id));
      expect(first?.weekLabels).toHaveLength(4);
      await svc.saveBlock(TEAM, COACH, { ...(input as object), id, title: 'Renamed' } as never);
      const second = await getData(p('plannerBlocks', id));
      expect(second?.title).toBe('Renamed');
      expect(second?.createdAt.isEqual(first?.createdAt)).toBe(true);
    });

    it('copyBlock writes a valid block for another athlete', async () => {
      const src = { ...blockData(), createdAt: undefined } as never;
      const id = await svc.copyBlock(TEAM, COACH, src, { id: A2, linkedUid: ATH2 } as never, '2026-12-06');
      const d = await getData(p('plannerBlocks', id));
      expect(d?.athleteId).toBe(A2);
      expect(d?.assignedUids).toEqual([ATH2]);
    });

    it('savePlannedSession: confirmed -> pending; synced edit re-pends; untouched stays synced', async () => {
      const id = await svc.savePlannedSession(TEAM, COACH, { athleteId: A1, athleteUid: ATH1, date: '2026-11-17', status: 'confirmed', title: 'T' });
      expect((await getData(p('plannedSessions', id)))?.sync.state).toBe('pending');
      await updateDoc(doc(coach(), p('plannedSessions', id)), {
        sync: { state: 'synced', eventId: 'ev1', error: '', syncedHash: 'h' },
        updatedAt: serverTimestamp(),
      });
      await svc.savePlannedSession(TEAM, COACH, { id, athleteId: A1, athleteUid: ATH1, date: '2026-11-17', rowIds: ['r2'] });
      expect((await getData(p('plannedSessions', id)))?.sync.state).toBe('synced');
      await svc.savePlannedSession(TEAM, COACH, { id, athleteId: A1, athleteUid: ATH1, date: '2026-11-18' });
      const after = await getData(p('plannedSessions', id));
      expect(after?.sync).toMatchObject({ state: 'pending', eventId: 'ev1' });
    });

    it('deletePlannedSession: no eventId removes doc (any status); eventId leaves tombstone', async () => {
      const draftId = await svc.savePlannedSession(TEAM, COACH, { athleteId: A1, athleteUid: ATH1, date: '2026-11-17' });
      const dSnap = (await getDoc(doc(coach(), p('plannedSessions', draftId)))).data() as PlannedSession;
      await svc.deletePlannedSession(TEAM, dSnap);
      expect((await getDoc(doc(coach(), p('plannedSessions', draftId)))).exists()).toBe(false);

      // Confirmed but never synced (pending, no event yet): hard delete.
      const confId = await svc.savePlannedSession(TEAM, COACH, { athleteId: A1, athleteUid: ATH1, date: '2026-11-17', status: 'confirmed' });
      const cSnap = (await getDoc(doc(coach(), p('plannedSessions', confId)))).data() as PlannedSession;
      expect(cSnap.sync.state).toBe('pending');
      await svc.deletePlannedSession(TEAM, cSnap);
      expect((await getDoc(doc(coach(), p('plannedSessions', confId)))).exists()).toBe(false);

      await seedDocs(env, {
        [p('plannedSessions', 'ps9')]: {
          ...sessionData('ps9'),
          sync: { state: 'synced', eventId: 'ev9', error: '', syncedHash: 'h' },
          ...seeded(),
        },
      });
      const sSnap = (await getDoc(doc(coach(), p('plannedSessions', 'ps9')))).data() as PlannedSession;
      await svc.deletePlannedSession(TEAM, sSnap);
      const after = await getData(p('plannedSessions', 'ps9'));
      expect(after?.status).toBe('deleted');
      expect(after?.sync).toMatchObject({ state: 'pending', eventId: 'ev9' });

      // A draft that still carries an eventId is tombstoned too (status does not matter).
      await seedDocs(env, {
        [p('plannedSessions', 'ps8')]: {
          ...sessionData('ps8', 'draft'),
          sync: { state: 'synced', eventId: 'ev8', error: '', syncedHash: 'h' },
          ...seeded(),
        },
      });
      const d8 = (await getDoc(doc(coach(), p('plannedSessions', 'ps8')))).data() as PlannedSession;
      await svc.deletePlannedSession(TEAM, d8);
      expect((await getData(p('plannedSessions', 'ps8')))?.status).toBe('deleted');
    });

    it('replaceDrafts swaps only the target week drafts; confirmDrafts confirms', async () => {
      await seedDocs(env, {
        [p('plannedSessions', 'old1')]: { ...sessionData('old1', 'draft'), date: '2026-11-16', ...seeded() },
        [p('plannedSessions', 'other')]: { ...sessionData('other', 'draft'), date: '2026-11-24', ...seeded() },
        [p('plannedSessions', 'conf')]: { ...sessionData('conf', 'confirmed'), date: '2026-11-17', ...seeded() },
      });
      await svc.replaceDrafts(TEAM, COACH, A1, SUN, [draft('2026-11-16'), draft('2026-11-18')]);
      const snap = await getDocs(query(collection(coach(), `teams/${TEAM}/plannedSessions`), where('athleteId', '==', A1)));
      const rows = snap.docs.map((d) => d.data());
      expect(rows.find((r) => r.id === 'old1')).toBeUndefined();
      expect(rows.find((r) => r.id === 'other')).toBeDefined();
      expect(rows.find((r) => r.id === 'conf')).toBeDefined();
      const fresh = rows.filter((r) => r.status === 'draft' && r.id !== 'other');
      expect(fresh).toHaveLength(2);
      expect(fresh[0].athleteUid).toBe(ATH1);
      await svc.confirmDrafts(TEAM, A1, fresh.map((r) => r.id));
      const after = await Promise.all(fresh.map((r) => getData(p('plannedSessions', r.id))));
      for (const r of after) expect(r).toMatchObject({ status: 'confirmed', sync: { state: 'pending' } });
    });

    it('saveWeek, savePlanning create then update', async () => {
      const w = weekData();
      await svc.saveWeek(TEAM, COACH, w as never);
      await svc.saveWeek(TEAM, COACH, { ...w, weeklyGoals: 'g' } as never);
      expect((await getData(p('plannerWeeks', w.id)))?.weeklyGoals).toBe('g');
      await svc.savePlanning(TEAM, COACH, planningData() as never);
      await svc.savePlanning(TEAM, COACH, { ...planningData(), maxGroupsPerSession: 3 } as never);
      expect((await getData(p('athletePlanning', A1)))?.maxGroupsPerSession).toBe(3);
    });

    it('updateSessionSync writes only the sync map; coach edits made meanwhile survive', async () => {
      await seedDocs(env, { [p('plannedSessions', 'ps1')]: { ...sessionData('ps1'), ...seeded() } });
      const stale = (await getDoc(doc(coach(), p('plannedSessions', 'ps1')))).data() as PlannedSession;
      // Coach moves the session while the Google call is in flight.
      await svc.savePlannedSession(TEAM, COACH, { id: 'ps1', athleteId: A1, athleteUid: ATH1, date: '2026-11-19', title: 'Moved' });
      const sync = { state: 'synced' as const, eventId: 'ev1', error: '', syncedHash: svc.syncHash(stale) };
      expect(await svc.updateSessionSync(TEAM, 'ps1', sync)).toBe(true);
      const after = await getData(p('plannedSessions', 'ps1'));
      expect(after).toMatchObject({ date: '2026-11-19', title: 'Moved', sync });
      // The stale hash no longer matches, so the move is pushed next run.
      expect(svc.syncHash(after as PlannedSession)).not.toBe(sync.syncedHash);
      expect(await svc.updateSessionSync(TEAM, 'missing', sync)).toBe(false);
    });

    it('updateSessionSync: athlete cannot write sync state', async () => {
      await seedDocs(env, { [p('plannedSessions', 'ps1')]: { ...sessionData('ps1'), ...seeded() } });
      svc.setPlannerDb(ath1());
      await expect(
        svc.updateSessionSync(TEAM, 'ps1', { state: 'synced', eventId: 'x', error: '', syncedHash: '' }),
      ).rejects.toThrow();
      svc.setPlannerDb(coach());
    });

    it('removePlannedSession hard-deletes a tombstone', async () => {
      await seedDocs(env, { [p('plannedSessions', 'ps1')]: { ...sessionData('ps1', 'deleted'), ...seeded() } });
      await svc.removePlannedSession(TEAM, 'ps1');
      expect((await getDoc(doc(coach(), p('plannedSessions', 'ps1')))).exists()).toBe(false);
    });

    it('deletePlannedSession re-reads the doc: a stale snapshot without eventId still tombstones', async () => {
      await seedDocs(env, {
        [p('plannedSessions', 'ps1')]: {
          ...sessionData('ps1'),
          sync: { state: 'synced', eventId: 'ev1', error: '', syncedHash: 'h' },
          ...seeded(),
        },
      });
      const staleSnapshot = { ...(sessionData('ps1') as unknown as PlannedSession) };
      await svc.deletePlannedSession(TEAM, staleSnapshot);
      expect(await getData(p('plannedSessions', 'ps1'))).toMatchObject({ status: 'deleted', sync: { eventId: 'ev1' } });
    });

    it('setPlanningCalendarId creates a default doc, then only touches googleCalendarId', async () => {
      expect(await svc.setPlanningCalendarId(TEAM, COACH, A1, 'cal1')).toBe('cal1');
      const created = await getData(p('athletePlanning', A1));
      expect(created).toMatchObject({ googleCalendarId: 'cal1', maxGroupsPerSession: 2, slots: [] });

      await env.clearFirestore();
      await seedTeam(env);
      await seedDocs(env, { [p('athletePlanning', A1)]: { ...planningData(), maxGroupsPerSession: 4, ...seeded() } });
      expect(await svc.setPlanningCalendarId(TEAM, COACH, A1, 'cal2')).toBe('cal2');
      const updated = await getData(p('athletePlanning', A1));
      expect(updated).toMatchObject({ googleCalendarId: 'cal2', maxGroupsPerSession: 4, slots: planningData().slots });
      // An id already stored wins (no overwrite).
      expect(await svc.setPlanningCalendarId(TEAM, COACH, A1, 'cal3')).toBe('cal2');
      expect((await getData(p('athletePlanning', A1)))?.googleCalendarId).toBe('cal2');
    });

    it('decideChangeRequest approves a pending request', async () => {
      await seedDocs(env, { [p('changeRequests', 'req1')]: { ...requestData('req1'), ...seeded() } });
      await svc.decideChangeRequest(TEAM, 'req1', 'approved', 'ok');
      expect(await getData(p('changeRequests', 'req1'))).toMatchObject({ status: 'approved', coachReply: 'ok' });
    });

    it('getPlanning fetches one athlete planning doc by id', async () => {
      expect(await svc.getPlanning(TEAM, A1)).toBeNull();
      await svc.savePlanning(TEAM, COACH, { ...planningData(), googleCalendarId: 'calA' } as never);
      expect((await svc.getPlanning(TEAM, A1))?.googleCalendarId).toBe('calA');
    });

    it('recordOptInShare writes only the coach-owned outcome fields', async () => {
      await seedDocs(env, { [p('calendarOptIns', A1)]: { ...optInData(), ...seeded() } });
      await svc.recordOptInShare(TEAM, {
        ...optInData(),
        enabled: false, // athlete-owned: must not be written by the coach path
        email: 'evil@example.com',
        state: 'shared',
        aclRuleId: 'user:ath1@example.com',
        sharedEmail: 'ath1@example.com',
      } as never);
      expect(await getData(p('calendarOptIns', A1))).toMatchObject({
        enabled: true,
        email: 'ath1@example.com',
        state: 'shared',
        aclRuleId: 'user:ath1@example.com',
        sharedEmail: 'ath1@example.com',
        error: '',
      });
    });

    it('deleteBlock removes the block', async () => {
      await seedDocs(env, { [p('plannerBlocks', 'blk1')]: { ...blockData(), ...seeded() } });
      await svc.deleteBlock(TEAM, 'blk1');
      expect((await getDoc(doc(coach(), p('plannerBlocks', 'blk1')))).exists()).toBe(false);
    });
  });

  describe('as athlete', () => {
    beforeEach(() => svc.setPlannerDb(ath1()));

    it('saveAthleteDay creates then updates', async () => {
      const d = athleteDayData() as never;
      await svc.saveAthleteDay(TEAM, d);
      await svc.saveAthleteDay(TEAM, { ...(d as object), goal: 'Calm', hasPainFlag: true, painNote: 'finger' } as never);
      expect(await getData(p('athleteDays', `${A1}_2026-11-17`))).toMatchObject({ goal: 'Calm', hasPainFlag: true });
    });

    it('create + withdraw change request', async () => {
      const id = await svc.createChangeRequest(TEAM, {
        coachId: COACH, athleteId: A1, athleteUid: ATH1, sessionIds: ['ps1'], date: '2026-11-17', message: 'move?', proposedDate: '2026-11-18',
      });
      await svc.withdrawChangeRequest(TEAM, id);
      expect((await getData(p('changeRequests', id)))?.status).toBe('withdrawn');
    });

    it('saveOptIn creates, updates, and rejects bad emails', async () => {
      const o = { id: A1, teamId: TEAM, coachId: COACH, athleteId: A1, athleteUid: ATH1, enabled: true, email: 'a@example.com', state: 'pending', aclRuleId: '', error: '' };
      await svc.saveOptIn(TEAM, o as never);
      await svc.saveOptIn(TEAM, { ...o, enabled: false, email: 'b@example.com' } as never);
      expect(await getData(p('calendarOptIns', A1))).toMatchObject({ enabled: false, email: 'b@example.com', sharedEmail: '' });
      await expect(svc.saveOptIn(TEAM, { ...o, email: 'nope' } as never)).rejects.toThrow();
    });
  });
});

// ---------------------------------------------------------------------------
// Re-link: the athlete profile a1 moves from an old account to ATH1
// ---------------------------------------------------------------------------
describe('re-link re-point', () => {
  const OLD = 'athOld';
  const old = () => dbAs(env, OLD);
  const dayPath = p('athleteDays', `${A1}_2026-11-17`);
  const reqPath = p('changeRequests', 'req1');
  const optPath = p('calendarOptIns', A1);
  const repoint = (db: ReturnType<typeof coach>, path: string, uid: string, extra: Record<string, unknown> = {}) =>
    updateDoc(doc(db, path), { athleteUid: uid, ...extra, updatedAt: serverTimestamp() });

  beforeEach(async () => {
    // Docs written while a1 was linked to OLD; the profile is now linked to ATH1.
    await seedDocs(env, {
      [dayPath]: { ...athleteDayData('2026-11-17', OLD), ...seeded() },
      [reqPath]: { ...requestData('req1', 'approved'), athleteUid: OLD, ...seeded() },
      [optPath]: { ...optInData('shared'), athleteUid: OLD, aclRuleId: 'rule1', sharedEmail: 'ath1@example.com', ...seeded() },
    });
  });

  const OPT_OFF = { enabled: false };
  for (const [name, path, base] of [
    ['athleteDays', dayPath, {}],
    ['changeRequests', reqPath, {}],
    ['calendarOptIns', optPath, OPT_OFF],
  ] as const) {
    it(`${name}: coach re-points athleteUid to the current linkedUid`, async () => {
      await assertSucceeds(repoint(coach(), path, ATH1, base));
    });
    it(`${name}: coach cannot re-point to any other uid`, async () => {
      await assertFails(repoint(coach(), path, ATH2, base));
      await assertFails(repoint(coach(), path, 'someoneElse', base));
    });
    it(`${name}: re-point branch cannot change any other field`, async () => {
      await assertFails(repoint(coach(), path, ATH1, { ...base, athleteId: A2 }));
      await assertFails(repoint(coach(), path, ATH1, { ...base, coachId: 'coach2' }));
      await assertFails(repoint(coach(), path, ATH1, { ...base, createdAt: serverTimestamp() }));
    });
    it(`${name}: athletes cannot use the re-point branch`, async () => {
      await assertFails(repoint(ath1(), path, ATH1, base));
      await assertFails(repoint(old(), path, ATH1, base));
    });
  }

  it('calendarOptIns: the re-point must switch sharing off and keep the share fields', async () => {
    // Keeping the old account's share on is denied.
    await assertFails(repoint(coach(), optPath, ATH1));
    await assertFails(repoint(coach(), optPath, ATH1, { enabled: true }));
    // Share fields stay for the sync to clean up; the coach cannot touch them here.
    await assertFails(repoint(coach(), optPath, ATH1, { ...OPT_OFF, email: 'new@example.com' }));
    await assertFails(repoint(coach(), optPath, ATH1, { ...OPT_OFF, aclRuleId: '' }));
    await assertFails(repoint(coach(), optPath, ATH1, { ...OPT_OFF, sharedEmail: '' }));
    await assertFails(repoint(coach(), optPath, ATH1, { ...OPT_OFF, state: 'pending' }));
    // Other athlete-owned docs still cannot be given an "enabled" field via the re-point.
    await assertFails(repoint(coach(), dayPath, ATH1, OPT_OFF));
  });

  it('re-point branch rejects athlete-owned field changes', async () => {
    await assertFails(repoint(coach(), dayPath, ATH1, { goal: 'coach wrote this' }));
    await assertFails(repoint(coach(), reqPath, ATH1, { message: 'edited' }));
    await assertFails(repoint(coach(), reqPath, ATH1, { status: 'rejected' }));
    await assertFails(repoint(coach(), optPath, ATH1, { enabled: true }));
  });

  it('an unrelated other team coach cannot re-point', async () => {
    await assertFails(repoint(dbAs(env, 'coach2'), dayPath, ATH1));
  });

  it('after the re-point the new uid edits its day / opt-in and the old uid cannot', async () => {
    // Before: the new account cannot edit (immutable athleteUid), the old one is no longer linked.
    await assertFails(updateDoc(doc(ath1(), dayPath), { summary: 'x', updatedAt: serverTimestamp() }));
    await repoint(coach(), dayPath, ATH1);
    await repoint(coach(), optPath, ATH1, OPT_OFF);
    await assertSucceeds(updateDoc(doc(ath1(), dayPath), { summary: 'Good', updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(ath1(), optPath), { enabled: true, email: 'new@example.com', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(old(), dayPath), { summary: 'old', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(old(), optPath), { enabled: true, updatedAt: serverTimestamp() }));
    await assertFails(getDoc(doc(old(), dayPath)));
    await assertSucceeds(getDoc(doc(ath1(), dayPath)));
  });

  describe('plannerService', () => {
    beforeEach(() => {
      svc.resetPlannerRelinkMemo();
      svc.setPlannerDb(coach());
    });

    it('syncLinkedPlannerRecords re-points every planner collection of the athlete (coach)', async () => {
      await seedDocs(env, {
        [p('plannerBlocks', 'blk1')]: { ...blockData(), athleteUid: OLD, assignedUids: [OLD], ...seeded() },
        [p('plannerWeeks', `${A1}_2026-11-15`)]: { ...weekData(), athleteUid: OLD, assignedUids: [OLD], ...seeded() },
        [p('plannedSessions', 'ps1')]: { ...sessionData('ps1', 'confirmed', OLD), ...seeded() },
        [p('plannedSessions', 'ps2')]: { ...sessionData('ps2', 'draft', OLD), ...seeded() },
        [p('plannedSessions', 'ps3')]: { ...sessionData('ps3', 'deleted', OLD), ...seeded() },
        [p('plannedSessions', 'other')]: { ...sessionData('other', 'confirmed', ATH2, A2), ...seeded() },
      });
      const n = await svc.syncLinkedPlannerRecords(TEAM, [
        { id: A1, linkedUid: ATH1 },
        { id: A2, linkedUid: ATH2 },
      ]);
      expect(n).toBe(8);
      const get = async (path: string) => (await getDoc(doc(coach(), path))).data();
      expect(await get(p('plannerBlocks', 'blk1'))).toMatchObject({ athleteUid: ATH1, assignedUids: [ATH1] });
      expect(await get(p('plannerWeeks', `${A1}_2026-11-15`))).toMatchObject({ athleteUid: ATH1, assignedUids: [ATH1] });
      for (const id of ['ps1', 'ps2', 'ps3']) expect((await get(p('plannedSessions', id)))?.athleteUid).toBe(ATH1);
      expect((await get(p('plannedSessions', 'other')))?.athleteUid).toBe(ATH2);
      expect(await get(dayPath)).toMatchObject({ athleteUid: ATH1, goal: 'Stay relaxed' });
      expect(await get(reqPath)).toMatchObject({ athleteUid: ATH1, status: 'approved' });
      // Sharing is switched off; aclRuleId is kept so the next coach sync removes the old share.
      const opt = (await get(optPath)) as CalendarOptIn;
      expect(opt).toMatchObject({ athleteUid: ATH1, enabled: false, aclRuleId: 'rule1', sharedEmail: 'ath1@example.com' });
      expect(optInNeedsAction(opt)).toBe(true);
      // New account reads its plan; the old one lost access.
      await assertSucceeds(getDoc(doc(ath1(), p('plannerBlocks', 'blk1'))));
      await assertSucceeds(getDoc(doc(ath1(), p('plannedSessions', 'ps1'))));
      await assertFails(getDoc(doc(old(), p('plannerBlocks', 'blk1'))));
      await assertFails(getDoc(doc(old(), p('plannedSessions', 'ps1'))));
      // Same signature again: no work.
      expect(await svc.syncLinkedPlannerRecords(TEAM, [{ id: A1, linkedUid: ATH1 }, { id: A2, linkedUid: ATH2 }])).toBe(0);
    });

    it('syncLinkedPlannerRecords leaves unlinked athletes alone', async () => {
      expect(await svc.syncLinkedPlannerRecords(TEAM, [{ id: A1, linkedUid: '' }])).toBe(0);
      expect((await getDoc(doc(coach(), dayPath))).data()?.athleteUid).toBe(OLD);
    });

    it('confirmDrafts takes athleteUid from the current link, not the draft', async () => {
      await seedDocs(env, { [p('plannedSessions', 'd1')]: { ...sessionData('d1', 'draft', OLD), ...seeded() } });
      await svc.confirmDrafts(TEAM, A1, ['d1']);
      expect((await getDoc(doc(coach(), p('plannedSessions', 'd1')))).data()).toMatchObject({
        athleteUid: ATH1,
        status: 'confirmed',
        sync: { state: 'pending' },
      });
    });
  });
});

describe('calendar sync coach-wide queue', () => {
  it('coach lists every pending/error session by coachId + sync.state (useCoachUnsyncedSessions); athletes cannot', async () => {
    await seedDocs(env, {
      [p('plannedSessions', 'pa')]: { ...sessionData('pa'), date: '2027-02-01', sync: { state: 'pending', eventId: '', error: '', syncedHash: '' }, ...seeded() },
      [p('plannedSessions', 'pb')]: { ...sessionData('pb', 'deleted', ATH2, A2), sync: { state: 'error', eventId: 'e', error: 'x', syncedHash: '' }, ...seeded() },
      [p('plannedSessions', 'pc')]: { ...sessionData('pc'), sync: { state: 'synced', eventId: 'e', error: '', syncedHash: 'h' }, ...seeded() },
    });
    const q = (db: ReturnType<typeof coach>) =>
      query(collection(db, `teams/${TEAM}/plannedSessions`), where('coachId', '==', COACH), where('sync.state', 'in', ['pending', 'error']));
    const snap = await assertSucceeds(getDocs(q(coach())));
    expect(snap.docs.map((d) => d.id).sort()).toEqual(['pa', 'pb']);
    await assertFails(getDocs(q(ath1())));
  });

  it('clearPlanningCalendarId clears only the calendar that is gone', async () => {
    svc.setPlannerDb(coach());
    await seedDocs(env, { [p('athletePlanning', A1)]: { ...planningData(), googleCalendarId: 'calNew', ...seeded() } });
    await svc.clearPlanningCalendarId(TEAM, A1, 'calOld');
    expect((await getDoc(doc(coach(), p('athletePlanning', A1)))).data()?.googleCalendarId).toBe('calNew');
    await svc.clearPlanningCalendarId(TEAM, A1, 'calNew');
    expect((await getDoc(doc(coach(), p('athletePlanning', A1)))).data()?.googleCalendarId).toBe('');
    // Next attempt stores a fresh calendar.
    expect(await svc.setPlanningCalendarId(TEAM, COACH, A1, 'calRecreated')).toBe('calRecreated');
  });

  it('resetCalendarLinks (Disconnect) forgets the old account: calendars, events, tombstones, shares', async () => {
    svc.setPlannerDb(coach());
    const synced = { state: 'synced', eventId: 'evt1', error: '', syncedHash: 'h1' };
    await seedDocs(env, {
      [p('athletePlanning', A1)]: { ...planningData(), googleCalendarId: 'calOld', ...seeded() },
      [p('plannedSessions', 'c1')]: { ...sessionData('c1'), sync: synced, ...seeded() },
      [p('plannedSessions', 'c2')]: { ...sessionData('c2'), sync: { state: 'error', eventId: '', error: 'boom', syncedHash: '' }, ...seeded() },
      [p('plannedSessions', 'd1')]: { ...sessionData('d1', 'draft'), ...seeded() },
      [p('plannedSessions', 't1')]: { ...sessionData('t1', 'deleted'), sync: synced, ...seeded() },
      [p('calendarOptIns', A1)]: { ...optInData('shared'), aclRuleId: 'rule1', sharedEmail: 'ath1@example.com', ...seeded() },
    });
    expect(await svc.resetCalendarLinks(TEAM, COACH)).toBe(5);
    const get = async (path: string) => (await getDoc(doc(coach(), path))).data();
    expect((await get(p('athletePlanning', A1)))?.googleCalendarId).toBe('');
    const blank = { state: 'pending', eventId: '', error: '', syncedHash: '' };
    expect((await get(p('plannedSessions', 'c1')))?.sync).toEqual(blank);
    expect((await get(p('plannedSessions', 'c2')))?.sync).toEqual(blank);
    expect((await get(p('plannedSessions', 'd1')))?.sync).toEqual(sessionData().sync); // drafts untouched
    expect(await get(p('plannedSessions', 't1'))).toBeUndefined();
    const opt = (await get(p('calendarOptIns', A1))) as CalendarOptIn;
    expect(opt).toMatchObject({ enabled: true, email: 'ath1@example.com', state: 'pending', aclRuleId: '', sharedEmail: '' });
    expect(optInNeedsAction(opt)).toBe(true); // re-shared from the next account
    // Second run: nothing left to change.
    expect(await svc.resetCalendarLinks(TEAM, COACH)).toBe(0);
  });

  it('resetCalendarLinks is coach-only', async () => {
    await seedDocs(env, { [p('athletePlanning', A1)]: { ...planningData(), googleCalendarId: 'calOld', ...seeded() } });
    svc.setPlannerDb(ath1());
    await expect(svc.resetCalendarLinks(TEAM, COACH)).rejects.toThrow();
    expect((await getDoc(doc(coach(), p('athletePlanning', A1)))).data()?.googleCalendarId).toBe('calOld');
  });
});
