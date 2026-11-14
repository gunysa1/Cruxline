import React, { useMemo, useState } from 'react';
import {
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
import { deleteAthleteProfile, updateAthleteProfile } from '../../firebase/firestoreService';
import type { AthleteProfile, BenchmarkType, TrainingSession } from '../../types/climbing';
import {
  BENCHMARK_PROTOCOLS,
  computeAthleteMetrics,
  formatGrade,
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
  const { team, athletes, sessions, benchmarks, mesocycles, displayScale } = useAuth();
  const { t, tDiscipline, tSessionType, tPhase, tDayName, tBenchmark, formatDate } = useLanguage();
  const [detailTab, setDetailTab] = useState<'sessions' | 'progress' | 'benchmarks' | 'plan'>(
    'sessions'
  );
  const [notesDraft, setNotesDraft] = useState('');
  const [editingNotesFor, setEditingNotesFor] = useState<string | null>(null);
  const [savingNotes, setSavingNotes] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [strengthType, setStrengthType] = useState<BenchmarkType>('max_hang_20mm');

  const selectedAthlete = useMemo(
    () => athletes.find((a) => a.id === selectedAthleteId) || null,
    [athletes, selectedAthleteId]
  );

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

                <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between text-xs">
                  <div className="font-mono text-slate-700 tabular-nums">
                    {metrics.totalSessions} {t('sessionsWord')} ·{' '}
                    <span dir="ltr">
                      {metrics.latestMaxGradeIndex !== null
                        ? formatGrade(metrics.latestMaxGradeIndex, displayScale)
                        : t('noGrade')}
                    </span>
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
