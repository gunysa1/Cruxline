import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentReference,
  type Firestore,
} from 'firebase/firestore';
import type { AthleteProfile } from '../types/climbing';
import { createId } from '../utils/climbing';
import { addDays, weekDates } from './dates';
import { defaultPlanning } from './planningEdit';
import type {
  AthleteDay,
  AthletePlanning,
  BlockRow,
  CalendarOptIn,
  ChangeRequest,
  DayContextItem,
  DraftSession,
  PlannedSession,
  PlannerBlock,
  PlannerWeek,
  PlannerWeekDay,
  TrainingSlot,
} from './types';

// ---------------------------------------------------------------------------
// Database handle. The default (the app's Firestore) is loaded lazily so this
// module can be imported in node tests without initializing the real app.
// ---------------------------------------------------------------------------
let injectedDb: Firestore | null = null;

export function setPlannerDb(db: Firestore | null): void {
  injectedDb = db;
}

export async function getPlannerDb(): Promise<Firestore> {
  if (injectedDb) return injectedDb;
  const { db } = await import('../firebase/config');
  return db;
}

type Op = 'CREATE' | 'UPDATE' | 'DELETE' | 'LIST' | 'GET' | 'WRITE';

async function fail(err: unknown, op: Op, path: string): Promise<never> {
  const cfg = await import('../firebase/config');
  return cfg.handleFirestoreError(err, cfg.OperationType[op], path);
}

// ---------------------------------------------------------------------------
// Sanitizers
// ---------------------------------------------------------------------------
function clampString(val: unknown, maxLen: number): string {
  return typeof val === 'string' ? val.trim().slice(0, maxLen) : '';
}

function clampInt(val: unknown, min: number, max: number): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? Math.round(val) : min;
  return Math.max(min, Math.min(max, n));
}

const TIME_RE = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const DATE_RE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

function cleanTime(val: unknown): string {
  return typeof val === 'string' && TIME_RE.test(val) ? val : '';
}

function cleanDate(val: unknown): string {
  return typeof val === 'string' && DATE_RE.test(val) ? val : '';
}

function cleanStrings(val: unknown, maxItems: number, maxLen = 128): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .filter((v): v is string => typeof v === 'string' && v.length > 0)
    .slice(0, maxItems)
    .map((v) => v.slice(0, maxLen));
}

function padTo<T>(arr: unknown, n: number, fill: T, clean: (v: unknown) => T): T[] {
  const src = Array.isArray(arr) ? arr : [];
  return Array.from({ length: n }, (_, i) => (i < src.length ? clean(src[i]) : fill));
}

function requireDate(date: string, what: string): string {
  const d = cleanDate(date);
  if (!d) throw new Error(`Invalid ${what}: ${date}`);
  return d;
}

function cleanRow(r: BlockRow, weekCount: number): BlockRow {
  return {
    id: clampString(r.id, 128) || createId('row'),
    category: clampString(r.category, 60),
    exercise: clampString(r.exercise, 120),
    group: clampString(r.group, 60),
    sessionType: r.sessionType,
    targets: padTo(r.targets, weekCount, '', (v) => clampString(v, 80)),
    timesPerWeek: padTo(r.timesPerWeek, weekCount, 0, (v) => clampInt(v, 0, 14)),
  };
}

const SYNC_NONE = { state: 'none', eventId: '', error: '', syncedHash: '' } as const;

/** Hash of the fields that show up in the calendar event; a change means re-sync. THE sync hash (also used by the sync engine). */
export function syncHash(s: Pick<PlannedSession, 'date' | 'startTime' | 'endTime' | 'place' | 'title' | 'prescription' | 'gradeRange' | 'sessionType'>): string {
  return JSON.stringify([s.date, s.startTime, s.endTime, s.place, s.title, s.prescription, s.gradeRange, s.sessionType]);
}

// ---------------------------------------------------------------------------
// Write helpers
// ---------------------------------------------------------------------------
const col = (db: Firestore, teamId: string, name: string) => collection(db, 'teams', teamId, name);
const ref = (db: Firestore, teamId: string, name: string, id: string) => doc(db, 'teams', teamId, name, id);

