import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Firestore,
} from 'firebase/firestore';
import { A1, ATH1, ATH2, COACH, TEAM, createEnv, dbAs, seedDocs, seedTeam } from './setup';

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await createEnv();
});

afterAll(async () => {
  await env?.cleanup();
});

const coach = () => dbAs(env, COACH);
const ath1 = () => dbAs(env, ATH1);
const ath2 = () => dbAs(env, ATH2);
const p = (sub: string, id: string) => `teams/${TEAM}/${sub}/${id}`;
const seeded = () => {
  const t = Timestamp.fromDate(new Date('2026-11-01T00:00:00Z'));
  return { createdAt: t, updatedAt: t };
};

const SHEET = 'sht1';
const CAL = 'cal1';

const row = (feedback = '') => ({
  id: 'r1',
  category: 'Fingers',
  details: 'Max hangs',
  weekTargets: ['3x10s', '4x10s'],
  weekFeedback: [feedback, ''],
  rowNote: '',
  rowType: 'exercise',
  linkedSessionType: 'Strength',
});

const sheetData = () => ({
  id: SHEET,
  teamId: TEAM,
  coachId: COACH,
  title: 'Block',
  startLabel: '',
  targetAthleteId: A1,
  targetAthleteUid: ATH1,
  assignedUids: [ATH1],
  notes: '',
  hasFeedbackCols: true,
  weekLabels: ['W1', 'W2'],
  rows: [row()],
  ...seeded(),
});

const calDay = (idx: number, summary = '') => ({
  dayIndex: idx,
  date: `2026-11-${String(15 + idx).padStart(2, '0')}`,
  blocks: ['Board'],
  amSession: '',
  pmSession: '',
  gradeRange: '',
  dailyGoal: '',
  athleteSummary: summary,
  hasPainFlag: false,
  painNote: '',
});

const calendarData = () => ({
  id: CAL,
  teamId: TEAM,
  coachId: COACH,
  title: 'Week',
  startDate: '2026-11-15',
  endDate: '2026-11-21',
  targetAthleteId: A1,
  targetAthleteUid: ATH1,
  assignedUids: [ATH1],
  isCampMode: false,
  weeklyGoals: '',
  weeklyCoachNotes: '',
  weeklyStrengthSummary: '',
  days: [0, 1, 2, 3, 4, 5, 6].map((i) => calDay(i)),
  ...seeded(),
});

const feedbackData = () => ({
  id: SHEET,
  teamId: TEAM,
  coachId: COACH,
  sheetId: SHEET,
  assignedUids: [ATH1],
  feedback: { r1: ['felt strong', ''] },
  createdAt: serverTimestamp(),
  updatedAt: serverTimestamp(),
});

beforeEach(async () => {
  await env.clearFirestore();
  await seedTeam(env);
  await seedDocs(env, {
    [p('trainingSheets', SHEET)]: sheetData(),
    [p('weeklyCalendars', CAL)]: calendarData(),
  });
});

describe('legacy trainingSheets', () => {
  it('assigned athlete can no longer rewrite rows', async () => {
    await assertFails(
      updateDoc(doc(ath1(), p('trainingSheets', SHEET)), { rows: [row('done')], updatedAt: serverTimestamp() }),
    );
  });

  it('coach still updates rows', async () => {
    await assertSucceeds(
      updateDoc(doc(coach(), p('trainingSheets', SHEET)), { rows: [row('coach')], updatedAt: serverTimestamp() }),
    );
  });

  it('assigned athlete can still read the sheet', async () => {
    await assertSucceeds(getDoc(doc(ath1(), p('trainingSheets', SHEET))));
  });
});

describe('legacy weeklyCalendars', () => {
  it('assigned athlete can no longer rewrite days', async () => {
    const days = [0, 1, 2, 3, 4, 5, 6].map((i) => calDay(i, i === 2 ? 'tired' : ''));
    await assertFails(updateDoc(doc(ath1(), p('weeklyCalendars', CAL)), { days, updatedAt: serverTimestamp() }));
  });

  it('coach still updates days', async () => {
    const days = [0, 1, 2, 3, 4, 5, 6].map((i) => calDay(i, i === 2 ? 'coach note' : ''));
    await assertSucceeds(updateDoc(doc(coach(), p('weeklyCalendars', CAL)), { days, updatedAt: serverTimestamp() }));
  });
});

