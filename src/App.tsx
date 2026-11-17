import React, { useEffect, useState } from 'react';
import { AuthGate } from './components/AuthGate';
import { AthleteModal } from './components/drawers/AthleteModal';
import { LogBenchmarkDrawer } from './components/drawers/LogBenchmarkDrawer';
import { LogSessionDrawer, type SessionPrefill } from './components/drawers/LogSessionDrawer';
import { CoachPlannerView } from './components/planner/CoachPlannerView';
import { AthleteWeekView } from './components/planner/athlete/AthleteWeekView';
import { Sidebar, type NavSection } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { AthletesView } from './components/views/AthletesView';
import { BenchmarksView } from './components/views/BenchmarksView';
import { ProgressDashboardView } from './components/views/ProgressDashboardView';
import { SessionsView } from './components/views/SessionsView';
import { SquadOverviewView } from './components/views/SquadOverviewView';
import { TrainingPlansView } from './components/views/TrainingPlansView';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LanguageProvider, useLanguage } from './context/LanguageContext';
import type { AthleteProfile, BenchmarkType, TrainingSession } from './types/climbing';

function WorkspaceApp() {
  const { authReady, user, userAccount, team, athletes } = useAuth();
  const { t } = useLanguage();
  const isCoach = userAccount?.role === 'coach';

  const [activeSection, setActiveSection] = useState<NavSection>('overview');
  const [selectedAthleteId, setSelectedAthleteId] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [athleteModalOpen, setAthleteModalOpen] = useState(false);
  const [editingAthlete, setEditingAthlete] = useState<AthleteProfile | null>(null);

  const [sessionDrawerOpen, setSessionDrawerOpen] = useState(false);
  const [editingSession, setEditingSession] = useState<TrainingSession | null>(null);
  const [sessionPrefill, setSessionPrefill] = useState<SessionPrefill | null>(null);

  const [benchmarkDrawerOpen, setBenchmarkDrawerOpen] = useState(false);
  const [benchmarkDefaultAthleteId, setBenchmarkDefaultAthleteId] = useState<string | undefined>(
    undefined
  );
  const [benchmarkDefaultType, setBenchmarkDefaultType] =
    useState<BenchmarkType>('max_hang_20mm');

  useEffect(() => {
    if (userAccount) {
      setActiveSection(userAccount.role === 'coach' ? 'overview' : 'planner');
    }
  }, [userAccount]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-xs font-medium text-slate-500">{t('loadingWorkspace')}</div>
      </div>
    );
  }

  if (!user || !userAccount) {
    return <AuthGate />;
  }

  const selectedAthlete = athletes.find((a) => a.id === selectedAthleteId) || null;

  const sectionLabels: Record<NavSection, string> = {
    overview: t('navOverview'),
    progress: isCoach ? t('navProgressCoach') : t('navProgressAthlete'),
    athletes: t('navAthletes'),
    sessions: t('navSessions'),
    benchmarks: t('navBenchmarks'),
    planner: isCoach ? t('navPlanner') : t('athWeekTitle'),
    plans: isCoach ? t('navPlansCoach') : t('navPlansAthlete'),
  };

  const breadcrumbs = [
    team?.name || t('brand'),
    sectionLabels[activeSection],
    ...(activeSection === 'athletes' && selectedAthlete ? [selectedAthlete.name] : []),
  ];

  const openNewSession = (prefill?: SessionPrefill) => {
    setEditingSession(null);
    setSessionPrefill(prefill || null);
    setSessionDrawerOpen(true);
  };

  const openInspectSession = (session: TrainingSession) => {
    setEditingSession(session);
    setSessionPrefill(null);
    setSessionDrawerOpen(true);
  };

  const openAddAthlete = () => {
    setEditingAthlete(null);
    setAthleteModalOpen(true);
  };

  const openEditAthlete = (athlete: AthleteProfile) => {
    setEditingAthlete(athlete);
    setAthleteModalOpen(true);
  };

  const openLogBenchmark = (athleteId?: string, type: BenchmarkType = 'max_hang_20mm') => {
    setBenchmarkDefaultAthleteId(athleteId);
    setBenchmarkDefaultType(type);
    setBenchmarkDrawerOpen(true);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex">
      <Sidebar
        activeSection={activeSection}
        onNavigate={(section) => {
          setActiveSection(section);
          if (section !== 'athletes') setSelectedAthleteId(null);
        }}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar
          breadcrumbs={breadcrumbs}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onOpenLogSession={() =>
            openNewSession(
              selectedAthleteId ? { athleteId: selectedAthleteId } : undefined
            )
          }
          onOpenAddAthlete={isCoach ? openAddAthlete : undefined}
        />

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {activeSection === 'overview' && isCoach && (
            <SquadOverviewView
              onSelectAthlete={(athlete) => {
                setSelectedAthleteId(athlete.id);
                setActiveSection('athletes');
              }}
              onOpenAddAthlete={openAddAthlete}
              onOpenLogSessionForAthlete={(athleteId) => openNewSession({ athleteId })}
            />
          )}

          {activeSection === 'progress' && <ProgressDashboardView />}

          {activeSection === 'athletes' && isCoach && (
            <AthletesView
              selectedAthleteId={selectedAthleteId}
              onSelectAthleteId={setSelectedAthleteId}
              onOpenAddAthlete={openAddAthlete}
              onOpenEditAthlete={openEditAthlete}
              onOpenLogSession={(athleteId) => openNewSession({ athleteId })}
              onInspectSession={openInspectSession}
              onOpenLogBenchmark={(athleteId) => openLogBenchmark(athleteId)}
            />
          )}

          {activeSection === 'sessions' && (
            <SessionsView
              onOpenLogSession={() => openNewSession()}
              onInspectSession={openInspectSession}
            />
          )}

          {activeSection === 'benchmarks' && (
            <BenchmarksView
              onOpenLogBenchmark={(type) => openLogBenchmark(undefined, type)}
            />
          )}

          {activeSection === 'planner' && (isCoach ? <CoachPlannerView /> : <AthleteWeekView />)}

          {activeSection === 'plans' && (
            <TrainingPlansView
              onStartLoggedWorkout={(prefill) => openNewSession(prefill)}
            />
          )}
        </main>
      </div>

      <AthleteModal
        open={athleteModalOpen}
        editingAthlete={editingAthlete}
        onClose={() => setAthleteModalOpen(false)}
      />

      <LogSessionDrawer
        open={sessionDrawerOpen}
        editingSession={editingSession}
        prefill={sessionPrefill}
        onClose={() => setSessionDrawerOpen(false)}
      />

      <LogBenchmarkDrawer
        open={benchmarkDrawerOpen}
        defaultAthleteId={benchmarkDefaultAthleteId}
        defaultTestType={benchmarkDefaultType}
        onClose={() => setBenchmarkDrawerOpen(false)}
      />
    </div>
  );
}

export default function App() {
  return (
    <LanguageProvider>
      <AuthProvider>
        <WorkspaceApp />
      </AuthProvider>
    </LanguageProvider>
  );
}
