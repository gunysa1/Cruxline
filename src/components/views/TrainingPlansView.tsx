import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarPlus,
  Check,
  Download,
  Edit3,
  FileSpreadsheet,
  Play,
  Plus,
  Table2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import {
  deleteMesocycle,
  deleteTrainingSheet,
  saveMesocycle,
  saveTrainingSheet,
  updateTrainingSheetFeedback,
} from '../../firebase/firestoreService';
import type {
  Mesocycle,
  MesocyclePhase,
  MobilityProtocolType,
  SessionType,
  TrainingSheet,
  TrainingSheetRow,
  WeekDayPrescription,
} from '../../types/climbing';
import {
  createDefaultWeekDays,
  createId,
  daysAgoIso,
  MESOCYCLE_PHASES,
  SESSION_TYPES,
  todayIso,
} from '../../utils/climbing';
import {
  exportTrainingSheetToXlsx,
  extractExercisesFromDetails,
} from '../../utils/excelTrainingSheet';
import { ImportExcelSheetModal } from '../drawers/ImportExcelSheetModal';
import type { SessionPrefill } from '../drawers/LogSessionDrawer';
import { CampsAndStaffTab } from '../plans/CampsAndStaffTab';
import { MobilitySplitsTab } from '../plans/MobilitySplitsTab';
import { WeeklyCalendarTab } from '../plans/WeeklyCalendarTab';

interface TrainingPlansViewProps {
  onStartLoggedWorkout: (prefill: SessionPrefill) => void;
}

type PlanTabMode = 'calendar' | 'sheets' | 'mobility' | 'camps_staff' | 'weekly';

