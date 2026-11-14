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
  AthleteProfile,
  BenchmarkTest,
  GradeScale,
  Mesocycle,
  Team,
  TrainingSession,
  UserAccount,
} from '../types/climbing';

interface AuthContextValue {
  authReady: boolean;
  user: User | null;
  userAccount: UserAccount | null;
  team: Team | null;
  athletes: AthleteProfile[];
  sessions: TrainingSession[];
  benchmarks: BenchmarkTest[];
  mesocycles: Mesocycle[];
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

    let loadedCount = 0;
    const markLoaded = () => {
      loadedCount += 1;
      if (loadedCount >= 4) {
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

    return () => {
      unsubTeam();
      unsubAthletes();
      unsubSessions();
      unsubBenchmarks();
      unsubMesocycles();
    };
  }, [authReady, user, userAccount]);

  useEffect(() => {
    if (!userAccount || userAccount.role !== 'coach' || dataLoading) return;
    if (athletes.length === 0) return;
    void syncLinkedAthleteRecords({
      teamId: userAccount.teamId,
      athletes,
      sessions,
      benchmarks,
      mesocycles,
    });
  }, [userAccount, dataLoading, athletes, sessions, benchmarks, mesocycles]);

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
