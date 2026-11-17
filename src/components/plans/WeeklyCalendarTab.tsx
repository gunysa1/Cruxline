import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  Edit3,
  Play,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { buildCoachInlineDays, mergeAthleteDays } from '../../planner/legacy';
import { useLanguage } from '../../context/LanguageContext';
import {
  deleteWeeklyCalendar,
  saveWeeklyCalendar,
  updateCalendarDaysOnly,
} from '../../firebase/firestoreService';
import type { WeeklyCalendarBlock, WeeklyCalendarDay } from '../../types/climbing';
import { daysAgoIso, todayIso } from '../../utils/climbing';
import { extractExercisesFromDetails, inferSessionType } from '../../utils/excelTrainingSheet';
import type { SessionPrefill } from '../drawers/LogSessionDrawer';

interface WeeklyCalendarTabProps {
  selectedCalendarId: string;
  onSelectCalendarId: (id: string) => void;
  onStartLoggedWorkout: (prefill: SessionPrefill) => void;
  externalCreateTrigger?: number;
  externalCreateCamp?: boolean;
}

function buildEmptyDays(startDate: string): WeeklyCalendarDay[] {
  return Array.from({ length: 7 }, (_, dayIdx) => ({
    dayIndex: dayIdx,
    date: daysAgoIso(-dayIdx, startDate),
    blocks: [],
    amSession: '',
    pmSession: '',
    gradeRange: '',
    dailyGoal: '',
    athleteSummary: '',
    hasPainFlag: false,
    painNote: '',
  }));
}

