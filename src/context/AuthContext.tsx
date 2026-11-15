import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase/config';
import { syncLinkedAthleteRecords } from '../firebase/firestoreService';
import type {
  AthleteDossier,
  AthleteProfile,
  BenchmarkTest,
  GradeScale,
  Mesocycle,
  MobilityProtocol,
  SeasonMilestone,
  SheetFeedback,
  SupportStaffMember,
  Team,
  TrainingSession,
  TrainingSheet,
  UserAccount,
  WeeklyCalendarBlock,
} from '../types/climbing';
import type { AthleteDay } from '../planner/types';

interface AuthContextValue {
  authReady: boolean;
  user: User | null;
  userAccount: UserAccount | null;
  team: Team | null;
  athletes: AthleteProfile[];
  sessions: TrainingSession[];
  benchmarks: BenchmarkTest[];
  mesocycles: Mesocycle[];
  trainingSheets: TrainingSheet[];
  weeklyCalendars: WeeklyCalendarBlock[];
  /** Athlete-written sheet feedback (falls back to legacy rows[].weekFeedback when absent). */
  sheetFeedback: SheetFeedback[];
  /** Athlete-written daily goal/summary/pain (falls back to legacy calendar day fields when absent). */
  athleteDays: AthleteDay[];
  athleteDossiers: AthleteDossier[];
  mobilityProtocols: MobilityProtocol[];
  staffContacts: SupportStaffMember[];
  seasonMilestones: SeasonMilestone[];
  dataLoading: boolean;
  displayScale: GradeScale;
  setDisplayScale: (scale: GradeScale) => void;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  refreshAccount: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [userAccount, setUserAccount] = useState<UserAccount | null>(null);
  const [team, setTeam] = useState<Team | null>(null);
  const [athletes, setAthletes] = useState<AthleteProfile[]>([]);
  const [sessions, setSessions] = useState<TrainingSession[]>([]);
  const [benchmarks, setBenchmarks] = useState<BenchmarkTest[]>([]);
  const [mesocycles, setMesocycles] = useState<Mesocycle[]>([]);
  const [trainingSheets, setTrainingSheets] = useState<TrainingSheet[]>([]);
  const [weeklyCalendars, setWeeklyCalendars] = useState<WeeklyCalendarBlock[]>([]);
  const [sheetFeedback, setSheetFeedback] = useState<SheetFeedback[]>([]);
  const [athleteDays, setAthleteDays] = useState<AthleteDay[]>([]);
  const [athleteDossiers, setAthleteDossiers] = useState<AthleteDossier[]>([]);
  const [mobilityProtocols, setMobilityProtocols] = useState<MobilityProtocol[]>([]);
  const [staffContacts, setStaffContacts] = useState<SupportStaffMember[]>([]);
  const [seasonMilestones, setSeasonMilestones] = useState<SeasonMilestone[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [displayScale, setDisplayScale] = useState<GradeScale>('v_scale');

  const loadUserAccount = useCallback(async (uid: string) => {
    const userPath = `users/${uid}`;
    try {
      const userSnap = await getDoc(doc(db, 'users', uid));
      if (!userSnap.exists()) {
        setUserAccount(null);
        setTeam(null);
        setDataLoading(false);
        return;
      }
      const account = userSnap.data() as UserAccount;
      setUserAccount(account);

      const teamPath = `teams/${account.teamId}`;
      try {
        const teamSnap = await getDoc(doc(db, 'teams', account.teamId));
        if (teamSnap.exists()) {
          const teamData = teamSnap.data() as Team;
          setTeam(teamData);
          setDisplayScale(teamData.defaultGradeScale);
        }
      } catch (teamErr) {
        handleFirestoreError(teamErr, OperationType.GET, teamPath);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, userPath);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (!nextUser) {
        setUserAccount(null);
        setTeam(null);
        setAthletes([]);
        setSessions([]);
        setBenchmarks([]);
        setMesocycles([]);
        setTrainingSheets([]);
        setWeeklyCalendars([]);
        setAthleteDossiers([]);
        setMobilityProtocols([]);
        setStaffContacts([]);
        setSeasonMilestones([]);
        setDataLoading(false);
        setAuthReady(true);
        return;
      }
      setDataLoading(true);
      try {
        await loadUserAccount(nextUser.uid);
      } catch (err) {
        console.error(err);
      } finally {
        setAuthReady(true);
      }
    });
    return () => unsubscribe();
  }, [loadUserAccount]);