export function TrainingPlansView({ onStartLoggedWorkout }: TrainingPlansViewProps) {
  const {
    user,
    userAccount,
    team,
    athletes,
    mesocycles,
    trainingSheets,
    sheetFeedback,
    weeklyCalendars,
    mobilityProtocols,
    staffContacts,
    seasonMilestones,
  } = useAuth();
  const { lang, t, tSessionType, tPhase, tDayName, formatDate } = useLanguage();
  const isCoach = userAccount?.role === 'coach';

  const [viewMode, setViewMode] = useState<PlanTabMode>('calendar');

  // Sub-tab selection & external create triggers
  const [selectedCalendarId, setSelectedCalendarId] = useState('');
  const [calendarCreateTrigger, setCalendarCreateTrigger] = useState(0);
  const [calendarCreateCamp, setCalendarCreateCamp] = useState(false);

  const [selectedProtocolId, setSelectedProtocolId] = useState('');
  const [mobilityCreateType, setMobilityCreateType] = useState<MobilityProtocolType | null>(null);

  // Weekly Mesocycle state
  const [builderOpen, setBuilderOpen] = useState(false);
  const [editingCycle, setEditingCycle] = useState<Mesocycle | null>(null);
  const [selectedCycleId, setSelectedCycleId] = useState<string>('');
  const [title, setTitle] = useState(
    lang === 'he' ? 'בלוק כוח ובורד · 4 שבועות' : '4-Week Strength & Board Block'
  );
  const [phase, setPhase] = useState<MesocyclePhase>('Strength');
  const [startDate, setStartDate] = useState(todayIso());
  const [endDate, setEndDate] = useState(daysAgoIso(-27));
  const [targetAthleteId, setTargetAthleteId] = useState('all');
  const [notes, setNotes] = useState('');
  const [weekDays, setWeekDays] = useState<WeekDayPrescription[]>(createDefaultWeekDays());
  const [saving, setSaving] = useState(false);

  // Excel Training Matrix state
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [selectedSheetId, setSelectedSheetId] = useState<string>('');
  const [activeWeekIdx, setActiveWeekIdx] = useState(0);
  const [sheetEditorOpen, setSheetEditorOpen] = useState(false);
  const [editingSheet, setEditingSheet] = useState<TrainingSheet | null>(null);
  const [sheetTitle, setSheetTitle] = useState('');
  const [sheetStartLabel, setSheetStartLabel] = useState('');
  const [sheetTargetAthleteId, setSheetTargetAthleteId] = useState('all');
  const [sheetNotes, setSheetNotes] = useState('');
  const [sheetHasFeedbackCols, setSheetHasFeedbackCols] = useState(false);
  const [sheetWeekLabels, setSheetWeekLabels] = useState<string[]>([]);
  const [sheetRows, setSheetRows] = useState<TrainingSheetRow[]>([]);
  const [savingSheet, setSavingSheet] = useState(false);

  // Inline feedback edits on active dual-column matrix
  const [feedbackDraftRows, setFeedbackDraftRows] = useState<TrainingSheetRow[]>([]);
  const [feedbackDirty, setFeedbackDirty] = useState(false);
  const [savingFeedback, setSavingFeedback] = useState(false);
  const [feedbackSavedToast, setFeedbackSavedToast] = useState(false);

  const activeCycle =
    mesocycles.find((m) => m.id === selectedCycleId) || mesocycles[0] || null;
  const activeSheet =
    trainingSheets.find((s) => s.id === selectedSheetId) || trainingSheets[0] || null;
  // Athlete feedback lives in sheetFeedback/{sheetId}; fall back to legacy rows[].weekFeedback.
  const activeSheetFeedback = activeSheet
    ? sheetFeedback.find((f) => f.sheetId === activeSheet.id) || null
    : null;
  const activeSheetRows = useMemo(
    () =>
      activeSheet
        ? activeSheet.rows.map((r) => ({
            ...r,
            weekFeedback: activeSheetFeedback?.feedback?.[r.id] ?? r.weekFeedback,
          }))
        : [],
    [activeSheet, activeSheetFeedback]
  );

  useEffect(() => {
    if (!selectedCycleId && mesocycles.length > 0) {
      setSelectedCycleId(mesocycles[0].id);
    }
  }, [mesocycles, selectedCycleId]);

  useEffect(() => {
    if (!selectedSheetId && trainingSheets.length > 0) {
      setSelectedSheetId(trainingSheets[0].id);
      setActiveWeekIdx(0);
    }
  }, [trainingSheets, selectedSheetId]);

  useEffect(() => {
    if (activeSheet && activeWeekIdx >= activeSheet.weekLabels.length) {
      setActiveWeekIdx(0);
    }
  }, [activeSheet, activeWeekIdx]);

  useEffect(() => {
    if (activeSheet) {
      setFeedbackDraftRows(
        activeSheetRows.map((r) => ({
          ...r,
          weekTargets: [...r.weekTargets],
          weekFeedback: [...(r.weekFeedback || activeSheet.weekLabels.map(() => ''))],
        }))
      );
      setFeedbackDirty(false);
    } else {
      setFeedbackDraftRows([]);
    }
  }, [activeSheet, activeSheetRows]);

  const openNewBuilder = () => {
    setViewMode('weekly');
    setEditingCycle(null);
    setTitle(lang === 'he' ? 'בלוק כוח ובורד · 4 שבועות' : '4-Week Strength & Board Block');
    setPhase('Strength');
    setStartDate(todayIso());
    setEndDate(daysAgoIso(-27));
    setTargetAthleteId('all');
    setNotes(
      lang === 'he'
        ? 'דגש על גיוס אצבעות איכותי ומנוחות מלאות של 3 דקות בין ניסיונות מקסימום.'
        : 'Focus on high-quality finger recruitment and full 3-minute rests between limit attempts.'
    );
    setWeekDays(createDefaultWeekDays());
    setBuilderOpen(true);
  };

  const openEditBuilder = (cycle: Mesocycle) => {
    setEditingCycle(cycle);
    setTitle(cycle.title);
    setPhase(cycle.phase);
    setStartDate(cycle.startDate);
    setEndDate(cycle.endDate);
    setTargetAthleteId(cycle.targetAthleteId);
    setNotes(cycle.notes);
    setWeekDays(cycle.weekDays.map((d) => ({ ...d, drills: [...d.drills] })));
    setBuilderOpen(true);
  };

  const handleSaveCycle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !team) return;
    setSaving(true);
    try {
      const targetAth = athletes.find((a) => a.id === targetAthleteId);
      const assignedUids =
        targetAthleteId === 'all'
          ? athletes.map((a) => a.linkedUid).filter(Boolean)
          : targetAth?.linkedUid
            ? [targetAth.linkedUid]
            : [];

      const id = await saveMesocycle({
        existingId: editingCycle?.id,
        teamId: team.id,
        coachId: user.uid,
        title,
        phase,
        startDate,
        endDate,
        targetAthleteId,
        targetAthleteUid: targetAth?.linkedUid || '',
        assignedUids,
        notes,
        weekDays,
      });
      setSelectedCycleId(id);
      setBuilderOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCycle = async (id: string) => {
    if (!team) return;
    await deleteMesocycle(team.id, id);
    if (selectedCycleId === id) setSelectedCycleId('');
  };

  const updateDay = (idx: number, patch: Partial<WeekDayPrescription>) => {
    setWeekDays((prev) => prev.map((d, i) => (i === idx ? { ...d, ...patch } : d)));
  };

  // Excel Matrix Editor Handlers
  const openNewSheetEditor = () => {
    setViewMode('sheets');
    setEditingSheet(null);
    setSheetTitle(lang === 'he' ? 'תוכנית אימונים · בלוק כוח' : 'Strength & Conditioning Matrix');
    setSheetStartLabel(lang === 'he' ? 'התחלה 28.9' : '');
    setSheetTargetAthleteId('all');
    setSheetNotes('');
    setSheetHasFeedbackCols(false);
    setSheetWeekLabels(
      lang === 'he'
        ? ['שבוע 1', 'שבוע 2', 'שבוע 3', 'שבוע 4', 'שבוע 5']
        : ['Week 1', 'Week 2', 'Week 3', 'Week 4', 'Week 5']
    );
    setSheetRows([
      {
        id: createId('row'),
        category: lang === 'he' ? 'משיכות 1 (פעם בשבוע)' : 'Pulling 1 (1x/wk)',
        details: '',
        weekTargets: ['3', '4', '4', '2', '-'],
        weekFeedback: ['', '', '', '', ''],
        rowNote: '',
        rowType: 'exercise',
        linkedSessionType: 'Strength',
      },
      {
        id: createId('row'),
        category: lang === 'he' ? 'אצבעות' : 'Fingerboard',
        details: '',
        weekTargets: ['3', '4', '4', '2', '-'],
        weekFeedback: ['', '', '', '', ''],
        rowNote: '',
        rowType: 'exercise',
        linkedSessionType: 'Strength',
      },
    ]);
    setSheetEditorOpen(true);
  };

  const openEditSheetEditor = (sheet: TrainingSheet) => {
    setEditingSheet(sheet);
    setSheetTitle(sheet.title);
    setSheetStartLabel(sheet.startLabel);
    setSheetTargetAthleteId(sheet.targetAthleteId);
    setSheetNotes(sheet.notes);
    setSheetHasFeedbackCols(Boolean(sheet.hasFeedbackCols));
    setSheetWeekLabels([...sheet.weekLabels]);
    setSheetRows(
      sheet.rows.map((r) => ({
        ...r,
        weekTargets: [...r.weekTargets],
        weekFeedback: [...(r.weekFeedback || sheet.weekLabels.map(() => ''))],
      }))
    );
    setSheetEditorOpen(true);
  };

  const handleSaveSheet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !team) return;
    setSavingSheet(true);
    try {
      const targetAth = athletes.find((a) => a.id === sheetTargetAthleteId);
      const assignedUids =
        sheetTargetAthleteId === 'all'
          ? athletes.map((a) => a.linkedUid).filter(Boolean)
          : targetAth?.linkedUid
            ? [targetAth.linkedUid]
            : [];

      const id = await saveTrainingSheet({
        existingId: editingSheet?.id,
        teamId: team.id,
        coachId: user.uid,
        title: sheetTitle,
        startLabel: sheetStartLabel,
        targetAthleteId: sheetTargetAthleteId,
        targetAthleteUid: targetAth?.linkedUid || '',
        assignedUids,
        notes: sheetNotes,
        hasFeedbackCols: sheetHasFeedbackCols,
        weekLabels: sheetWeekLabels,
        rows: sheetRows,
      });
      setSelectedSheetId(id);
      setSheetEditorOpen(false);
    } finally {
      setSavingSheet(false);
    }
  };

  const handleDeleteSheet = async (id: string) => {
    if (!team) return;
    await deleteTrainingSheet(team.id, id);
    if (selectedSheetId === id) setSelectedSheetId('');
  };

  const handleFeedbackCellChange = (rowId: string, weekIdx: number, val: string) => {
    setFeedbackDraftRows((prev) =>
      prev.map((r) => {
        if (r.id !== rowId) return r;
        const next = [...(r.weekFeedback || activeSheet?.weekLabels.map(() => '') || [])];
        next[weekIdx] = val;
        return { ...r, weekFeedback: next };
      })
    );
    setFeedbackDirty(true);
    setFeedbackSavedToast(false);
  };

  const handleSaveFeedbackCols = async () => {
    if (!team || !activeSheet) return;
    setSavingFeedback(true);
    try {
      await updateTrainingSheetFeedback(
        team.id,
        activeSheet.id,
        activeSheet.weekLabels.length,
        feedbackDraftRows,
        isCoach
          ? undefined
          : {
              coachId: activeSheet.coachId,
              assignedUids: activeSheet.assignedUids,
              feedbackDocExists: Boolean(activeSheetFeedback),
            }
      );
      setFeedbackDirty(false);
      setFeedbackSavedToast(true);
      setTimeout(() => setFeedbackSavedToast(false), 2000);
    } finally {
      setSavingFeedback(false);
    }
  };

  const getTargetLabel = (id: string) => {
    if (id === 'all') return t('wholeSquad');
    return athletes.find((a) => a.id === id)?.name || t('colAthlete');
  };

  const campsAndStaffCount =
    weeklyCalendars.filter((c) => c.isCampMode).length +
    seasonMilestones.length +
    staffContacts.length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900 tracking-tight">
            {isCoach ? t('plansTitleCoach') : t('plansTitleAthlete')}
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            {isCoach ? t('plansDescCoach') : t('plansDescAthlete')}
          </p>
        </div>

        {isCoach && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setImportModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{t('importExcelBtn')}</span>
            </button>
            {viewMode === 'calendar' && (
              <button
                type="button"
                onClick={() => {
                  setCalendarCreateCamp(false);
                  setCalendarCreateTrigger((n) => n + 1);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('newCalendarWeekBtn')}</span>
              </button>
            )}
            {viewMode === 'sheets' && (
              <button
                type="button"
                onClick={openNewSheetEditor}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                <Table2 className="w-3.5 h-3.5" />
                <span>{t('newMatrixBtn')}</span>
              </button>
            )}
            {viewMode === 'mobility' && (
              <button
                type="button"
                onClick={() => setMobilityCreateType('mobility')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('newMobilityBtn')}</span>
              </button>
            )}
            {viewMode === 'weekly' && (
              <button
                type="button"
                onClick={openNewBuilder}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                <CalendarPlus className="w-3.5 h-3.5" />
                <span>{t('newMesocycle')}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Mode Switcher across all 5 planning workflows */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit max-w-full overflow-x-auto">
        {(
          [
            {
              id: 'calendar',
              label: `${t('tabWeeklyCalendar')} (${weeklyCalendars.length})`,
            },
            {
              id: 'sheets',
              label: `${t('tabTrainingMatrices')} (${trainingSheets.length})`,
            },
            {
              id: 'mobility',
              label: `${t('tabMobilitySplits')} (${mobilityProtocols.length})`,
            },
            {
              id: 'camps_staff',
              label: `${t('tabCampsAndStaff')} (${campsAndStaffCount})`,
            },
            {
              id: 'weekly',
              label: `${t('tabWeeklyDayPlans')} (${mesocycles.length})`,
            },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setViewMode(tab.id);
              setBuilderOpen(false);
              setSheetEditorOpen(false);
            }}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              viewMode === tab.id
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {viewMode === 'calendar' ? (
        <WeeklyCalendarTab
          selectedCalendarId={selectedCalendarId}
          onSelectCalendarId={setSelectedCalendarId}
          onStartLoggedWorkout={onStartLoggedWorkout}
          externalCreateTrigger={calendarCreateTrigger}
          externalCreateCamp={calendarCreateCamp}
        />
      ) : viewMode === 'mobility' ? (
        <MobilitySplitsTab
          selectedProtocolId={selectedProtocolId}
          onSelectProtocolId={setSelectedProtocolId}
          externalCreateType={mobilityCreateType}
          onHandledExternalCreate={() => setMobilityCreateType(null)}
        />
      ) : viewMode === 'camps_staff' ? (
        <CampsAndStaffTab
          onOpenCalendarWeek={(calId) => {
            setSelectedCalendarId(calId);
            setViewMode('calendar');
          }}
          onCreateCampWeek={() => {
            setCalendarCreateCamp(true);
            setCalendarCreateTrigger((n) => n + 1);
            setViewMode('calendar');
          }}
        />
      ) : viewMode === 'sheets' ? (
        sheetEditorOpen && isCoach ? (
          <form
            onSubmit={handleSaveSheet}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
          >
            <div className="flex items-center justify-between pb-4 border-b border-slate-200">
              <h2 className="font-display text-lg font-semibold text-slate-900">
                {editingSheet ? `${t('editMatrixTitle')} · ${editingSheet.title}` : t('createMatrixTitle')}
              </h2>
              <button
                type="button"
                onClick={() => setSheetEditorOpen(false)}
                className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                aria-label={t('cancel')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  {t('blockTitle')}
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={sheetTitle}
                  onChange={(e) => setSheetTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  {t('sheetStartLabel')}
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={sheetStartLabel}
                  onChange={(e) => setSheetStartLabel(e.target.value)}
                  placeholder={t('sheetStartPlaceholder')}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  {t('assignTo')}
                </label>
                <select
                  value={sheetTargetAthleteId}
                  onChange={(e) => setSheetTargetAthleteId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-900"
                >
                  <option value="all">
                    {t('wholeSquad')} ({athletes.length})
                  </option>
                  {athletes.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={sheetHasFeedbackCols}
                onChange={(e) => setSheetHasFeedbackCols(e.target.checked)}
                className="rounded border-slate-300 text-blue-600"
              />
              <span>{t('hasFeedbackColsToggle')}</span>
            </label>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (sheetWeekLabels.length >= 16) return;
                    const nextNum = sheetWeekLabels.length + 1;
                    setSheetWeekLabels((prev) => [
                      ...prev,
                      lang === 'he' ? `שבוע ${nextNum}` : `Week ${nextNum}`,
                    ]);
                    setSheetRows((prev) =>
                      prev.map((r) => ({
                        ...r,
                        weekTargets: [...r.weekTargets, ''],
                        weekFeedback: [...(r.weekFeedback || []), ''],
                      }))
                    );
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t('addWeekCol')}</span>
                </button>
                {sheetWeekLabels.length > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSheetWeekLabels((prev) => prev.slice(0, -1));
                      setSheetRows((prev) =>
                        prev.map((r) => ({
                          ...r,
                          weekTargets: r.weekTargets.slice(0, -1),
                          weekFeedback: (r.weekFeedback || []).slice(0, -1),
                        }))
                      );
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-600 hover:text-red-600 cursor-pointer"
                  >
                    {t('removeWeekCol')}
                  </button>
                )}
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() =>
                    setSheetRows((prev) => [
                      ...prev,
                      {
                        id: createId('sec'),
                        category: lang === 'he' ? 'כוח חדר כושר' : 'Gym Strength Block',
                        details: '',
                        weekTargets: sheetWeekLabels.map(() => ''),
                        weekFeedback: sheetWeekLabels.map(() => ''),
                        rowNote: '',
                        rowType: 'section',
                        linkedSessionType: 'Strength',
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t('addSectionHeaderRow')}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setSheetRows((prev) => [
                      ...prev,
                      {
                        id: createId('row'),
                        category: '',
                        details: '',
                        weekTargets: sheetWeekLabels.map(() => ''),
                        weekFeedback: sheetWeekLabels.map(() => ''),
                        rowNote: '',
                        rowType: 'exercise',
                        linkedSessionType: 'Strength',
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t('addTrainingRow')}</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-start border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                    <th className="py-2 px-3 text-start min-w-[160px]">{t('sheetCategoryCol')}</th>
                    <th className="py-2 px-3 text-start min-w-[240px]">{t('sheetDetailsCol')}</th>
                    <th className="py-2 px-2 text-start min-w-[130px]">{t('sheetLinkedType')}</th>
                    {sheetWeekLabels.map((wl, wIdx) => (
                      <th key={wIdx} className="py-2 px-2 text-center min-w-[95px]">
                        <input
                          type="text"
                          value={wl}
                          onChange={(e) => {
                            const val = e.target.value;
                            setSheetWeekLabels((prev) =>
                              prev.map((item, idx) => (idx === wIdx ? val : item))
                            );
                          }}
                          className="w-full bg-transparent text-center font-semibold text-slate-800 border-b border-slate-300 focus:border-blue-600 focus:outline-none pb-0.5"
                        />
                      </th>
                    ))}
                    <th className="py-2 px-2 text-start min-w-[140px]">{t('rowNoteHeader')}</th>
                    <th className="py-2 px-2 w-10" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {sheetRows.map((row) => (
                    <tr
                      key={row.id}
                      className={`align-top ${row.rowType === 'section' ? 'bg-slate-50' : ''}`}
                    >
                      <td className="p-2">
                        <input
                          type="text"
                          value={row.category}
                          onChange={(e) =>
                            setSheetRows((prev) =>
                              prev.map((r) =>
                                r.id === row.id ? { ...r, category: e.target.value } : r
                              )
                            )
                          }
                          className="w-full px-2 py-1.5 rounded border border-slate-200 bg-white text-xs font-medium text-slate-900"
                        />
                      </td>
                      <td className="p-2">
                        {row.rowType === 'section' ? (
                          <div className="py-1.5 px-2 text-[11px] font-semibold text-slate-500">
                            {t('rowTypeSection')}
                          </div>
                        ) : (
                          <textarea
                            rows={Math.min(5, Math.max(2, row.details.split('\n').length))}
                            value={row.details}
                            onChange={(e) =>
                              setSheetRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id ? { ...r, details: e.target.value } : r
                                )
                              )
                            }
                            className="w-full px-2 py-1.5 rounded border border-slate-200 text-xs text-slate-800"
                          />
                        )}
                      </td>
                      <td className="p-2">
                        {row.rowType !== 'section' && (
                          <select
                            value={row.linkedSessionType}
                            onChange={(e) =>
                              setSheetRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id
                                    ? { ...r, linkedSessionType: e.target.value as SessionType }
                                    : r
                                )
                              )
                            }
                            className="w-full px-2 py-1.5 rounded border border-slate-200 bg-white text-xs text-slate-800"
                          >
                            {SESSION_TYPES.map((st) => (
                              <option key={st} value={st}>
                                {tSessionType(st)}
                              </option>
                            ))}
                          </select>
                        )}
                      </td>
                      {sheetWeekLabels.map((_, wIdx) => (
                        <td key={wIdx} className="p-2">
                          {row.rowType !== 'section' && (
                            <input
                              type="text"
                              dir="ltr"
                              value={row.weekTargets[wIdx] ?? ''}
                              onChange={(e) => {
                                const val = e.target.value;
                                setSheetRows((prev) =>
                                  prev.map((r) => {
                                    if (r.id !== row.id) return r;
                                    const next = [...r.weekTargets];
                                    next[wIdx] = val;
                                    return { ...r, weekTargets: next };
                                  })
                                );
                              }}
                              className="w-full px-2 py-1.5 rounded border border-slate-200 text-center font-mono text-xs text-slate-900 tabular-nums"
                            />
                          )}
                        </td>
                      ))}
                      <td className="p-2">
                        {row.rowType !== 'section' && (
                          <input
                            type="text"
                            maxLength={200}
                            value={row.rowNote || ''}
                            onChange={(e) =>
                              setSheetRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id ? { ...r, rowNote: e.target.value } : r
                                )
                              )
                            }
                            className="w-full px-2 py-1.5 rounded border border-slate-200 text-xs text-slate-700"
                          />
                        )}
                      </td>
                      <td className="p-2 text-center">
                        <button
                          type="button"
                          onClick={() =>
                            setSheetRows((prev) =>
                              prev.length > 1 ? prev.filter((r) => r.id !== row.id) : prev
                            )
                          }
                          className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                          aria-label="Remove row"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                {t('sheetNotesLabel')}
              </label>
              <textarea
                rows={2}
                maxLength={1500}
                value={sheetNotes}
                onChange={(e) => setSheetNotes(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setSheetEditorOpen(false)}
                className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                {t('cancel')}
              </button>
              <button
                type="submit"
                disabled={savingSheet}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{savingSheet ? t('saving') : t('saveMatrixBtn')}</span>
              </button>
            </div>
          </form>
        ) : trainingSheets.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
            <FileSpreadsheet className="w-8 h-8 text-slate-400 mx-auto mb-3" />
            <h3 className="font-display text-base font-semibold text-slate-900">
              {t('noSheetsTitle')}
            </h3>
            <p className="text-xs text-slate-500 mt-1 max-w-lg mx-auto leading-relaxed">
              {isCoach ? t('noSheetsDescCoach') : t('noSheetsDescAthlete')}
            </p>
            {isCoach && (
              <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setImportModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{t('importFirstSheet')}</span>
                </button>
                <button
                  type="button"
                  onClick={openNewSheetEditor}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <Table2 className="w-3.5 h-3.5" />
                  <span>{t('newMatrixBtn')}</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-5">
            {trainingSheets.length > 1 && (
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto w-fit max-w-full">
                {trainingSheets.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setSelectedSheetId(s.id);
                      setActiveWeekIdx(0);
                    }}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      activeSheet?.id === s.id
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {s.title}
                  </button>
                ))}
              </div>
            )}

            {activeSheet && (
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="p-6 border-b border-slate-200 flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <h2 className="font-display text-xl font-semibold text-slate-900">
                      {activeSheet.title}
                    </h2>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span>{getTargetLabel(activeSheet.targetAthleteId)}</span>
                      {activeSheet.startLabel && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-blue-600">
                            {activeSheet.startLabel}
                          </span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {activeSheet.rows.length} {t('rowsCountWord')} ·{' '}
                        {activeSheet.weekLabels.length} {t('weeksCountWord')}
                      </span>
                    </div>
                    {activeSheet.notes && (
                      <p className="text-sm text-slate-600 mt-3 max-w-3xl">{activeSheet.notes}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        exportTrainingSheetToXlsx({ ...activeSheet, rows: activeSheetRows }, {
                          categoryHeader: t('sheetCategoryCol'),
                          detailsHeader: t('sheetDetailsCol'),
                          feedbackHeader: t('feedbackColHeader'),
                          notesHeader: t('rowNoteHeader'),
                          rtl: lang === 'he',
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{t('exportXlsxBtn')}</span>
                    </button>
                    {isCoach && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditSheetEditor(activeSheet)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>{t('editMatrixBtn')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteSheet(activeSheet.id)}
                          className="p-2 rounded-lg border border-slate-200 text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                          aria-label={t('deleteSession')}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Active Week Selector Bar + Inline Feedback Save */}
                <div className="px-6 py-3 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="text-xs font-medium text-slate-600">{t('sheetActiveWeek')}</span>
                    <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 rounded-lg overflow-x-auto max-w-full">
                      {activeSheet.weekLabels.map((wl, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setActiveWeekIdx(idx)}
                          className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                            activeWeekIdx === idx
                              ? 'bg-white text-blue-700 shadow-sm'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {wl}
                        </button>
                      ))}
                    </div>
                  </div>

                  {activeSheet.hasFeedbackCols && (feedbackDirty || feedbackSavedToast) && (
                    <button
                      type="button"
                      disabled={savingFeedback}
                      onClick={() => void handleSaveFeedbackCols()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>
                        {savingFeedback
                          ? t('saving')
                          : feedbackSavedToast
                            ? t('feedbackSaved')
                            : t('saveMatrixFeedbackBtn')}
                      </span>
                    </button>
                  )}
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-start border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                        <th className="py-3 px-4 text-start min-w-[170px]">
                          {t('sheetCategoryCol')}
                        </th>
                        <th className="py-3 px-4 text-start min-w-[260px]">
                          {t('sheetDetailsCol')}
                        </th>
                        {activeSheet.weekLabels.map((wl, idx) => (
                          <React.Fragment key={idx}>
                            <th
                              onClick={() => setActiveWeekIdx(idx)}
                              className={`py-3 px-3 text-center whitespace-nowrap cursor-pointer transition-colors ${
                                activeWeekIdx === idx
                                  ? 'bg-blue-50 text-blue-700'
                                  : 'text-slate-600 hover:bg-slate-100'
                              }`}
                            >
                              {wl}
                            </th>
                            {activeSheet.hasFeedbackCols && (
                              <th
                                onClick={() => setActiveWeekIdx(idx)}
                                className={`py-3 px-2 text-start whitespace-nowrap min-w-[130px] cursor-pointer ${
                                  activeWeekIdx === idx ? 'bg-blue-50/50 text-blue-700' : 'text-slate-500'
                                }`}
                              >
                                {t('feedbackColHeader')}
                              </th>
                            )}
                          </React.Fragment>
                        ))}
                        <th className="py-3 px-4 text-end whitespace-nowrap">{t('colAction')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {(activeSheet.hasFeedbackCols ? feedbackDraftRows : activeSheet.rows).map(
                        (row) => {
                          if (row.rowType === 'section') {
                            const totalCols =
                              3 +
                              activeSheet.weekLabels.length *
                                (activeSheet.hasFeedbackCols ? 2 : 1);
                            return (
                              <tr key={row.id} className="bg-slate-50 border-y border-slate-200">
                                <td
                                  colSpan={totalCols}
                                  className="py-2.5 px-4 font-display text-xs font-semibold text-slate-800"
                                >
                                  {row.category}
                                </td>
                              </tr>
                            );
                          }

                          const activeWeekValue = row.weekTargets[activeWeekIdx] ?? '';
                          return (
                            <tr key={row.id} className="hover:bg-slate-50/70 align-top">
                              <td className="py-3.5 px-4">
                                <div className="font-semibold text-slate-900">{row.category}</div>
                                <div className="text-[11px] text-slate-400 mt-0.5">
                                  {tSessionType(row.linkedSessionType)}
                                </div>
                              </td>
                              <td className="py-3.5 px-4 text-slate-700 whitespace-pre-line leading-relaxed max-w-md">
                                <div>{row.details || '—'}</div>
                                {row.rowNote && (
                                  <div className="mt-1.5 text-[11px] text-blue-700 font-medium">
                                    {row.rowNote}
                                  </div>
                                )}
                              </td>
                              {activeSheet.weekLabels.map((_, idx) => (
                                <React.Fragment key={idx}>
                                  <td
                                    onClick={() => setActiveWeekIdx(idx)}
                                    className={`py-3.5 px-3 text-center font-mono tabular-nums cursor-pointer ${
                                      activeWeekIdx === idx
                                        ? 'bg-blue-50/60 font-semibold text-blue-800'
                                        : 'text-slate-700'
                                    }`}
                                  >
                                    <span dir="ltr">{row.weekTargets[idx] || '—'}</span>
                                  </td>
                                  {activeSheet.hasFeedbackCols && (
                                    <td
                                      onClick={() => setActiveWeekIdx(idx)}
                                      className={`py-2.5 px-2 ${
                                        activeWeekIdx === idx ? 'bg-blue-50/30' : ''
                                      }`}
                                    >
                                      <input
                                        type="text"
                                        maxLength={120}
                                        value={row.weekFeedback?.[idx] ?? ''}
                                        onChange={(e) =>
                                          handleFeedbackCellChange(row.id, idx, e.target.value)
                                        }
                                        placeholder={t('inlineFeedbackPlaceholder')}
                                        className="w-full min-w-[115px] px-2 py-1 rounded border border-slate-200 bg-white text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-600"
                                      />
                                    </td>
                                  )}
                                </React.Fragment>
                              ))}
                              <td className="py-3.5 px-4 text-end whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const items = extractExercisesFromDetails(
                                      row.category,
                                      row.details,
                                      activeWeekValue
                                    );
                                    onStartLoggedWorkout({
                                      athleteId:
                                        activeSheet.targetAthleteId !== 'all'
                                          ? activeSheet.targetAthleteId
                                          : !isCoach
                                            ? userAccount?.athleteId
                                            : undefined,
                                      sessionType: row.linkedSessionType,
                                      durationMinutes:
                                        row.linkedSessionType === 'Endurance' ? 45 : 60,
                                      exercises: items,
                                    });
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-800 hover:bg-slate-100 cursor-pointer"
                                >
                                  <Play className="w-3 h-3 text-blue-600 rtl:rotate-180" />
                                  <span>{t('logWeekRow')}</span>
                                </button>
                              </td>
                            </tr>
                          );
                        }
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )
      ) : builderOpen && isCoach ? (
        <form
          onSubmit={handleSaveCycle}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-6"
        >
          <div className="flex items-center justify-between pb-4 border-b border-slate-200">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              {editingCycle ? `${t('editMesocycle')} · ${editingCycle.title}` : t('createMesocycle')}
            </h2>
            <button
              type="button"
              onClick={() => setBuilderOpen(false)}
              className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              aria-label="Close builder"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="lg:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                {t('blockTitle')}
              </label>
              <input
                type="text"
                required
                maxLength={100}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                {t('phaseLabel')}
              </label>
              <select
                value={phase}
                onChange={(e) => setPhase(e.target.value as MesocyclePhase)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-900"
              >
                {MESOCYCLE_PHASES.map((p) => (
                  <option key={p} value={p}>
                    {tPhase(p)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                {t('assignTo')}
              </label>
              <select
                value={targetAthleteId}
                onChange={(e) => setTargetAthleteId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-900"
              >
                <option value="all">
                  {t('wholeSquad')} ({athletes.length})
                </option>
                {athletes.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  {t('startLabel')}
                </label>
                <input
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full px-2 py-2 rounded-lg border border-slate-200 font-mono text-xs text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  {t('endLabel')}
                </label>
                <input
                  type="date"
                  required
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-2 py-2 rounded-lg border border-slate-200 font-mono text-xs text-slate-900"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              {t('cycleNotesLabel')}
            </label>
            <textarea
              rows={2}
              maxLength={1200}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
            {weekDays.map((day, idx) => (
              <div
                key={day.dayIndex}
                className={`p-4 rounded-xl border space-y-3 ${
                  day.isRestDay ? 'border-slate-200 bg-slate-50' : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-900">
                    {tDayName(day.dayIndex)}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      updateDay(idx, {
                        isRestDay: !day.isRestDay,
                        focus: !day.isRestDay ? 'Rest' : 'Limit Bouldering',
                      })
                    }
                    className={`px-2 py-1 rounded text-[11px] font-medium cursor-pointer ${
                      day.isRestDay
                        ? 'bg-slate-200 text-slate-700'
                        : 'bg-blue-50 text-blue-700'
                    }`}
                  >
                    {day.isRestDay ? t('restDay') : t('trainingDay')}
                  </button>
                </div>

                {!day.isRestDay && (
                  <>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">
                        {t('sessionFocus')}
                      </label>
                      <select
                        value={day.focus === 'Rest' ? 'Limit Bouldering' : day.focus}
                        onChange={(e) => updateDay(idx, { focus: e.target.value as SessionType })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-900"
                      >
                        {SESSION_TYPES.map((st) => (
                          <option key={st} value={st}>
                            {tSessionType(st)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          {t('minShort')}
                        </label>
                        <input
                          type="number"
                          min={10}
                          max={360}
                          value={day.targetDurationMin}
                          onChange={(e) =>
                            updateDay(idx, { targetDurationMin: Number(e.target.value) || 60 })
                          }
                          className="w-full px-2 py-1 rounded border border-slate-200 font-mono text-xs text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          {t('rpeMin')}
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={10}
                          value={day.targetRpeMin}
                          onChange={(e) =>
                            updateDay(idx, { targetRpeMin: Number(e.target.value) || 5 })
                          }
                          className="w-full px-2 py-1 rounded border border-slate-200 font-mono text-xs text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          {t('rpeMax')}
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={10}
                          value={day.targetRpeMax}
                          onChange={(e) =>
                            updateDay(idx, { targetRpeMax: Number(e.target.value) || 8 })
                          }
                          className="w-full px-2 py-1 rounded border border-slate-200 font-mono text-xs text-slate-900"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">
                        {t('drillsComma')}
                      </label>
                      <input
                        type="text"
                        value={day.drills.join(', ')}
                        onChange={(e) =>
                          updateDay(idx, {
                            drills: e.target.value
                              .split(',')
                              .map((s) => s.trim())
                              .filter(Boolean),
                          })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-900"
                      />
                    </div>
                  </>
                )}

                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">
                    {t('dayNotes')}
                  </label>
                  <input
                    type="text"
                    value={day.notes}
                    onChange={(e) => updateDay(idx, { notes: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-900"
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setBuilderOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              {t('cancel')}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{saving ? t('saving') : t('saveMesocycle')}</span>
            </button>
          </div>
        </form>
      ) : mesocycles.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <h3 className="font-display text-base font-semibold text-slate-900">
            {t('noMesocyclesTitle')}
          </h3>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            {isCoach ? t('noMesocyclesDescCoach') : t('noMesocyclesDescAthlete')}
          </p>
          {isCoach && (
            <button
              type="button"
              onClick={openNewBuilder}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 cursor-pointer"
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              <span>{t('createFirstMesocycle')}</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {mesocycles.length > 1 && (
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto w-fit max-w-full">
              {mesocycles.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelectedCycleId(m.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    activeCycle?.id === m.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {m.title}
                </button>
              ))}
            </div>
          )}

          {activeCycle && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-200">
                <div>
                  <h2 className="font-display text-xl font-semibold text-slate-900">
                    {activeCycle.title}
                  </h2>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-medium text-blue-600">
                      {tPhase(activeCycle.phase)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{getTargetLabel(activeCycle.targetAthleteId)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">
                      {formatDate(activeCycle.startDate)} – {formatDate(activeCycle.endDate)}
                    </span>
                  </div>
                  {activeCycle.notes && (
                    <p className="text-sm text-slate-600 mt-3 max-w-3xl">{activeCycle.notes}</p>
                  )}
                </div>

                {isCoach && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEditBuilder(activeCycle)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>{t('editPlan')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteCycle(activeCycle.id)}
                      className="p-2 rounded-lg border border-slate-200 text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                      aria-label="Delete mesocycle"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                {activeCycle.weekDays.map((day) => (
                  <div
                    key={day.dayIndex}
                    className={`p-4 rounded-xl border flex flex-col justify-between ${
                      day.isRestDay ? 'border-slate-200 bg-slate-50/70' : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-900">
                          {tDayName(day.dayIndex)}
                        </span>
                        <span dir="ltr" className="font-mono text-slate-500">
                          {day.isRestDay ? t('restWord') : `${day.targetDurationMin}m`}
                        </span>
                      </div>

                      <div
                        className={`text-sm font-semibold mt-2 ${
                          day.isRestDay ? 'text-slate-500' : 'text-blue-600'
                        }`}
                      >
                        {day.focus === 'Rest' ? t('restWord') : tSessionType(day.focus)}
                      </div>

                      {!day.isRestDay && (
                        <div className="text-xs font-mono text-slate-500 mt-0.5 tabular-nums">
                          {t('targetRpePrefix')}{' '}
                          <span dir="ltr">
                            {day.targetRpeMin}–{day.targetRpeMax}
                          </span>
                        </div>
                      )}

                      {day.drills.length > 0 && (
                        <ul className="mt-3 space-y-1 text-xs text-slate-700">
                          {day.drills.map((dr, i) => (
                            <li key={i}>· {dr}</li>
                          ))}
                        </ul>
                      )}

                      {day.notes && (
                        <p className="mt-3 text-xs text-slate-500 leading-relaxed">{day.notes}</p>
                      )}
                    </div>

                    {!day.isRestDay && (
                      <button
                        type="button"
                        onClick={() =>
                          onStartLoggedWorkout({
                            athleteId:
                              activeCycle.targetAthleteId !== 'all'
                                ? activeCycle.targetAthleteId
                                : !isCoach
                                  ? userAccount?.athleteId
                                  : undefined,
                            sessionType: day.focus === 'Rest' ? 'Limit Bouldering' : day.focus,
                            durationMinutes: day.targetDurationMin,
                            drills: day.drills,
                          })
                        }
                        className="mt-4 w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
                      >
                        <Play className="w-3 h-3 text-blue-600 rtl:rotate-180" />
                        <span>{t('logThisWorkout')}</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <ImportExcelSheetModal
        open={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        onImported={({ targetTab, targetId }) => {
          setViewMode(targetTab);
          if (targetTab === 'calendar' && targetId) {
            setSelectedCalendarId(targetId);
          } else if (targetTab === 'sheets' && targetId) {
            setSelectedSheetId(targetId);
            setActiveWeekIdx(0);
          } else if (targetTab === 'mobility' && targetId) {
            setSelectedProtocolId(targetId);
          }
        }}
      />
    </div>
  );
}