/** Coach upsert: create with createdAt, or update without touching createdAt. */
async function upsert(r: DocumentReference, data: Record<string, unknown>): Promise<void> {
  const snap = await getDoc(r);
  if (snap.exists()) {
    await updateDoc(r, { ...data, updatedAt: serverTimestamp() });
  } else {
    await setDoc(r, { ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  }
}

/**
 * Athlete upsert. Athletes cannot read a missing doc (rules reference existing()),
 * so try the update first and fall back to create.
 */
async function upsertAsOwner(r: DocumentReference, createData: Record<string, unknown>, updateData: Record<string, unknown>): Promise<void> {
  try {
    await updateDoc(r, { ...updateData, updatedAt: serverTimestamp() });
  } catch (updateErr) {
    try {
      await setDoc(r, { ...createData, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    } catch {
      throw updateErr;
    }
  }
}

// ---------------------------------------------------------------------------
// Blocks
// ---------------------------------------------------------------------------
export type BlockInput = Omit<PlannerBlock, 'id' | 'teamId' | 'coachId' | 'createdAt' | 'updatedAt'> & { id?: string };

export async function saveBlock(teamId: string, coachId: string, block: BlockInput): Promise<string> {
  const id = block.id || createId('blk');
  const path = `teams/${teamId}/plannerBlocks/${id}`;
  try {
    const db = await getPlannerDb();
    const weekCount = clampInt(block.weekCount, 1, 16);
    await upsert(ref(db, teamId, 'plannerBlocks', id), {
      id,
      teamId,
      coachId,
      athleteId: block.athleteId,
      athleteUid: clampString(block.athleteUid, 128),
      assignedUids: cleanStrings(block.assignedUids, 25),
      title: clampString(block.title, 120),
      startDate: requireDate(block.startDate, 'block start date'),
      weekCount,
      weekLabels: padTo(block.weekLabels, weekCount, '', (v) => clampString(v, 60)).map((l, i) => l || `W${i + 1}`),
      rows: (block.rows ?? []).slice(0, 60).map((r) => cleanRow(r, weekCount)),
    });
    return id;
  } catch (err) {
    return fail(err, 'WRITE', path);
  }
}

export async function copyBlock(
  teamId: string,
  coachId: string,
  source: PlannerBlock,
  target: AthleteProfile,
  startDate: string,
): Promise<string> {
  return saveBlock(teamId, coachId, {
    athleteId: target.id,
    athleteUid: target.linkedUid,
    assignedUids: target.linkedUid ? [target.linkedUid] : [],
    title: source.title,
    startDate,
    weekCount: source.weekCount,
    weekLabels: source.weekLabels,
    rows: source.rows.map((r) => ({ ...r, id: createId('row') })),
  });
}

export async function deleteBlock(teamId: string, blockId: string): Promise<void> {
  const path = `teams/${teamId}/plannerBlocks/${blockId}`;
  try {
    const db = await getPlannerDb();
    await deleteDoc(ref(db, teamId, 'plannerBlocks', blockId));
  } catch (err) {
    return fail(err, 'DELETE', path);
  }
}

// ---------------------------------------------------------------------------
// Planned sessions
// ---------------------------------------------------------------------------
type SessionInput = Partial<PlannedSession> & Pick<PlannedSession, 'athleteId' | 'athleteUid' | 'date'>;

export async function savePlannedSession(teamId: string, coachId: string, s: SessionInput): Promise<string> {
  const id = s.id || createId('ps');
  const path = `teams/${teamId}/plannedSessions/${id}`;
  try {
    const db = await getPlannerDb();
    const r = ref(db, teamId, 'plannedSessions', id);
    const prev = s.id ? await getDoc(r) : null;
    const old = prev?.exists() ? (prev.data() as PlannedSession) : null;
    const m = { ...(old ?? {}), ...s } as Partial<PlannedSession>;

    const clean = {
      id,
      teamId,
      coachId,
      athleteId: s.athleteId,
      athleteUid: clampString(s.athleteUid, 128),
      date: requireDate(s.date, 'session date'),
      startTime: cleanTime(m.startTime),
      endTime: cleanTime(m.endTime),
      place: clampString(m.place, 120),
      title: clampString(m.title, 120),
      sessionType: m.sessionType ?? 'Strength',
      rowIds: cleanStrings(m.rowIds, 60),
      prescription: clampString(m.prescription, 4000),
      gradeRange: clampString(m.gradeRange, 40),
      status: m.status ?? 'draft',
    } as const;

    let sync = { ...SYNC_NONE, ...(old?.sync ?? {}), ...(s.sync ?? {}) } as PlannedSession['sync'];
    sync = {
      state: sync.state,
      eventId: clampString(sync.eventId, 1024),
      error: clampString(sync.error, 500),
      syncedHash: clampString(sync.syncedHash, 128),
    };
    if (clean.status === 'confirmed') {
      const changed = !old || old.status !== 'confirmed' || syncHash(old) !== syncHash(clean as PlannedSession);
      if (changed) sync = { ...sync, state: 'pending' };
    }
    await upsert(r, { ...clean, sync });
    return id;
  } catch (err) {
    return fail(err, 'WRITE', path);
  }
}

export async function deletePlannedSession(teamId: string, s: PlannedSession): Promise<void> {
  const path = `teams/${teamId}/plannedSessions/${s.id}`;
  try {
    const db = await getPlannerDb();
    const r = ref(db, teamId, 'plannedSessions', s.id);
    // Re-read: a sync that just finished may have attached an eventId the caller's snapshot lacks.
    const fresh = await getDoc(r);
    if (!fresh.exists()) return;
    const eventId = (fresh.data() as PlannedSession).sync?.eventId || s.sync?.eventId;
    // Only a calendar event needs cleanup; without one the doc can simply go.
    if (!eventId) {
      await deleteDoc(r);
    } else {
      await updateDoc(r, { status: 'deleted', 'sync.state': 'pending', updatedAt: serverTimestamp() });
    }
  } catch (err) {
    return fail(err, 'DELETE', path);
  }
}

/**
 * Sync engine write-back: touches ONLY the sync map (and updatedAt), so coach edits made while
 * a Google call was in flight are never overwritten. Returns false if the session no longer exists.
 */
export async function updateSessionSync(teamId: string, sessionId: string, sync: PlannedSession['sync']): Promise<boolean> {
  const path = `teams/${teamId}/plannedSessions/${sessionId}`;
  try {
    const db = await getPlannerDb();
    const r = ref(db, teamId, 'plannedSessions', sessionId);
    if (!(await getDoc(r)).exists()) return false;
    await updateDoc(r, {
      sync: {
        state: sync.state,
        eventId: clampString(sync.eventId, 1024),
        error: clampString(sync.error, 500),
        syncedHash: clampString(sync.syncedHash, 128),
      },
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    return fail(err, 'UPDATE', path);
  }
}

/** Hard delete (used by the sync engine once a tombstone's event is gone). */
export async function removePlannedSession(teamId: string, sessionId: string): Promise<void> {
  const path = `teams/${teamId}/plannedSessions/${sessionId}`;
  try {
    const db = await getPlannerDb();
    await deleteDoc(ref(db, teamId, 'plannedSessions', sessionId));
  } catch (err) {
    return fail(err, 'DELETE', path);
  }
}

export async function replaceDrafts(
  teamId: string,
  coachId: string,
  athleteId: string,
  sunday: string,
  drafts: DraftSession[],
): Promise<void> {
  const path = `teams/${teamId}/plannedSessions`;
  try {
    const db = await getPlannerDb();
    const from = requireDate(sunday, 'week start');
    const to = addDays(from, 6);
    const athleteSnap = await getDoc(ref(db, teamId, 'athletes', athleteId));
    const athleteUid = clampString(athleteSnap.exists() ? athleteSnap.data().linkedUid : '', 128);

    // Equality-only query (no composite index); week window filtered here.
    const existing = await getDocs(
      query(col(db, teamId, 'plannedSessions'), where('athleteId', '==', athleteId), where('status', '==', 'draft')),
    );
    const batch = writeBatch(db);
    existing.forEach((d) => {
      const date = d.data().date as string;
      if (date >= from && date <= to) batch.delete(d.ref);
    });
    for (const d of drafts) {
      const id = createId('ps');
      batch.set(ref(db, teamId, 'plannedSessions', id), {
        id,
        teamId,
        coachId,
        athleteId,
        athleteUid,
        date: requireDate(d.date, 'draft date'),
        startTime: cleanTime(d.startTime),
        endTime: cleanTime(d.endTime),
        place: clampString(d.place, 120),
        title: clampString(d.title, 120),
        sessionType: d.sessionType,
        rowIds: cleanStrings(d.rowIds, 60),
        prescription: clampString(d.prescription, 4000),
        gradeRange: '',
        status: 'draft',
        sync: { ...SYNC_NONE },
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    return fail(err, 'WRITE', path);
  }
}

/**
 * Confirms one athlete's drafts. athleteUid is re-read from the athlete's CURRENT link (a draft
 * captured the uid at draft time; the account may have been re-linked since).
 */
export async function confirmDrafts(teamId: string, athleteId: string, sessionIds: string[]): Promise<void> {
  const path = `teams/${teamId}/plannedSessions`;
  try {
    const db = await getPlannerDb();
    const athleteSnap = await getDoc(ref(db, teamId, 'athletes', athleteId));
    const athleteUid = clampString(athleteSnap.exists() ? athleteSnap.data().linkedUid : '', 128);
    const batch = writeBatch(db);
    for (const id of sessionIds) {
      batch.update(ref(db, teamId, 'plannedSessions', id), {
        athleteUid,
        status: 'confirmed',
        'sync.state': 'pending',
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    return fail(err, 'UPDATE', path);
  }
}

// ---------------------------------------------------------------------------
// Weeks
// ---------------------------------------------------------------------------
function cleanContext(c: DayContextItem): DayContextItem {
  return {
    kind: c.kind,
    label: clampString(c.label, 120),
    startTime: cleanTime(c.startTime),
    endTime: cleanTime(c.endTime),
  };
}

export async function saveWeek(teamId: string, coachId: string, week: PlannerWeek): Promise<void> {
  const startDate = week.startDate;
  const id = `${week.athleteId}_${startDate}`;
  const path = `teams/${teamId}/plannerWeeks/${id}`;
  try {
    requireDate(startDate, 'week start');
    const db = await getPlannerDb();
    const dates = weekDates(startDate);
    const days: PlannerWeekDay[] = dates.map((date, i) => {
      const d = week.days?.[i];
      return { date, isRest: !!d?.isRest, context: (d?.context ?? []).slice(0, 10).map(cleanContext) };
    });
    await upsert(ref(db, teamId, 'plannerWeeks', id), {
      id,
      teamId,
      coachId,
      athleteId: week.athleteId,
      athleteUid: clampString(week.athleteUid, 128),
      assignedUids: cleanStrings(week.assignedUids, 25),
      startDate,
      days,
      weeklyGoals: clampString(week.weeklyGoals, 2000),
      weeklyCoachNotes: clampString(week.weeklyCoachNotes, 2000),
      weeklyStrengthSummary: clampString(week.weeklyStrengthSummary, 2000),
    });
  } catch (err) {
    return fail(err, 'WRITE', path);
  }
}

// ---------------------------------------------------------------------------
// Athlete days (athlete-written)
// ---------------------------------------------------------------------------
export async function saveAthleteDay(teamId: string, day: AthleteDay): Promise<void> {
  const date = day.date;
  const id = `${day.athleteId}_${date}`;
  const path = `teams/${teamId}/athleteDays/${id}`;
  try {
    requireDate(date, 'day');
    const db = await getPlannerDb();
    const fields = {
      goal: clampString(day.goal, 1000),
      summary: clampString(day.summary, 1000),
      readiness: day.readiness == null ? null : clampInt(day.readiness, 1, 5),
      hasPainFlag: !!day.hasPainFlag,
      painNote: clampString(day.painNote, 500),
    };
    await upsertAsOwner(
      ref(db, teamId, 'athleteDays', id),
      {
        id,
        teamId,
        coachId: day.coachId,
        athleteId: day.athleteId,
        athleteUid: day.athleteUid,
        date,
        ...fields,
      },
      fields,
    );
  } catch (err) {
    return fail(err, 'WRITE', path);
  }
}

// ---------------------------------------------------------------------------
// Change requests
// ---------------------------------------------------------------------------
export interface ChangeRequestInput {
  coachId: string;
  athleteId: string;
  athleteUid: string;
  sessionIds: string[];
  date: string;
  message: string;
  proposedDate?: string;
  proposedStartTime?: string;
  proposedEndTime?: string;
}

export async function createChangeRequest(teamId: string, r: ChangeRequestInput): Promise<string> {
  const id = createId('req');
  const path = `teams/${teamId}/changeRequests/${id}`;
  try {
    const db = await getPlannerDb();
    await setDoc(ref(db, teamId, 'changeRequests', id), {
      id,
      teamId,
      coachId: r.coachId,
      athleteId: r.athleteId,
      athleteUid: r.athleteUid,
      sessionIds: cleanStrings(r.sessionIds, 20),
      date: requireDate(r.date, 'request date'),
      message: clampString(r.message, 1000),
      proposedDate: cleanDate(r.proposedDate),
      proposedStartTime: cleanTime(r.proposedStartTime),
      proposedEndTime: cleanTime(r.proposedEndTime),
      status: 'pending',
      coachReply: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    return fail(err, 'CREATE', path);
  }
}

export async function withdrawChangeRequest(teamId: string, id: string): Promise<void> {
  const path = `teams/${teamId}/changeRequests/${id}`;
  try {
    const db = await getPlannerDb();
    await updateDoc(ref(db, teamId, 'changeRequests', id), { status: 'withdrawn', updatedAt: serverTimestamp() });
  } catch (err) {
    return fail(err, 'UPDATE', path);
  }
}

export async function decideChangeRequest(
  teamId: string,
  id: string,
  decision: Extract<ChangeRequest['status'], 'approved' | 'rejected'>,
  reply: string,
): Promise<void> {
  const path = `teams/${teamId}/changeRequests/${id}`;
  try {
    const db = await getPlannerDb();
    await updateDoc(ref(db, teamId, 'changeRequests', id), {
      status: decision,
      coachReply: clampString(reply, 1000),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    return fail(err, 'UPDATE', path);
  }
}

// ---------------------------------------------------------------------------
// Athlete planning profile (coach)
// ---------------------------------------------------------------------------
function cleanSlot(s: TrainingSlot): TrainingSlot {
  return {
    dayIndex: clampInt(s.dayIndex, 0, 6),
    startTime: cleanTime(s.startTime),
    endTime: cleanTime(s.endTime),
    place: clampString(s.place, 120),
    label: clampString(s.label, 120),
  };
}

export async function savePlanning(teamId: string, coachId: string, p: AthletePlanning): Promise<void> {
  const id = p.athleteId;
  const path = `teams/${teamId}/athletePlanning/${id}`;
  try {
    const db = await getPlannerDb();
    await upsert(ref(db, teamId, 'athletePlanning', id), {
      id,
      teamId,
      coachId,
      athleteId: id,
      slots: (p.slots ?? []).slice(0, 30).map(cleanSlot),
      rules: (p.rules ?? []).slice(0, 20),
      maxGroupsPerSession: clampInt(p.maxGroupsPerSession ?? 2, 1, 10),
      googleCalendarId: clampString(p.googleCalendarId, 1024),
    });
  } catch (err) {
    return fail(err, 'WRITE', path);
  }
}

/**
 * Persist ONLY googleCalendarId (never the rest of a possibly stale profile). Creates the
 * planning doc from defaults when missing. If a calendar id is already stored, keeps it and
 * returns it (the caller's new calendar is then unused).
 */
export async function setPlanningCalendarId(teamId: string, coachId: string, athleteId: string, calendarId: string): Promise<string> {
  const path = `teams/${teamId}/athletePlanning/${athleteId}`;
  try {
    const db = await getPlannerDb();
    const r = ref(db, teamId, 'athletePlanning', athleteId);
    const snap = await getDoc(r);
    const id = clampString(calendarId, 1024);
    if (snap.exists()) {
      const current = (snap.data() as AthletePlanning).googleCalendarId;
      if (current) return current;
      await updateDoc(r, { googleCalendarId: id, updatedAt: serverTimestamp() });
    } else {
      const d = defaultPlanning(athleteId);
      await setDoc(r, {
        id: athleteId,
        teamId,
        coachId,
        athleteId,
        slots: d.slots,
        rules: d.rules,
        maxGroupsPerSession: d.maxGroupsPerSession,
        googleCalendarId: id,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    return fail(err, 'WRITE', path);
  }
}

/**
 * The athlete's calendar was deleted in Google: clear googleCalendarId, but only if it still
 * holds `goneId` (never wipe a calendar another tab just created). The next sync recreates it.
 */
export async function clearPlanningCalendarId(teamId: string, athleteId: string, goneId: string): Promise<void> {
  const path = `teams/${teamId}/athletePlanning/${athleteId}`;
  try {
    const db = await getPlannerDb();
    const r = ref(db, teamId, 'athletePlanning', athleteId);
    const snap = await getDoc(r);
    if (!snap.exists() || (snap.data() as AthletePlanning).googleCalendarId !== goneId) return;
    await updateDoc(r, { googleCalendarId: '', updatedAt: serverTimestamp() });
  } catch (err) {
    return fail(err, 'UPDATE', path);
  }
}

/**
 * Coach-only. Forget every link to the coach's current Google account ("Disconnect"):
 * athletePlanning.googleCalendarId is cleared, confirmed sessions go back to a blank `pending`
 * sync (so the next account gets them all), tombstones are dropped (their events live in the
 * old account), and calendar shares go back to `pending` (enabled ones are re-shared from the
 * next account). The old Google calendars themselves are left untouched.
 * Returns the number of docs written.
 */
export async function resetCalendarLinks(teamId: string, coachId: string): Promise<number> {
  const path = `teams/${teamId}`;
  try {
    const db = await getPlannerDb();
    const byCoach = (name: string) => getDocs(query(col(db, teamId, name), where('coachId', '==', coachId)));
    const [plans, sessions, optIns] = await Promise.all([
      byCoach('athletePlanning'),
      byCoach('plannedSessions'),
      byCoach('calendarOptIns'),
    ]);
    type Write = (b: ReturnType<typeof writeBatch>) => void;
    const writes: Write[] = [];
    const now = serverTimestamp();
    for (const d of plans.docs) {
      if ((d.data() as AthletePlanning).googleCalendarId) {
        writes.push((b) => b.update(d.ref, { googleCalendarId: '', updatedAt: now }));
      }
    }
    for (const d of sessions.docs) {
      const ps = d.data() as PlannedSession;
      if (ps.status === 'deleted') {
        writes.push((b) => b.delete(d.ref));
      } else if (ps.status === 'confirmed') {
        const sy = ps.sync;
        if (sy.state !== 'pending' || sy.eventId || sy.syncedHash || sy.error) {
          writes.push((b) =>
            b.update(d.ref, { sync: { state: 'pending', eventId: '', error: '', syncedHash: '' }, updatedAt: now }),
          );
        }
      }
    }
    for (const d of optIns.docs) {
      const o = d.data() as CalendarOptIn;
      if (o.aclRuleId || o.sharedEmail || o.error || o.state !== 'pending') {
        writes.push((b) => b.update(d.ref, { state: 'pending', aclRuleId: '', sharedEmail: '', error: '', updatedAt: now }));
      }
    }
    for (let i = 0; i < writes.length; i += 400) {
      const batch = writeBatch(db);
      for (const w of writes.slice(i, i + 400)) w(batch);
      await batch.commit();
    }
    return writes.length;
  } catch (err) {
    return fail(err, 'WRITE', path);
  }
}

// ---------------------------------------------------------------------------
// Calendar opt-in (athlete-written enabled/email)
// ---------------------------------------------------------------------------
const EMAIL_RE = /^[^@\s]+@[^@\s]+$/;

export async function saveOptIn(teamId: string, o: CalendarOptIn): Promise<void> {
  const id = o.athleteId;
  const path = `teams/${teamId}/calendarOptIns/${id}`;
  try {
    const email = clampString(o.email, 254);
    if (!EMAIL_RE.test(email)) throw new Error('A valid email address is required');
    const db = await getPlannerDb();
    const fields = { enabled: !!o.enabled, email };
    await upsertAsOwner(
      ref(db, teamId, 'calendarOptIns', id),
      {
        id,
        teamId,
        coachId: o.coachId,
        athleteId: id,
        athleteUid: o.athleteUid,
        ...fields,
        state: 'pending',
        aclRuleId: '',
        sharedEmail: '',
        error: '',
      },
      fields,
    );
  } catch (err) {
    return fail(err, 'WRITE', path);
  }
}

/** Coach side: record the Google sharing outcome (coach-owned fields only). */
export async function recordOptInShare(teamId: string, o: CalendarOptIn): Promise<void> {
  const path = `teams/${teamId}/calendarOptIns/${o.athleteId}`;
  try {
    const db = await getPlannerDb();
    await updateDoc(ref(db, teamId, 'calendarOptIns', o.athleteId), {
      state: o.state,
      aclRuleId: clampString(o.aclRuleId, 1024),
      sharedEmail: clampString(o.sharedEmail, 254),
      error: clampString(o.error, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    return fail(err, 'UPDATE', path);
  }
}

/** One athlete's planning profile (coach-only), fetched by id. */
export async function getPlanning(teamId: string, athleteId: string): Promise<AthletePlanning | null> {
  const path = `teams/${teamId}/athletePlanning/${athleteId}`;
  try {
    const db = await getPlannerDb();
    const snap = await getDoc(ref(db, teamId, 'athletePlanning', athleteId));
    return snap.exists() ? (snap.data() as AthletePlanning) : null;
  } catch (err) {
    return fail(err, 'GET', path);
  }
}

// ---------------------------------------------------------------------------
// Re-link: point every planner doc of an athlete at the athlete's CURRENT account
// ---------------------------------------------------------------------------

/** Planner collections keyed by athlete; `assigned` ones also carry assignedUids = [athleteUid]. */
export const PLANNER_RELINK_COLLECTIONS: ReadonlyArray<{ name: string; assigned: boolean }> = [
  { name: 'plannerBlocks', assigned: true },
  { name: 'plannerWeeks', assigned: true },
  { name: 'plannedSessions', assigned: false }, // every status: drafts, confirmed, tombstones
  { name: 'athleteDays', assigned: false }, // athlete-owned: rules' coach re-point branch
  { name: 'changeRequests', assigned: false }, // athlete-owned
  { name: 'calendarOptIns', assigned: false }, // athlete-owned
];

/** Athletes whose planner docs should point at a (non-empty) current linkedUid. */
export function relinkTargets(athletes: ReadonlyArray<Pick<AthleteProfile, 'id' | 'linkedUid'>>): Array<{ athleteId: string; uid: string }> {
  return athletes.filter((a) => !!a.id && !!a.linkedUid).map((a) => ({ athleteId: a.id, uid: a.linkedUid }));
}

const relinkDone = new Map<string, string>(); // teamId -> athlete link signature already processed

/**
 * Coach-only. Rewrites athleteUid (and assignedUids on blocks/weeks) on every planner doc of
 * each linked athlete whose stored uid differs from the athlete's current linkedUid, so a
 * re-linked account sees its plan and the old account loses access. Unlinked athletes are left
 * as-is (matches the legacy collections; the athlete-owned validators require a valid uid).
 *
 * Calendar opt-ins are also switched off (enabled: false): the old account's share must not
 * outlive the re-link. aclRuleId is kept, so the next coach sync removes the Google share; the
 * new account opts in again (with its own email) if it wants the calendar.
 *
 * Queries are `athleteId == X && athleteUid != uid` (only mismatching docs are read). Runs once
 * per page load per link signature. Returns the number of docs rewritten.
 */
export async function syncLinkedPlannerRecords(
  teamId: string,
  athletes: ReadonlyArray<Pick<AthleteProfile, 'id' | 'linkedUid'>>,
): Promise<number> {
  const targets = relinkTargets(athletes);
  const signature = targets.map((t) => `${t.athleteId}:${t.uid}`).sort().join(',');
  if (!teamId || !targets.length || relinkDone.get(teamId) === signature) return 0;
  relinkDone.set(teamId, signature);
  const db = await getPlannerDb();
  let written = 0;
  for (const { athleteId, uid } of targets) {
    for (const c of PLANNER_RELINK_COLLECTIONS) {
      const path = `teams/${teamId}/${c.name}`;
      try {
        const snap = await getDocs(
          query(col(db, teamId, c.name), where('athleteId', '==', athleteId), where('athleteUid', '!=', uid)),
        );
        const docs = snap.docs;
        for (let i = 0; i < docs.length; i += 400) {
          const batch = writeBatch(db);
          for (const d of docs.slice(i, i + 400)) {
            batch.update(d.ref, {
              athleteUid: uid,
              ...(c.assigned ? { assignedUids: [uid] } : {}),
              ...(c.name === 'calendarOptIns' ? { enabled: false } : {}),
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
          written += Math.min(400, docs.length - i);
        }
      } catch (err) {
        // Best effort (like the legacy sync): log and continue with the next collection.
        console.error('planner re-link skipped', path, err);
      }
    }
  }
  return written;
}

/** Test hook: forget which link signatures were already processed. */
export function resetPlannerRelinkMemo(): void {
  relinkDone.clear();
}