  useEffect(() => {
    if (!authReady || !user || !userAccount) {
      return;
    }

    const { teamId, role } = userAccount;
    const isCoach = role === 'coach';

    const teamRef = doc(db, 'teams', teamId);
    const unsubTeam = onSnapshot(
      teamRef,
      (snap) => {
        if (snap.exists()) {
          const t = snap.data() as Team;
          setTeam(t);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `teams/${teamId}`)
    );

    const athletesQuery = isCoach
      ? query(collection(db, 'teams', teamId, 'athletes'), where('coachId', '==', user.uid))
      : query(collection(db, 'teams', teamId, 'athletes'), where('linkedUid', '==', user.uid));

    const sessionsQuery = isCoach
      ? query(collection(db, 'teams', teamId, 'sessions'), where('coachId', '==', user.uid))
      : query(collection(db, 'teams', teamId, 'sessions'), where('athleteUid', '==', user.uid));

    const benchmarksQuery = isCoach
      ? query(collection(db, 'teams', teamId, 'benchmarks'), where('coachId', '==', user.uid))
      : query(collection(db, 'teams', teamId, 'benchmarks'), where('athleteUid', '==', user.uid));

    const mesocyclesQuery = isCoach
      ? query(collection(db, 'teams', teamId, 'mesocycles'), where('coachId', '==', user.uid))
      : query(
          collection(db, 'teams', teamId, 'mesocycles'),
          where('assignedUids', 'array-contains', user.uid)
        );

    const trainingSheetsQuery = isCoach
      ? query(collection(db, 'teams', teamId, 'trainingSheets'), where('coachId', '==', user.uid))
      : query(
          collection(db, 'teams', teamId, 'trainingSheets'),
          where('assignedUids', 'array-contains', user.uid)
        );

    const calendarsQuery = isCoach
      ? query(collection(db, 'teams', teamId, 'weeklyCalendars'), where('coachId', '==', user.uid))
      : query(
          collection(db, 'teams', teamId, 'weeklyCalendars'),
          where('assignedUids', 'array-contains', user.uid)
        );

    const athleteDaysQuery = isCoach
      ? query(collection(db, 'teams', teamId, 'athleteDays'), where('coachId', '==', user.uid))
      : query(collection(db, 'teams', teamId, 'athleteDays'), where('athleteUid', '==', user.uid));

    const dossiersQuery = isCoach
      ? query(collection(db, 'teams', teamId, 'athleteDossiers'), where('coachId', '==', user.uid))
      : query(collection(db, 'teams', teamId, 'athleteDossiers'), where('athleteUid', '==', user.uid));

    const mobilityQuery = isCoach
      ? query(collection(db, 'teams', teamId, 'mobilityProtocols'), where('coachId', '==', user.uid))
      : query(
          collection(db, 'teams', teamId, 'mobilityProtocols'),
          where('assignedUids', 'array-contains', user.uid)
        );

    const staffQuery = isCoach
      ? query(collection(db, 'teams', teamId, 'staffContacts'), where('coachId', '==', user.uid))
      : query(
          collection(db, 'teams', teamId, 'staffContacts'),
          where('assignedUids', 'array-contains', user.uid)
        );

    const milestonesQuery = isCoach
      ? query(collection(db, 'teams', teamId, 'seasonMilestones'), where('coachId', '==', user.uid))
      : query(
          collection(db, 'teams', teamId, 'seasonMilestones'),
          where('assignedUids', 'array-contains', user.uid)
        );

    let loadedCount = 0;
    const markLoaded = () => {
      loadedCount += 1;
      if (loadedCount >= 10) {
        setDataLoading(false);
      }
    };

    const unsubAthletes = onSnapshot(
      athletesQuery,
      (snap) => {
        const rows = snap.docs.map((d) => d.data() as AthleteProfile);
        rows.sort((a, b) => a.name.localeCompare(b.name));
        setAthletes(rows);
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `teams/${teamId}/athletes`)
    );

    const unsubSessions = onSnapshot(
      sessionsQuery,
      (snap) => {
        const rows = snap.docs.map((d) => d.data() as TrainingSession);
        rows.sort((a, b) => b.date.localeCompare(a.date));
        setSessions(rows);
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `teams/${teamId}/sessions`)
    );

    const unsubBenchmarks = onSnapshot(
      benchmarksQuery,
      (snap) => {
        const rows = snap.docs.map((d) => d.data() as BenchmarkTest);
        rows.sort((a, b) => b.date.localeCompare(a.date));
        setBenchmarks(rows);
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `teams/${teamId}/benchmarks`)
    );

    const unsubMesocycles = onSnapshot(
      mesocyclesQuery,
      (snap) => {
        const rows = snap.docs.map((d) => d.data() as Mesocycle);
        rows.sort((a, b) => b.startDate.localeCompare(a.startDate));
        setMesocycles(rows);
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `teams/${teamId}/mesocycles`)
    );

    const unsubSheets = onSnapshot(
      trainingSheetsQuery,
      (snap) => {
        const rows = snap.docs.map((d) => d.data() as TrainingSheet);
        rows.sort((a, b) => {
          const aSec = a.updatedAt?.seconds ?? 0;
          const bSec = b.updatedAt?.seconds ?? 0;
          return bSec - aSec;
        });
        setTrainingSheets(rows);
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `teams/${teamId}/trainingSheets`)
    );

    const unsubCalendars = onSnapshot(
      calendarsQuery,
      (snap) => {
        const rows = snap.docs.map((d) => d.data() as WeeklyCalendarBlock);
        rows.sort((a, b) => b.startDate.localeCompare(a.startDate));
        setWeeklyCalendars(rows);
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `teams/${teamId}/weeklyCalendars`)
    );

    const unsubAthleteDays = onSnapshot(
      athleteDaysQuery,
      (snap) => setAthleteDays(snap.docs.map((d) => d.data() as AthleteDay)),
      (err) => handleFirestoreError(err, OperationType.LIST, `teams/${teamId}/athleteDays`)
    );

    const unsubDossiers = onSnapshot(
      dossiersQuery,
      (snap) => {
        const rows = snap.docs.map((d) => d.data() as AthleteDossier);
        setAthleteDossiers(rows);
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `teams/${teamId}/athleteDossiers`)
    );

    const unsubMobility = onSnapshot(
      mobilityQuery,
      (snap) => {
        const rows = snap.docs.map((d) => d.data() as MobilityProtocol);
        rows.sort((a, b) => {
          const aSec = a.updatedAt?.seconds ?? 0;
          const bSec = b.updatedAt?.seconds ?? 0;
          return bSec - aSec;
        });
        setMobilityProtocols(rows);
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `teams/${teamId}/mobilityProtocols`)
    );

    const unsubStaff = onSnapshot(
      staffQuery,
      (snap) => {
        const rows = snap.docs.map((d) => d.data() as SupportStaffMember);
        rows.sort((a, b) => a.name.localeCompare(b.name));
        setStaffContacts(rows);
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `teams/${teamId}/staffContacts`)
    );

    const unsubMilestones = onSnapshot(
      milestonesQuery,
      (snap) => {
        const rows = snap.docs.map((d) => d.data() as SeasonMilestone);
        rows.sort((a, b) => a.date.localeCompare(b.date));
        setSeasonMilestones(rows);
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `teams/${teamId}/seasonMilestones`)
    );

    return () => {
      unsubTeam();
      unsubAthletes();
      unsubSessions();
      unsubBenchmarks();
      unsubMesocycles();
      unsubSheets();
      unsubCalendars();
      unsubAthleteDays();
      unsubDossiers();
      unsubMobility();
      unsubStaff();
      unsubMilestones();
    };
  }, [authReady, user, userAccount]);

  // Sheet feedback. Coaches list their own; athletes read one doc per assigned sheet,
  // because rules grant athlete access from the sheet's current assignedUids (not a list).
  const sheetIdsKey = trainingSheets.map((s) => s.id).sort().join(',');
  useEffect(() => {
    if (!authReady || !user || !userAccount) {
      setSheetFeedback([]);
      return;
    }
    const { teamId } = userAccount;
    if (userAccount.role === 'coach') {
      return onSnapshot(
        query(collection(db, 'teams', teamId, 'sheetFeedback'), where('coachId', '==', user.uid)),
        (snap) => setSheetFeedback(snap.docs.map((d) => d.data() as SheetFeedback)),
        (err) => handleFirestoreError(err, OperationType.LIST, `teams/${teamId}/sheetFeedback`)
      );
    }
    const ids = sheetIdsKey ? sheetIdsKey.split(',') : [];
    const byId = new Map<string, SheetFeedback>();
    const publish = () => setSheetFeedback([...byId.values()]);
    publish();
    const unsubs = ids.map((sheetId) =>
      onSnapshot(
        doc(db, 'teams', teamId, 'sheetFeedback', sheetId),
        (snap) => {
          if (snap.exists()) byId.set(sheetId, snap.data() as SheetFeedback);
          else byId.delete(sheetId);
          publish();
        },
        // A sheet that was just unassigned can briefly deny; drop its feedback instead of throwing.
        () => {
          byId.delete(sheetId);
          publish();
        }
      )
    );
    return () => unsubs.forEach((u) => u());
  }, [authReady, user, userAccount, sheetIdsKey]);

  useEffect(() => {
    if (!userAccount || userAccount.role !== 'coach' || dataLoading) return;
    if (athletes.length === 0) return;
    void syncLinkedAthleteRecords({
      teamId: userAccount.teamId,
      athletes,
      sessions,
      benchmarks,
      mesocycles,
      trainingSheets,
      weeklyCalendars,
      athleteDossiers,
      mobilityProtocols,
      staffContacts,
      seasonMilestones,
    });
  }, [
    userAccount,
    dataLoading,
    athletes,
    sessions,
    benchmarks,
    mesocycles,
    trainingSheets,
    weeklyCalendars,
    athleteDossiers,
    mobilityProtocols,
    staffContacts,
    seasonMilestones,
  ]);

  const signInWithGoogle = useCallback(async () => {
    await signInWithPopup(auth, googleProvider);
  }, []);

  const signOut = useCallback(async () => {
    await firebaseSignOut(auth);
  }, []);

  const refreshAccount = useCallback(async () => {
    if (auth.currentUser) {
      setDataLoading(true);
      await loadUserAccount(auth.currentUser.uid);
    }
  }, [loadUserAccount]);

  return (
    <AuthContext.Provider
      value={{
        authReady,
        user,
        userAccount,
        team,
        athletes,
        sessions,
        benchmarks,
        mesocycles,
        trainingSheets,
        weeklyCalendars,
        sheetFeedback,
        athleteDays,
        athleteDossiers,
        mobilityProtocols,
        staffContacts,
        seasonMilestones,
        dataLoading,
        displayScale,
        setDisplayScale,
        signInWithGoogle,
        signOut,
        refreshAccount,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
