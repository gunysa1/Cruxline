import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Copy,
  Dumbbell,
  Edit3,
  Plus,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import {
  deleteAthleteProfile,
  saveAthleteDossier,
  updateAthleteProfile,
} from '../../firebase/firestoreService';
import type {
  AthleteDebriefEntry,
  AthleteProfile,
  BenchmarkType,
  TrainingSession,
} from '../../types/climbing';
import {
  BENCHMARK_PROTOCOLS,
  computeAthleteMetrics,
  createId,
  formatGrade,
  todayIso,
} from '../../utils/climbing';
import {
  GradePerformanceChart,
  StrengthTrendChart,
  VolumeLoadChart,
} from '../charts/PerformanceCharts';

interface AthletesViewProps {
  selectedAthleteId: string | null;
  onSelectAthleteId: (id: string | null) => void;
  onOpenAddAthlete: () => void;
  onOpenEditAthlete: (athlete: AthleteProfile) => void;
  onOpenLogSession: (athleteId: string) => void;
  onInspectSession: (session: TrainingSession) => void;
  onOpenLogBenchmark: (athleteId: string) => void;
}

export function AthletesView({
  selectedAthleteId,
  onSelectAthleteId,
  onOpenAddAthlete,
  onOpenEditAthlete,
  onOpenLogSession,
  onInspectSession,
  onOpenLogBenchmark,
}: AthletesViewProps) {
  const {
    user,
    userAccount,
    team,
    athletes,
    sessions,
    benchmarks,
    mesocycles,
    weeklyCalendars,
    athleteDossiers,
    displayScale,
  } = useAuth();
  const { t, tDiscipline, tSessionType, tPhase, tDayName, tBenchmark, formatDate } = useLanguage();
  const isCoach = userAccount?.role === 'coach';

  const [detailTab, setDetailTab] = useState<
    'sessions' | 'progress' | 'benchmarks' | 'plan' | 'dossier'
  >('sessions');
  const [notesDraft, setNotesDraft] = useState('');
  const [editingNotesFor, setEditingNotesFor] = useState<string | null>(null);
  const [savingNotes, setSavingNotes] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [strengthType, setStrengthType] = useState<BenchmarkType>('max_hang_20mm');

  // Dossier editing state
  const [editingDossier, setEditingDossier] = useState(false);
  const [dosBackground, setDosBackground] = useState('');
  const [dosShortGoals, setDosShortGoals] = useState('');
  const [dosLongGoals, setDosLongGoals] = useState('');
  const [dosInjuryHistory, setDosInjuryHistory] = useState('');
  const [dosPainFocus, setDosPainFocus] = useState('');
  const [dosAvailability, setDosAvailability] = useState('');
  const [savingDossier, setSavingDossier] = useState(false);

  // Add debrief form state
  const [debriefFormOpen, setDebriefFormOpen] = useState(false);
  const [debDate, setDebDate] = useState(todayIso());
  const [debTitle, setDebTitle] = useState('');
  const [debConclusions, setDebConclusions] = useState('');
  const [savingDebrief, setSavingDebrief] = useState(false);

  const selectedAthlete = useMemo(
    () => athletes.find((a) => a.id === selectedAthleteId) || null,
    [athletes, selectedAthleteId]
  );

  const selectedDossier = useMemo(
    () =>
      selectedAthlete
        ? athleteDossiers.find((d) => d.athleteId === selectedAthlete.id) || null
        : null,
    [selectedAthlete, athleteDossiers]
  );

  const athletePainAlerts = useMemo(() => {
    if (!selectedAthlete) return [];
    const alerts: Array<{
      date: string;
      calendarTitle: string;
      painNote: string;
      summary: string;
    }> = [];
    for (const cal of weeklyCalendars) {
      if (cal.targetAthleteId !== selectedAthlete.id && cal.targetAthleteId !== 'all') continue;
      for (const day of cal.days) {
        if (day.hasPainFlag) {
          alerts.push({
            date: day.date,
            calendarTitle: cal.title,
            painNote: day.painNote,
            summary: day.athleteSummary,
          });
        }
      }
    }
    return alerts.sort((a, b) => b.date.localeCompare(a.date));
  }, [selectedAthlete, weeklyCalendars]);

  useEffect(() => {
    setEditingDossier(false);
    setDebriefFormOpen(false);
  }, [selectedAthleteId]);

  const openDossierEditor = () => {
    setDosBackground(selectedDossier?.background || '');
    setDosShortGoals(selectedDossier?.shortTermGoals || '');
    setDosLongGoals(selectedDossier?.longTermGoals || '');
    setDosInjuryHistory(selectedDossier?.injuryHistory || '');
    setDosPainFocus(selectedDossier?.painManagementFocus || '');
    setDosAvailability(selectedDossier?.availability || '');
    setEditingDossier(true);
  };

  const handleSaveDossier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!team || !selectedAthlete || !user) return;
    setSavingDossier(true);
    try {
      await saveAthleteDossier({
        existsAlready: Boolean(selectedDossier),
        teamId: team.id,
        coachId: selectedAthlete.coachId || user.uid,
        athleteId: selectedAthlete.id,
        athleteUid: selectedAthlete.linkedUid || '',
        background: dosBackground,
        shortTermGoals: dosShortGoals,
        longTermGoals: dosLongGoals,
        injuryHistory: dosInjuryHistory,
        painManagementFocus: dosPainFocus,
        availability: dosAvailability,
        debriefs: selectedDossier?.debriefs || [],
      });
      setEditingDossier(false);
    } finally {
      setSavingDossier(false);
    }
  };

  const handleSaveDebrief = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!team || !selectedAthlete || !user) return;
    setSavingDebrief(true);
    try {
      const nextEntry: AthleteDebriefEntry = {
        id: createId('deb'),
        date: debDate,
        title: debTitle.trim(),
        conclusions: debConclusions.trim(),
      };
      await saveAthleteDossier({
        existsAlready: Boolean(selectedDossier),
        teamId: team.id,
        coachId: selectedAthlete.coachId || user.uid,
        athleteId: selectedAthlete.id,
        athleteUid: selectedAthlete.linkedUid || '',
        background: selectedDossier?.background || '',
        shortTermGoals: selectedDossier?.shortTermGoals || '',
        longTermGoals: selectedDossier?.longTermGoals || '',
        injuryHistory: selectedDossier?.injuryHistory || '',
        painManagementFocus: selectedDossier?.painManagementFocus || '',
        availability: selectedDossier?.availability || '',
        debriefs: [nextEntry, ...(selectedDossier?.debriefs || [])],
      });
      setDebTitle('');
      setDebConclusions('');
      setDebriefFormOpen(false);
    } finally {
      setSavingDebrief(false);
    }
  };

  const handleDeleteDebrief = async (debId: string) => {
    if (!team || !selectedAthlete || !selectedDossier || !user) return;
    await saveAthleteDossier({
      existsAlready: true,
      teamId: team.id,
      coachId: selectedAthlete.coachId || user.uid,
      athleteId: selectedAthlete.id,
      athleteUid: selectedAthlete.linkedUid || '',
      background: selectedDossier.background,
      shortTermGoals: selectedDossier.shortTermGoals,
      longTermGoals: selectedDossier.longTermGoals,
      injuryHistory: selectedDossier.injuryHistory,
      painManagementFocus: selectedDossier.painManagementFocus,
      availability: selectedDossier.availability,
      debriefs: selectedDossier.debriefs.filter((d) => d.id !== debId),
    });
  };

  const athleteSessions = useMemo(
    () =>
      selectedAthlete
        ? sessions
            .filter((s) => s.athleteId === selectedAthlete.id)
            .sort((a, b) => b.date.localeCompare(a.date))
        : [],
    [selectedAthlete, sessions]
  );

  const athleteBenchmarks = useMemo(
    () =>
      selectedAthlete
        ? benchmarks
            .filter((b) => b.athleteId === selectedAthlete.id)
            .sort((a, b) => b.date.localeCompare(a.date))
        : [],
    [selectedAthlete, benchmarks]
  );

  const athleteMesocycle = useMemo(() => {
    if (!selectedAthlete) return null;
    return (
      mesocycles.find((m) => m.targetAthleteId === selectedAthlete.id) ||
      mesocycles.find((m) => m.targetAthleteId === 'all') ||
      null
    );
  }, [selectedAthlete, mesocycles]);

  const handleCopyCode = (code: string) => {
    void navigator.clipboard?.writeText(code);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 1800);
  };

  const handleSaveNotes = async () => {
    if (!team || !selectedAthlete) return;
    setSavingNotes(true);
    try {
      await updateAthleteProfile(team.id, selectedAthlete.id, { notes: notesDraft });
      setEditingNotesFor(null);
    } finally {
      setSavingNotes(false);
    }
  };

  const handleDeleteAthlete = async (athlete: AthleteProfile) => {
    if (!team) return;
    await deleteAthleteProfile(team.id, athlete.id, athlete.inviteCode);
    onSelectAthleteId(null);
  };

  if (selectedAthlete) {
    const metrics = computeAthleteMetrics(selectedAthlete, sessions, benchmarks);
    const scale = selectedAthlete.preferredGradeScale || displayScale;
    const isEditingNotes = editingNotesFor === selectedAthlete.id;

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => onSelectAthleteId(null)}
            className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
            <span>{t('backToAthletes')}</span>
          </button>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => onOpenEditAthlete(selectedAthlete)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>{t('editProfile')}</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenLogSession(selectedAthlete.id)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('addSession')}</span>
            </button>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div>
              <h1 className="font-display text-2xl font-semibold text-slate-900 tracking-tight">
                {selectedAthlete.name}
              </h1>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span>{tDiscipline(selectedAthlete.primaryDiscipline)}</span>
                <span aria-hidden="true">·</span>
                <span>{selectedAthlete.category}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {t('agePrefix')} {selectedAthlete.age}
                </span>
                <span aria-hidden="true">·</span>
                <span dir="ltr" className="font-mono tabular-nums">
                  {selectedAthlete.bodyWeightKg} kg
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {t('portalPrefix')}{' '}
                  {selectedAthlete.linkedUid ? (
                    <span className="text-emerald-700 font-medium">{t('linked')}</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleCopyCode(selectedAthlete.inviteCode)}
                      className="inline-flex items-center gap-1 font-mono text-blue-600 hover:underline cursor-pointer"
                    >
                      <span>
                        {t('invitePrefix')}{' '}
                        <span dir="ltr">{selectedAthlete.inviteCode}</span>
                      </span>
                      {copiedCode === selectedAthlete.inviteCode ? (
                        <Check className="w-3 h-3" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                    </button>
                  )}
                </span>
                {athletePainAlerts.length > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 font-medium text-red-700">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>
                        {athletePainAlerts.length} {t('painReportedAlert')}
                      </span>
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="grid grid-cols-4 gap-6 text-end">
              <div>
                <div className="text-[11px] text-slate-500">{t('col7dLoad')}</div>
                <div className="font-mono text-lg font-semibold text-slate-900 tabular-nums">
                  {metrics.acuteLoad7d}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">{t('colAcwr')}</div>
                <div className="font-mono text-lg font-semibold text-slate-900 tabular-nums">
                  {metrics.acwr !== null ? metrics.acwr.toFixed(2) : '—'}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">{t('colPeakGrade')}</div>
                <div className="font-mono text-lg font-semibold text-slate-900 tabular-nums">
                  <span dir="ltr">
                    {metrics.latestMaxGradeIndex !== null
                      ? formatGrade(metrics.latestMaxGradeIndex, scale)
                      : '—'}
                  </span>
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">{t('col20mmHang')}</div>
                <div className="font-mono text-lg font-semibold text-slate-900 tabular-nums">
                  <span dir="ltr">
                    {metrics.latestMaxHangBwPercent !== null
                      ? `${metrics.latestMaxHangBwPercent}%`
                      : '—'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-6 pt-5 border-t border-slate-100">
            <div className="flex items-center justify-between gap-2 mb-2">
              <h2 className="text-xs font-semibold text-slate-700">{t('coachNotes')}</h2>
              {!isEditingNotes ? (
                <button
                  type="button"
                  onClick={() => {
                    setNotesDraft(selectedAthlete.notes);
                    setEditingNotesFor(selectedAthlete.id);
                  }}
                  className="text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
                >
                  {t('editNotes')}
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingNotesFor(null)}
                    className="text-xs text-slate-500 hover:text-slate-700 cursor-pointer"
                  >
                    {t('cancel')}
                  </button>
                  <button
                    type="button"
                    disabled={savingNotes}
                    onClick={handleSaveNotes}
                    className="text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
                  >
                    {savingNotes ? t('saving') : t('saveNotes')}
                  </button>
                </div>
              )}
            </div>

            {isEditingNotes ? (
              <textarea
                rows={3}
                maxLength={2000}
                value={notesDraft}
                onChange={(e) => setNotesDraft(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            ) : (
              <p className="text-sm text-slate-600 whitespace-pre-line leading-relaxed">
                {selectedAthlete.notes || t('noNotesYet')}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit overflow-x-auto max-w-full">
          {(
            [
              { id: 'sessions', label: `${t('tabSessionHistory')} (${athleteSessions.length})` },
              { id: 'progress', label: t('tabProgressGrades') },
              { id: 'benchmarks', label: `${t('tabBenchmarks')} (${athleteBenchmarks.length})` },
              { id: 'plan', label: t('tabTrainingPlan') },
              {
                id: 'dossier',
                label:
                  athletePainAlerts.length > 0
                    ? `${t('tabDossierInjuries')} (${athletePainAlerts.length})`
                    : t('tabDossierInjuries'),
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setDetailTab(tab.id)}
              className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                detailTab === tab.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {detailTab === 'sessions' && (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {athleteSessions.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-sm text-slate-600">
                  {t('noSessionsForAthlete')} {selectedAthlete.name}
                </p>
                <button
                  type="button"
                  onClick={() => onOpenLogSession(selectedAthlete.id)}
                  className="mt-3 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t('logFirstSession')}</span>
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-start border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                      <th className="py-2.5 px-4 text-start">{t('colDate')}</th>
                      <th className="py-2.5 px-3 text-start">{t('colSessionType')}</th>
                      <th className="py-2.5 px-3 text-start">{t('colExercisesRoutes')}</th>
                      <th className="py-2.5 px-3 text-end">{t('colDuration')}</th>
                      <th className="py-2.5 px-3 text-end">{t('colRpe')}</th>
                      <th className="py-2.5 px-3 text-end">{t('colLoad')}</th>
                      <th className="py-2.5 px-4 text-end">{t('colPeakGrade')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {athleteSessions.map((s) => (
                      <tr
                        key={s.id}
                        onClick={() => onInspectSession(s)}
                        className="hover:bg-slate-50 cursor-pointer h-11"
                      >
                        <td className="py-2.5 px-4 font-mono text-slate-700 whitespace-nowrap">
                          {formatDate(s.date)}
                        </td>
                        <td className="py-2.5 px-3 font-medium text-slate-900 whitespace-nowrap">
                          {tSessionType(s.sessionType)}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 max-w-xs truncate">
                          {s.exercisesOrRoutes.length > 0
                            ? s.exercisesOrRoutes.map((e) => e.name).join(', ')
                            : `${s.problemsSent}/${s.problemsAttempted} ${t('climbsWord')}`}
                        </td>
                        <td className="py-2.5 px-3 text-end font-mono text-slate-700 tabular-nums">
                          <span dir="ltr">{s.durationMinutes}m</span>
                        </td>
                        <td className="py-2.5 px-3 text-end font-mono text-slate-700 tabular-nums">
                          <span dir="ltr">{s.rpe}/10</span>
                        </td>
                        <td className="py-2.5 px-3 text-end font-mono font-semibold text-slate-900 tabular-nums">
                          {s.load}
                        </td>
                        <td className="py-2.5 px-4 text-end font-mono font-semibold text-slate-900 tabular-nums">
                          <span dir="ltr">{formatGrade(s.maxGradeIndex, scale)}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {detailTab === 'progress' && (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
              <VolumeLoadChart sessions={athleteSessions} />
            </div>
            <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
              <GradePerformanceChart sessions={athleteSessions} scale={scale} />
            </div>
            <div className="xl:col-span-12 bg-white border border-slate-200 rounded-xl p-6">
              <StrengthTrendChart
                benchmarks={athleteBenchmarks}
                selectedType={strengthType}
                onSelectType={setStrengthType}
              />
            </div>
          </div>
        )}

        {detailTab === 'benchmarks' && (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div className="text-xs font-semibold text-slate-700">
                {t('recordedAssessments')}
              </div>
              <button
                type="button"
                onClick={() => onOpenLogBenchmark(selectedAthlete.id)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 cursor-pointer"
              >
                <Dumbbell className="w-3.5 h-3.5" />
                <span>{t('logBenchmark')}</span>
              </button>
            </div>
            {athleteBenchmarks.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">
                {t('noBenchmarksForAthlete')} {selectedAthlete.name}
              </div>
            ) : (
              <table className="w-full text-start border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-4 text-start">{t('colDate')}</th>
                    <th className="py-2.5 px-3 text-start">{t('colProtocol')}</th>
                    <th className="py-2.5 px-3 text-end">{t('colResult')}</th>
                    <th className="py-2.5 px-3 text-end">{t('colBwPercent')}</th>
                    <th className="py-2.5 px-4 text-start">{t('colNotes')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {athleteBenchmarks.map((b) => (
                    <tr key={b.id} className="h-11">
                      <td className="py-2.5 px-4 font-mono text-slate-600">
                        {formatDate(b.date)}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-slate-900">
                        {tBenchmark(b.testType).label}
                      </td>
                      <td className="py-2.5 px-3 text-end font-mono font-semibold text-slate-900 tabular-nums">
                        <span dir="ltr">
                          {b.unit === 'kg' && BENCHMARK_PROTOCOLS[b.testType].usesAddedWeight
                            ? `${b.addedWeightKg >= 0 ? '+' : ''}${b.addedWeightKg} kg (${b.rawValue} kg)`
                            : `${b.rawValue} ${b.unit}`}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-end font-mono text-slate-700 tabular-nums">
                        <span dir="ltr">{b.unit === 'kg' ? `${b.bwPercent}% BW` : '—'}</span>
                      </td>
                      <td className="py-2.5 px-4 text-slate-600">{b.notes || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {detailTab === 'plan' && (
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            {!athleteMesocycle ? (
              <div className="text-center py-8 text-xs text-slate-500">
                {t('noActivePlanForAthlete')}
              </div>
            ) : (
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <div>
                    <h3 className="font-display text-base font-semibold text-slate-900">
                      {athleteMesocycle.title}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {tPhase(athleteMesocycle.phase)} · {formatDate(athleteMesocycle.startDate)} –{' '}
                      {formatDate(athleteMesocycle.endDate)}
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                  {athleteMesocycle.weekDays.map((day) => (
                    <div
                      key={day.dayIndex}
                      className={`p-3.5 rounded-lg border ${
                        day.isRestDay ? 'border-slate-200 bg-slate-50' : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs font-semibold text-slate-900">
                        <span>{tDayName(day.dayIndex)}</span>
                        <span dir="ltr" className="font-mono text-slate-500">
                          {day.isRestDay ? t('restWord') : `${day.targetDurationMin}m`}
                        </span>
                      </div>
                      <div className="text-xs font-medium text-blue-600 mt-1">
                        {day.focus === 'Rest' ? t('restWord') : tSessionType(day.focus)}
                      </div>
                      {!day.isRestDay && (
                        <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                          {t('targetRpePrefix')}{' '}
                          <span dir="ltr">
                            {day.targetRpeMin}–{day.targetRpeMax}
                          </span>
                        </div>
                      )}
                      {day.drills.length > 0 && (
                        <ul className="mt-2 space-y-1 text-[11px] text-slate-600">
                          {day.drills.map((d, i) => (
                            <li key={i}>· {d}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {detailTab === 'dossier' && (
          <div className="space-y-6">
            {/* Auto-surfaced Calendar Pain Flags */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <AlertTriangle
                    className={`w-4 h-4 ${
                      athletePainAlerts.length > 0 ? 'text-red-600' : 'text-slate-400'
                    }`}
                  />
                  <h3 className="font-display text-sm font-semibold text-slate-900">
                    {t('calendarPainFlagsTitle')} ({athletePainAlerts.length})
                  </h3>
                </div>
              </div>
              {athletePainAlerts.length === 0 ? (
                <div className="p-6 text-xs text-slate-500">{t('noCalendarPainFlags')}</div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {athletePainAlerts.map((al, idx) => (
                    <div key={idx} className="px-6 py-3.5 text-xs bg-amber-50/30">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold text-red-700 tabular-nums">
                          {formatDate(al.date)}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="font-medium text-slate-800">{al.calendarTitle}</span>
                      </div>
                      <p className="text-slate-700 mt-1 whitespace-pre-line">
                        {al.painNote || al.summary}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Structured Intake Dossier */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  {t('tabDossierInjuries')}
                </h3>
                {isCoach && !editingDossier && (
                  <button
                    type="button"
                    onClick={openDossierEditor}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>{t('editDossierBtn')}</span>
                  </button>
                )}
              </div>

              {editingDossier && isCoach ? (
                <form onSubmit={handleSaveDossier} className="p-6 space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        {t('dossierBackground')}
                      </label>
                      <textarea
                        rows={3}
                        maxLength={2500}
                        value={dosBackground}
                        onChange={(e) => setDosBackground(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        {t('dossierAvailability')}
                      </label>
                      <textarea
                        rows={3}
                        maxLength={2500}
                        value={dosAvailability}
                        onChange={(e) => setDosAvailability(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        {t('dossierShortGoals')}
                      </label>
                      <textarea
                        rows={3}
                        maxLength={2500}
                        value={dosShortGoals}
                        onChange={(e) => setDosShortGoals(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        {t('dossierLongGoals')}
                      </label>
                      <textarea
                        rows={3}
                        maxLength={2500}
                        value={dosLongGoals}
                        onChange={(e) => setDosLongGoals(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        {t('dossierInjuryHistory')}
                      </label>
                      <textarea
                        rows={3}
                        maxLength={2500}
                        value={dosInjuryHistory}
                        onChange={(e) => setDosInjuryHistory(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        {t('dossierPainFocus')}
                      </label>
                      <textarea
                        rows={3}
                        maxLength={2500}
                        value={dosPainFocus}
                        onChange={(e) => setDosPainFocus(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900"
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setEditingDossier(false)}
                      className="px-3.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-700 cursor-pointer"
                    >
                      {t('cancel')}
                    </button>
                    <button
                      type="submit"
                      disabled={savingDossier}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{savingDossier ? t('saving') : t('saveDossierBtn')}</span>
                    </button>
                  </div>
                </form>
              ) : !selectedDossier ||
                (!selectedDossier.background &&
                  !selectedDossier.shortTermGoals &&
                  !selectedDossier.longTermGoals &&
                  !selectedDossier.injuryHistory &&
                  !selectedDossier.painManagementFocus &&
                  !selectedDossier.availability) ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  <p>{t('noDossierYet')}</p>
                </div>
              ) : (
                <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-5 text-xs">
                  {selectedDossier.background && (
                    <div>
                      <div className="font-semibold text-slate-700 mb-1">
                        {t('dossierBackground')}
                      </div>
                      <p className="text-slate-600 whitespace-pre-line leading-relaxed">
                        {selectedDossier.background}
                      </p>
                    </div>
                  )}
                  {selectedDossier.availability && (
                    <div>
                      <div className="font-semibold text-slate-700 mb-1">
                        {t('dossierAvailability')}
                      </div>
                      <p className="text-slate-600 whitespace-pre-line leading-relaxed">
                        {selectedDossier.availability}
                      </p>
                    </div>
                  )}
                  {selectedDossier.shortTermGoals && (
                    <div>
                      <div className="font-semibold text-slate-700 mb-1">
                        {t('dossierShortGoals')}
                      </div>
                      <p className="text-slate-600 whitespace-pre-line leading-relaxed">
                        {selectedDossier.shortTermGoals}
                      </p>
                    </div>
                  )}
                  {selectedDossier.longTermGoals && (
                    <div>
                      <div className="font-semibold text-slate-700 mb-1">
                        {t('dossierLongGoals')}
                      </div>
                      <p className="text-slate-600 whitespace-pre-line leading-relaxed">
                        {selectedDossier.longTermGoals}
                      </p>
                    </div>
                  )}
                  {selectedDossier.injuryHistory && (
                    <div>
                      <div className="font-semibold text-slate-700 mb-1">
                        {t('dossierInjuryHistory')}
                      </div>
                      <p className="text-slate-600 whitespace-pre-line leading-relaxed">
                        {selectedDossier.injuryHistory}
                      </p>
                    </div>
                  )}
                  {selectedDossier.painManagementFocus && (
                    <div>
                      <div className="font-semibold text-red-700 mb-1">
                        {t('dossierPainFocus')}
                      </div>
                      <p className="text-slate-700 whitespace-pre-line leading-relaxed">
                        {selectedDossier.painManagementFocus}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Post-Trip & Comp Debriefs */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  {t('dossierDebriefsTitle')} ({selectedDossier?.debriefs.length || 0})
                </h3>
                {isCoach && (
                  <button
                    type="button"
                    onClick={() => setDebriefFormOpen((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t('addDebriefBtn')}</span>
                  </button>
                )}
              </div>

              {debriefFormOpen && isCoach && (
                <form
                  onSubmit={handleSaveDebrief}
                  className="p-6 bg-slate-50/70 border-b border-slate-200 space-y-3"
                >
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        {t('debriefDateLabel')}
                      </label>
                      <input
                        type="date"
                        required
                        value={debDate}
                        onChange={(e) => setDebDate(e.target.value)}
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-mono text-xs text-slate-900"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        {t('debriefTitleLabel')}
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={120}
                        value={debTitle}
                        onChange={(e) => setDebTitle(e.target.value)}
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-900"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {t('debriefConclusionsLabel')}
                    </label>
                    <textarea
                      rows={3}
                      required
                      maxLength={1500}
                      value={debConclusions}
                      onChange={(e) => setDebConclusions(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs text-slate-900"
                    />
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setDebriefFormOpen(false)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-600 cursor-pointer"
                    >
                      {t('cancel')}
                    </button>
                    <button
                      type="submit"
                      disabled={savingDebrief}
                      className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{savingDebrief ? t('saving') : t('saveChanges')}</span>
                    </button>
                  </div>
                </form>
              )}

              {!selectedDossier || selectedDossier.debriefs.length === 0 ? (
                <div className="p-6 text-xs text-slate-500">—</div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {selectedDossier.debriefs.map((deb) => (
                    <div
                      key={deb.id}
                      className="px-6 py-4 flex items-start justify-between gap-4 text-xs"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-slate-500 tabular-nums">
                            {formatDate(deb.date)}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="font-semibold text-slate-900">{deb.title}</span>
                        </div>
                        <p className="text-slate-700 mt-1.5 whitespace-pre-line leading-relaxed">
                          {deb.conclusions}
                        </p>
                      </div>
                      {isCoach && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteDebrief(deb.id)}
                          className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer shrink-0"
                          aria-label="Remove debrief"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900 tracking-tight">
            {t('athleteProfilesTitle')}
          </h1>
          <p className="text-sm text-slate-500 mt-1">{t('athleteProfilesDesc')}</p>
        </div>

        <button
          type="button"
          onClick={onOpenAddAthlete}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 cursor-pointer"
        >
          <UserPlus className="w-3.5 h-3.5" />
          <span>{t('addAthlete')}</span>
        </button>
      </div>

      {athletes.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <h3 className="font-display text-base font-semibold text-slate-900">
            {t('noAthletesYetTitle')}
          </h3>
          <p className="text-xs text-slate-500 mt-1">{t('noAthletesYetDesc')}</p>
          <button
            type="button"
            onClick={onOpenAddAthlete}
            className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>{t('createFirstAthlete')}</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {athletes.map((athlete) => {
            const metrics = computeAthleteMetrics(athlete, sessions, benchmarks);
            const cardPainCount = weeklyCalendars.reduce((sum, cal) => {
              if (cal.targetAthleteId !== athlete.id) return sum;
              return sum + cal.days.filter((d) => d.hasPainFlag).length;
            }, 0);
            return (
              <div
                key={athlete.id}
                onClick={() => onSelectAthleteId(athlete.id)}
                className="bg-white border border-slate-200 rounded-xl p-5 hover:border-slate-300 transition-colors cursor-pointer flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-display text-base font-semibold text-slate-900">
                        {athlete.name}
                      </h3>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {tDiscipline(athlete.primaryDiscipline)} · {athlete.category} ·{' '}
                        {t('agePrefix')} <span className="font-mono">{athlete.age}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenEditAthlete(athlete);
                        }}
                        className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                        aria-label={`Edit ${athlete.name}`}
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDeleteAthlete(athlete);
                        }}
                        className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                        aria-label={`Delete ${athlete.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {athlete.notes && (
                    <p className="mt-3 text-xs text-slate-600 line-clamp-2 leading-relaxed">
                      {athlete.notes}
                    </p>
                  )}
                </div>

                <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between text-xs gap-2">
                  <div className="font-mono text-slate-700 tabular-nums flex items-center gap-2">
                    <span>
                      {metrics.totalSessions} {t('sessionsWord')} ·{' '}
                      <span dir="ltr">
                        {metrics.latestMaxGradeIndex !== null
                          ? formatGrade(metrics.latestMaxGradeIndex, displayScale)
                          : t('noGrade')}
                      </span>
                    </span>
                    {cardPainCount > 0 && (
                      <span className="inline-flex items-center gap-1 text-red-700 font-sans font-semibold">
                        <AlertTriangle className="w-3 h-3" />
                        <span>
                          {cardPainCount} {t('painAlertsCount')}
                        </span>
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleCopyCode(athlete.inviteCode);
                    }}
                    className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-500 hover:text-blue-600 cursor-pointer"
                  >
                    <span dir="ltr">
                      {athlete.linkedUid ? t('linked') : athlete.inviteCode}
                    </span>
                    {!athlete.linkedUid &&
                      (copiedCode === athlete.inviteCode ? (
                        <Check className="w-3 h-3 text-emerald-600" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      ))}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