describe('sheetFeedback', () => {
  it('assigned athlete can getDoc a missing feedback doc; unassigned cannot', async () => {
    await assertSucceeds(getDoc(doc(ath1(), p('sheetFeedback', SHEET))));
    await assertFails(getDoc(doc(ath2(), p('sheetFeedback', SHEET))));
  });

  describe('after the sheet assignment changed', () => {
    it('athlete added after the feedback doc exists can update it and syncs assignedUids', async () => {
      await seedDocs(env, {
        [p('trainingSheets', SHEET)]: { ...sheetData(), assignedUids: [ATH1, ATH2] },
        [p('sheetFeedback', SHEET)]: { ...feedbackData(), ...seeded() },
      });
      await assertSucceeds(getDoc(doc(ath2(), p('sheetFeedback', SHEET))));
      await assertSucceeds(
        updateDoc(doc(ath2(), p('sheetFeedback', SHEET)), {
          feedback: { r1: ['from ath2', ''] },
          assignedUids: [ATH1, ATH2],
          coachId: COACH,
          updatedAt: serverTimestamp(),
        }),
      );
      let stored: unknown;
      await env.withSecurityRulesDisabled(async (ctx) => {
        stored = (await getDoc(doc(ctx.firestore() as unknown as Firestore, p('sheetFeedback', SHEET)))).data()?.assignedUids;
      });
      expect(stored).toEqual([ATH1, ATH2]);
    });

    it('update must set assignedUids to the sheet current value', async () => {
      await seedDocs(env, {
        [p('trainingSheets', SHEET)]: { ...sheetData(), assignedUids: [ATH1, ATH2] },
        [p('sheetFeedback', SHEET)]: { ...feedbackData(), ...seeded() },
      });
      await assertFails(
        updateDoc(doc(ath2(), p('sheetFeedback', SHEET)), {
          feedback: { r1: ['x'] },
          assignedUids: [ATH2],
          updatedAt: serverTimestamp(),
        }),
      );
    });

    it('athlete removed from the sheet can no longer read or write the feedback doc', async () => {
      await seedDocs(env, {
        [p('trainingSheets', SHEET)]: { ...sheetData(), assignedUids: [ATH2] },
        [p('sheetFeedback', SHEET)]: { ...feedbackData(), assignedUids: [ATH1], ...seeded() },
      });
      await assertFails(getDoc(doc(ath1(), p('sheetFeedback', SHEET))));
      await assertFails(
        updateDoc(doc(ath1(), p('sheetFeedback', SHEET)), {
          feedback: { r1: ['x'] },
          assignedUids: [ATH2],
          coachId: COACH,
          updatedAt: serverTimestamp(),
        }),
      );
    });
  });

  it('assigned athlete creates sheetFeedback', async () => {
    await assertSucceeds(setDoc(doc(ath1(), p('sheetFeedback', SHEET)), feedbackData()));
  });

  it('unassigned athlete cannot create sheetFeedback', async () => {
    await assertFails(setDoc(doc(ath2(), p('sheetFeedback', SHEET)), feedbackData()));
    await assertFails(setDoc(doc(ath2(), p('sheetFeedback', SHEET)), { ...feedbackData(), assignedUids: [ATH2] }));
  });

  it('create must mirror the sheet (id, coachId, assignedUids)', async () => {
    await assertFails(setDoc(doc(ath1(), p('sheetFeedback', SHEET)), { ...feedbackData(), coachId: ATH1 }));
    await assertFails(setDoc(doc(ath1(), p('sheetFeedback', SHEET)), { ...feedbackData(), assignedUids: [ATH1, ATH2] }));
    await assertFails(setDoc(doc(ath1(), p('sheetFeedback', SHEET)), { ...feedbackData(), sheetId: 'other' }));
    await assertFails(setDoc(doc(ath1(), p('sheetFeedback', 'nosheet')), { ...feedbackData(), id: 'nosheet', sheetId: 'nosheet' }));
  });

  it('coach cannot write sheetFeedback', async () => {
    await assertFails(setDoc(doc(coach(), p('sheetFeedback', SHEET)), feedbackData()));
  });

  describe('with an existing feedback doc', () => {
    beforeEach(async () => {
      await seedDocs(env, {
        [p('sheetFeedback', SHEET)]: { ...feedbackData(), ...seeded() },
      });
    });

    it('assigned athlete updates only feedback', async () => {
      await assertSucceeds(
        updateDoc(doc(ath1(), p('sheetFeedback', SHEET)), { feedback: { r1: ['ok', 'ok'] }, updatedAt: serverTimestamp() }),
      );
      await assertFails(
        updateDoc(doc(ath1(), p('sheetFeedback', SHEET)), { assignedUids: [ATH1, ATH2], updatedAt: serverTimestamp() }),
      );
      await assertFails(updateDoc(doc(ath1(), p('sheetFeedback', SHEET)), { feedback: 'x', updatedAt: serverTimestamp() }));
    });

    it('unassigned athlete cannot update or read', async () => {
      await assertFails(
        updateDoc(doc(ath2(), p('sheetFeedback', SHEET)), { feedback: { r1: ['x'] }, updatedAt: serverTimestamp() }),
      );
      await assertFails(getDoc(doc(ath2(), p('sheetFeedback', SHEET))));
    });

    it('coach and assigned athlete read it', async () => {
      await assertSucceeds(getDoc(doc(coach(), p('sheetFeedback', SHEET))));
      await assertSucceeds(
        getDocs(query(collection(coach(), `teams/${TEAM}/sheetFeedback`), where('coachId', '==', COACH))),
      );
      await assertSucceeds(getDoc(doc(ath1(), p('sheetFeedback', SHEET))));
    });

    it('athletes cannot list sheetFeedback (reads go per-doc through the sheet assignment)', async () => {
      await assertFails(
        getDocs(query(collection(ath1(), `teams/${TEAM}/sheetFeedback`), where('assignedUids', 'array-contains', ATH1))),
      );
    });

    it('athlete may sync assignedUids/coachId only to the sheet current values', async () => {
      await assertSucceeds(
        updateDoc(doc(ath1(), p('sheetFeedback', SHEET)), {
          feedback: { r1: ['ok', ''] },
          assignedUids: [ATH1],
          coachId: COACH,
          updatedAt: serverTimestamp(),
        }),
      );
      await assertFails(
        updateDoc(doc(ath1(), p('sheetFeedback', SHEET)), { coachId: ATH1, updatedAt: serverTimestamp() }),
      );
    });

    it('coach cannot update feedback', async () => {
      await assertFails(
        updateDoc(doc(coach(), p('sheetFeedback', SHEET)), { feedback: { r1: ['x'] }, updatedAt: serverTimestamp() }),
      );
    });
  });
});