export function WeeklyCalendarTab({
  selectedCalendarId,
  onSelectCalendarId,
  onStartLoggedWorkout,
  externalCreateTrigger = 0,
  externalCreateCamp = false,
}: WeeklyCalendarTabProps) {
  const { user, userAccount, team, athletes, weeklyCalendars, athleteDays } = useAuth();
  const { lang, t, tCalendarDayName, formatDate, formatShort } = useLanguage();
  const isCoach = userAccount?.role === 'coach';

  const [athleteFilter, setAthleteFilter] = useState<string>('all');
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingCal, setEditingCal] = useState<WeeklyCalendarBlock | null>(null);

  // Editor form state
  const [title, setTitle] = useState('');
  const [startDate, setStartDate] = useState(todayIso());
  const [targetAthleteId, setTargetAthleteId] = useState('all');
  const [isCampMode, setIsCampMode] = useState(false);
  const [weeklyGoals, setWeeklyGoals] = useState('');
  const [weeklyCoachNotes, setWeeklyCoachNotes] = useState('');
  const [weeklyStrengthSummary, setWeeklyStrengthSummary] = useState('');
  const [formDays, setFormDays] = useState<WeeklyCalendarDay[]>(() => buildEmptyDays(todayIso()));
  const [saving, setSaving] = useState(false);

  // Inline day feedback state
  const [draftDays, setDraftDays] = useState<WeeklyCalendarDay[]>([]);
  const [dirtyDayIdx, setDirtyDayIdx] = useState<number | null>(null);
  const [savingDayIdx, setSavingDayIdx] = useState<number | null>(null);
  const [savedDayIdx, setSavedDayIdx] = useState<number | null>(null);

  const filteredCalendars = useMemo(() => {
    if (!isCoach || athleteFilter === 'all') return weeklyCalendars;
    return weeklyCalendars.filter(
      (c) => c.targetAthleteId === athleteFilter || c.targetAthleteId === 'all'
    );
  }, [weeklyCalendars, isCoach, athleteFilter]);

  const activeCalendar =
    filteredCalendars.find((c) => c.id === selectedCalendarId) || filteredCalendars[0] || null;

  // Whose athleteDays apply to the active calendar: the athlete themself, or for a
  // coach the calendar's target athlete (or the filtered athlete on a squad calendar).
  const dayOwnerAthleteId = !activeCalendar
    ? null
    : !isCoach
      ? userAccount?.athleteId || null
      : activeCalendar.targetAthleteId !== 'all'
        ? activeCalendar.targetAthleteId
        : athleteFilter !== 'all'
          ? athleteFilter
          : null;

  const ownerAthleteDays = useMemo(
    () => (dayOwnerAthleteId ? athleteDays.filter((d) => d.athleteId === dayOwnerAthleteId) : []),
    [athleteDays, dayOwnerAthleteId]
  );

  // Calendar days with athlete-written athleteDays merged over the legacy fields.
  const mergedDays = useMemo(
    () => (activeCalendar ? mergeAthleteDays(activeCalendar.days, ownerAthleteDays) : []),
    [activeCalendar, ownerAthleteDays]
  );

  useEffect(() => {
    if (activeCalendar) {
      setDraftDays(
        mergedDays.map((d) => ({
          ...d,
          blocks: [...d.blocks],
        }))
      );
      setDirtyDayIdx(null);
    } else {
      setDraftDays([]);
    }
  }, [activeCalendar, mergedDays]);

  useEffect(() => {
    if (externalCreateTrigger > 0 && isCoach) {
      openNewEditor(externalCreateCamp);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalCreateTrigger]);

  const openNewEditor = (campDefault = false) => {
    const start = todayIso();
    setEditingCal(null);
    setTitle(
      lang === 'he'
        ? campDefault
          ? 'שבוע מחנה אימונים'
          : 'תוכנית שבועית'
        : campDefault
          ? 'Training Camp Week'
          : 'Weekly Plan'
    );
    setStartDate(start);
    setTargetAthleteId(athleteFilter !== 'all' ? athleteFilter : athletes[0]?.id || 'all');
    setIsCampMode(campDefault);
    setWeeklyGoals('');
    setWeeklyCoachNotes('');
    setWeeklyStrengthSummary('');
    setFormDays(buildEmptyDays(start));
    setEditorOpen(true);
  };

  const openEditEditor = (cal: WeeklyCalendarBlock) => {
    setEditingCal(cal);
    setTitle(cal.title);
    setStartDate(cal.startDate);
    setTargetAthleteId(cal.targetAthleteId);
    setIsCampMode(cal.isCampMode);
    setWeeklyGoals(cal.weeklyGoals);
    setWeeklyCoachNotes(cal.weeklyCoachNotes);
    setWeeklyStrengthSummary(cal.weeklyStrengthSummary);
    setFormDays(cal.days.map((d) => ({ ...d, blocks: [...d.blocks] })));
    setEditorOpen(true);
  };

  const handleStartDateChange = (nextStart: string) => {
    setStartDate(nextStart);
    if (/^\d{4}-\d{2}-\d{2}$/.test(nextStart)) {
      setFormDays((prev) =>
        prev.map((d, idx) => ({
          ...d,
          date: daysAgoIso(-idx, nextStart),
        }))
      );
    }
  };

  const handleSaveCalendar = async (e: React.FormEvent) => {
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

      const id = await saveWeeklyCalendar({
        existingId: editingCal?.id,
        teamId: team.id,
        coachId: user.uid,
        title,
        startDate,
        endDate: daysAgoIso(-6, startDate),
        targetAthleteId,
        targetAthleteUid: targetAth?.linkedUid || '',
        assignedUids,
        isCampMode,
        weeklyGoals,
        weeklyCoachNotes,
        weeklyStrengthSummary,
        days: formDays,
      });
      onSelectCalendarId(id);
      setEditorOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCalendar = async (id: string) => {
    if (!team) return;
    await deleteWeeklyCalendar(team.id, id);
    if (selectedCalendarId === id) onSelectCalendarId('');
  };

  const updateInlineDay = (dayIdx: number, patch: Partial<WeeklyCalendarDay>) => {
    setDraftDays((prev) => prev.map((d, i) => (i === dayIdx ? { ...d, ...patch } : d)));
    setDirtyDayIdx(dayIdx);
    if (savedDayIdx === dayIdx) setSavedDayIdx(null);
  };

  const handleSaveInlineDay = async (dayIdx: number) => {
    if (!team || !activeCalendar) return;
    if (!isCoach && (!user || !userAccount?.athleteId)) return;
    setSavingDayIdx(dayIdx);
    try {
      await updateCalendarDaysOnly(
        team.id,
        activeCalendar.id,
        activeCalendar.startDate,
        // Coach writes the shared legacy days: never with athlete overlay values.
        isCoach ? buildCoachInlineDays(activeCalendar.days, draftDays, ownerAthleteDays) : draftDays,
        isCoach || !user || !userAccount?.athleteId
          ? undefined
          : {
              coachId: activeCalendar.coachId,
              athleteId: userAccount.athleteId,
              athleteUid: user.uid,
              baselineDays: mergedDays,
              existingDates: new Set(ownerAthleteDays.map((d) => d.date)),
            }
      );
      setDirtyDayIdx(null);
      setSavedDayIdx(dayIdx);
      setTimeout(() => {
        setSavedDayIdx((curr) => (curr === dayIdx ? null : curr));
      }, 2000);
    } finally {
      setSavingDayIdx(null);
    }
  };

  const getTargetLabel = (id: string) => {
    if (id === 'all') return t('wholeSquad');
    return athletes.find((a) => a.id === id)?.name || t('colAthlete');
  };

  if (editorOpen && isCoach) {
    return (
      <form
        onSubmit={handleSaveCalendar}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-6"
      >
        <div className="flex items-center justify-between pb-4 border-b border-slate-200">
          <h2 className="font-display text-lg font-semibold text-slate-900">
            {editingCal ? `${t('editCalendarWeekBtn')} · ${editingCal.title}` : t('newCalendarWeekBtn')}
          </h2>
          <button
            type="button"
            onClick={() => setEditorOpen(false)}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            aria-label={t('cancel')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              {t('calendarWeekTitle')}
            </label>
            <input
              type="text"
              required
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              {t('calendarStartDate')}
            </label>
            <input
              type="date"
              required
              value={startDate}
              onChange={(e) => handleStartDateChange(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono text-sm text-slate-900"
            />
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
        </div>

        <label className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 bg-slate-50/70 cursor-pointer">
          <input
            type="checkbox"
            checked={isCampMode}
            onChange={(e) => setIsCampMode(e.target.checked)}
            className="mt-0.5 rounded border-slate-300 text-blue-600"
          />
          <div>
            <div className="text-xs font-semibold text-slate-900">{t('campModeToggle')}</div>
            <div className="text-[11px] text-slate-500">{t('campModeDesc')}</div>
          </div>
        </label>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              {t('weeklyCoachNotesLabel')}
            </label>
            <textarea
              rows={2}
              maxLength={2000}
              value={weeklyCoachNotes}
              onChange={(e) => setWeeklyCoachNotes(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              {t('weeklyGoalsLabel')}
            </label>
            <textarea
              rows={2}
              maxLength={2000}
              value={weeklyGoals}
              onChange={(e) => setWeeklyGoals(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              {t('weeklyStrengthSummaryLabel')}
            </label>
            <textarea
              rows={2}
              maxLength={2000}
              value={weeklyStrengthSummary}
              onChange={(e) => setWeeklyStrengthSummary(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
          {formDays.map((day, idx) => (
            <div key={day.dayIndex} className="p-4 rounded-xl border border-slate-200 bg-white space-y-2.5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <span className="text-xs font-semibold text-slate-900">
                  {tCalendarDayName(day.dayIndex)}
                </span>
                <span dir="ltr" className="font-mono text-[11px] text-slate-500 tabular-nums">
                  {formatShort(day.date)}
                </span>
              </div>

              {isCampMode ? (
                <>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">
                      {t('amSessionLabel')}
                    </label>
                    <input
                      type="text"
                      value={day.amSession}
                      onChange={(e) =>
                        setFormDays((prev) =>
                          prev.map((d, i) => (i === idx ? { ...d, amSession: e.target.value } : d))
                        )
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">
                      {t('pmSessionLabel')}
                    </label>
                    <input
                      type="text"
                      value={day.pmSession}
                      onChange={(e) =>
                        setFormDays((prev) =>
                          prev.map((d, i) => (i === idx ? { ...d, pmSession: e.target.value } : d))
                        )
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">
                      {t('gradeRangeLabel')}
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={day.gradeRange}
                      onChange={(e) =>
                        setFormDays((prev) =>
                          prev.map((d, i) => (i === idx ? { ...d, gradeRange: e.target.value } : d))
                        )
                      }
                      placeholder="7b+ - 8a+"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 font-mono text-xs text-slate-900"
                    />
                  </div>
                </>
              ) : (
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">
                    {t('dailyBlocksLabel')}
                  </label>
                  <textarea
                    rows={3}
                    value={day.blocks.join('\n')}
                    onChange={(e) =>
                      setFormDays((prev) =>
                        prev.map((d, i) =>
                          i === idx
                            ? {
                                ...d,
                                blocks: e.target.value
                                  .split('\n')
                                  .map((line) => line.trim())
                                  .filter(Boolean),
                              }
                            : d
                        )
                      )
                    }
                    placeholder={t('blocksPlaceholder')}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-900"
                  />
                </div>
              )}

              <div>
                <label className="block text-[11px] text-slate-500 mb-1">
                  {t('dailyGoalLabel')}
                </label>
                <input
                  type="text"
                  value={day.dailyGoal}
                  onChange={(e) =>
                    setFormDays((prev) =>
                      prev.map((d, i) => (i === idx ? { ...d, dailyGoal: e.target.value } : d))
                    )
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-900"
                />
              </div>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200">
          <button
            type="button"
            onClick={() => setEditorOpen(false)}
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
            <span>{saving ? t('saving') : t('saveCalendarWeekBtn')}</span>
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className="space-y-5">
      {isCoach && weeklyCalendars.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={athleteFilter}
              onChange={(e) => setAthleteFilter(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-800"
            >
              <option value="all">{t('filterAthleteAll')}</option>
              {athletes.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>

            {filteredCalendars.length > 1 && (
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
                {filteredCalendars.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onSelectCalendarId(c.id)}
                    className={`px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      activeCalendar?.id === c.id
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {c.title}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => openNewEditor(false)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t('newCalendarWeekBtn')}</span>
          </button>
        </div>
      )}

      {!isCoach && filteredCalendars.length > 1 && (
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto w-fit max-w-full">
          {filteredCalendars.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => onSelectCalendarId(c.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                activeCalendar?.id === c.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {c.title}
            </button>
          ))}
        </div>
      )}

      {!activeCalendar ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <Calendar className="w-8 h-8 text-slate-400 mx-auto mb-3" />
          <h3 className="font-display text-base font-semibold text-slate-900">
            {t('noCalendarsTitle')}
          </h3>
          <p className="text-xs text-slate-500 mt-1 max-w-lg mx-auto leading-relaxed">
            {isCoach ? t('noCalendarsDescCoach') : t('noCalendarsDescAthlete')}
          </p>
          {isCoach && (
            <button
              type="button"
              onClick={() => openNewEditor(false)}
              className="mt-5 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('createFirstCalendarWeek')}</span>
            </button>
          )}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-6 border-b border-slate-200 flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-xl font-semibold text-slate-900">
                {activeCalendar.title}
              </h2>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span>{getTargetLabel(activeCalendar.targetAthleteId)}</span>
                <span aria-hidden="true">·</span>
                <span dir="ltr" className="font-mono tabular-nums">
                  {formatDate(activeCalendar.startDate)} – {formatDate(activeCalendar.endDate)}
                </span>
                {activeCalendar.isCampMode && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-medium text-blue-600">{t('campModeToggle')}</span>
                  </>
                )}
              </div>
            </div>

            {isCoach && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openEditEditor(activeCalendar)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>{t('editCalendarWeekBtn')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteCalendar(activeCalendar.id)}
                  className="p-2 rounded-lg border border-slate-200 text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                  aria-label="Delete calendar week"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {(activeCalendar.weeklyCoachNotes ||
            activeCalendar.weeklyGoals ||
            activeCalendar.weeklyStrengthSummary) && (
            <div className="px-6 py-4 bg-slate-50/70 border-b border-slate-200 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              {activeCalendar.weeklyCoachNotes && (
                <div>
                  <div className="font-semibold text-slate-700 mb-1">
                    {t('weeklyCoachNotesLabel')}
                  </div>
                  <p className="text-slate-600 whitespace-pre-line leading-relaxed">
                    {activeCalendar.weeklyCoachNotes}
                  </p>
                </div>
              )}
              {activeCalendar.weeklyGoals && (
                <div>
                  <div className="font-semibold text-slate-700 mb-1">
                    {t('weeklyGoalsLabel')}
                  </div>
                  <p className="text-slate-600 whitespace-pre-line leading-relaxed">
                    {activeCalendar.weeklyGoals}
                  </p>
                </div>
              )}
              {activeCalendar.weeklyStrengthSummary && (
                <div>
                  <div className="font-semibold text-slate-700 mb-1">
                    {t('weeklyStrengthSummaryLabel')}
                  </div>
                  <p className="text-slate-600 whitespace-pre-line leading-relaxed">
                    {activeCalendar.weeklyStrengthSummary}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* 7-day grid: Sunday..Saturday */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 divide-y md:divide-y-0 md:gap-px bg-slate-200">
            {draftDays.map((day, dayIdx) => {
              // Athlete-owned values shown to a coach are read-only (they live in athleteDays).
              const lockedForCoach =
                isCoach && ownerAthleteDays.some((a) => a.date === day.date);
              const combinedText = [
                ...day.blocks,
                day.amSession,
                day.pmSession,
              ]
                .filter(Boolean)
                .join('\n');

              return (
                <div
                  key={day.dayIndex}
                  className={`p-4 flex flex-col justify-between gap-3 ${
                    day.hasPainFlag ? 'bg-amber-50/40' : 'bg-white'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                      <div>
                        <div className="text-xs font-semibold text-slate-900">
                          {tCalendarDayName(day.dayIndex)}
                        </div>
                        <div dir="ltr" className="font-mono text-[11px] text-slate-500 tabular-nums">
                          {formatShort(day.date)}
                        </div>
                      </div>

                      {combinedText && (
                        <button
                          type="button"
                          onClick={() => {
                            const sType = inferSessionType(combinedText, day.dailyGoal);
                            onStartLoggedWorkout({
                              athleteId:
                                activeCalendar.targetAthleteId !== 'all'
                                  ? activeCalendar.targetAthleteId
                                  : !isCoach
                                    ? userAccount?.athleteId
                                    : undefined,
                              date: day.date,
                              sessionType: sType,
                              durationMinutes: 75,
                              exercises: extractExercisesFromDetails(
                                tCalendarDayName(day.dayIndex),
                                combinedText,
                                ''
                              ),
                            });
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 bg-white text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                        >
                          <Play className="w-3 h-3 text-blue-600 rtl:rotate-180" />
                          <span>{t('logDayWorkout')}</span>
                        </button>
                      )}
                    </div>

                    {activeCalendar.isCampMode && (day.amSession || day.pmSession || day.gradeRange) ? (
                      <div className="space-y-2 text-xs">
                        {day.amSession && (
                          <div>
                            <div className="text-[11px] font-semibold text-blue-700">
                              {t('amSessionLabel')}
                            </div>
                            <p className="text-slate-800 whitespace-pre-line">{day.amSession}</p>
                          </div>
                        )}
                        {day.pmSession && (
                          <div>
                            <div className="text-[11px] font-semibold text-slate-700">
                              {t('pmSessionLabel')}
                            </div>
                            <p className="text-slate-800 whitespace-pre-line">{day.pmSession}</p>
                          </div>
                        )}
                        {day.gradeRange && (
                          <div className="font-mono text-[11px] text-slate-500">
                            {t('gradeRangeLabel')}: <span dir="ltr">{day.gradeRange}</span>
                          </div>
                        )}
                      </div>
                    ) : day.blocks.length > 0 ? (
                      <ul className="space-y-1.5 text-xs text-slate-800">
                        {day.blocks.map((blk, bIdx) => (
                          <li key={bIdx} className="leading-relaxed whitespace-pre-line">
                            · {blk}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <div className="text-xs text-slate-400">{t('restDay')}</div>
                    )}

                    {day.dailyGoal && (
                      <div className="text-[11px] text-slate-600 pt-1 border-t border-slate-100">
                        <span className="font-semibold text-slate-700">{t('dailyGoalLabel')}: </span>
                        {day.dailyGoal}
                      </div>
                    )}
                  </div>

                  {/* Inline Athlete Daily Summary + Pain Flag */}
                  <div className="pt-3 border-t border-slate-100 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-700">
                        {t('athleteSummaryLabel')}
                      </span>
                      <button
                        type="button"
                        disabled={lockedForCoach}
                        onClick={() =>
                          updateInlineDay(dayIdx, { hasPainFlag: !day.hasPainFlag })
                        }
                        className={`inline-flex items-center gap-1 text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                          day.hasPainFlag
                            ? 'text-red-700'
                            : 'text-slate-500 hover:text-amber-700'
                        }`}
                      >
                        <AlertTriangle className="w-3 h-3" />
                        <span>{day.hasPainFlag ? t('painFlagBadge') : t('painFlagToggle')}</span>
                      </button>
                    </div>

                    <textarea
                      rows={2}
                      maxLength={isCoach ? 1500 : 1000}
                      readOnly={lockedForCoach}
                      value={day.athleteSummary}
                      onChange={(e) => updateInlineDay(dayIdx, { athleteSummary: e.target.value })}
                      placeholder={t('athleteSummaryPlaceholder')}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />

                    {day.hasPainFlag && (
                      <input
                        type="text"
                        maxLength={300}
                        readOnly={lockedForCoach}
                        value={day.painNote}
                        onChange={(e) => updateInlineDay(dayIdx, { painNote: e.target.value })}
                        placeholder={t('painNotePlaceholder')}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-red-200 bg-red-50/50 text-xs text-red-900 placeholder:text-red-400 focus:outline-none focus:ring-2 focus:ring-red-500"
                      />
                    )}

                    {(dirtyDayIdx === dayIdx || savedDayIdx === dayIdx) && (
                      <div className="flex items-center justify-end">
                        <button
                          type="button"
                          disabled={savingDayIdx === dayIdx}
                          onClick={() => void handleSaveInlineDay(dayIdx)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-blue-600 text-white text-[11px] font-medium hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                        >
                          <Check className="w-3 h-3" />
                          <span>
                            {savingDayIdx === dayIdx
                              ? t('saving')
                              : savedDayIdx === dayIdx
                                ? t('feedbackSaved')
                                : t('saveDayFeedback')}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
