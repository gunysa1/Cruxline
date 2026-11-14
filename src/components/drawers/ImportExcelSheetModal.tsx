import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  FileSpreadsheet,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import {
  saveAthleteDossier,
  saveMobilityProtocol,
  saveSeasonMilestone,
  saveSupportStaffMember,
  saveTrainingSheet,
  saveWeeklyCalendar,
} from '../../firebase/firestoreService';
import type { AthleteProfile, SessionType, TrainingSheetRow } from '../../types/climbing';
import { createId, SESSION_TYPES, todayIso } from '../../utils/climbing';
import {
  classifyAndParseGrid,
  convertGridToTrainingSheet,
  parseDelimitedText,
  parseDossierGrid,
  parseMobilityOrSplitGrid,
  parseMultiTabImportFiles,
  parseSeasonStaffGrid,
  parseWeeklyCalendarGrid,
  type DetectedSheetItem,
  type DetectedSheetKind,
} from '../../utils/excelTrainingSheet';

export interface ImportCompletionInfo {
  targetTab: 'calendar' | 'sheets' | 'mobility' | 'camps_staff';
  targetId?: string;
}

interface ImportExcelSheetModalProps {
  open: boolean;
  onClose: () => void;
  onImported: (info: ImportCompletionInfo) => void;
}

interface ImportQueueEntry {
  item: DetectedSheetItem;
  include: boolean;
  kindOverride: DetectedSheetKind;
  targetAthleteId: string;
}

function matchAthleteId(hint: string, athletes: AthleteProfile[]): string {
  const cleanHint = hint.trim().toLowerCase();
  if (!cleanHint || athletes.length === 0) return 'all';
  const exact = athletes.find((a) => a.name.trim().toLowerCase() === cleanHint);
  if (exact) return exact.id;
  const partial = athletes.find(
    (a) =>
      a.name.trim().toLowerCase().includes(cleanHint) ||
      cleanHint.includes(a.name.trim().toLowerCase())
  );
  return partial ? partial.id : 'all';
}

function reparseForKind(item: DetectedSheetItem, nextKind: DetectedSheetKind): DetectedSheetItem {
  const next: DetectedSheetItem = { ...item };
  if (nextKind === 'weekly_calendar' && next.calendarWeeks.length === 0) {
    next.calendarWeeks = parseWeeklyCalendarGrid(next.rawGrid, next.sheetName);
  } else if (nextKind === 'training_matrix' && !next.matrixSheet) {
    next.matrixSheet = convertGridToTrainingSheet(next.rawGrid, next.sheetName);
  } else if (nextKind === 'intake_dossier' && !next.dossier) {
    next.dossier = parseDossierGrid(next.rawGrid, next.sheetName);
  } else if (
    (nextKind === 'mobility_protocol' || nextKind === 'split_template') &&
    !next.mobility
  ) {
    next.mobility = parseMobilityOrSplitGrid(next.rawGrid, next.sheetName);
    next.mobility.protocolType = nextKind === 'split_template' ? 'split_template' : 'mobility';
  } else if (nextKind === 'season_staff' && !next.seasonStaff) {
    next.seasonStaff = parseSeasonStaffGrid(next.rawGrid);
  }
  return next;
}

export function ImportExcelSheetModal({
  open,
  onClose,
  onImported,
}: ImportExcelSheetModalProps) {
  const { user, team, athletes, athleteDossiers } = useAuth();
  const { lang, t, tSessionType, tCalendarDayName, tStaffRole, tSeasonPhase } = useLanguage();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [pasteText, setPasteText] = useState('');
  const [queue, setQueue] = useState<ImportQueueEntry[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [dragOver, setDragOver] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const squadAssignedUids = useMemo(
    () => athletes.map((a) => a.linkedUid).filter(Boolean),
    [athletes]
  );

  if (!open || !user || !team) return null;

  const activeEntry = queue[activeIdx] || null;

  const kindLabel = (kind: DetectedSheetKind): string => {
    switch (kind) {
      case 'weekly_calendar':
        return t('kindWeeklyCalendar');
      case 'training_matrix':
        return t('kindTrainingMatrix');
      case 'intake_dossier':
        return t('kindIntakeDossier');
      case 'mobility_protocol':
        return t('kindMobilityProtocol');
      case 'split_template':
        return t('kindSplitTemplate');
      case 'season_staff':
        return t('kindSeasonStaff');
    }
  };

  const enqueueItems = (items: DetectedSheetItem[], replace = false) => {
    const newEntries: ImportQueueEntry[] = items.map((item) => ({
      item,
      include: true,
      kindOverride: item.detectedKind,
      targetAthleteId: matchAthleteId(item.suggestedAthleteName, athletes),
    }));
    setQueue((prev) => {
      const combined = replace ? newEntries : [...prev, ...newEntries];
      setActiveIdx(replace ? 0 : prev.length);
      return combined;
    });
  };

  const handleFilesSelected = async (files: FileList | File[] | null) => {
    if (!files || files.length === 0) return;
    setError(null);
    try {
      const parsed = await parseMultiTabImportFiles(files);
      if (parsed.length === 0) {
        setError(t('errParseExcel'));
        return;
      }
      enqueueItems(parsed, queue.length === 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('errParseExcel'));
    }
  };

  const handlePasteChange = (nextText: string) => {
    setPasteText(nextText);
    setError(null);
    if (!nextText.trim()) {
      setQueue([]);
      setActiveIdx(0);
      return;
    }
    const grid = parseDelimitedText(nextText);
    const defaultTitle = lang === 'he' ? 'גיליון מיובא' : 'Imported Sheet';
    const parsed = classifyAndParseGrid(grid, defaultTitle, '');
    if (parsed.length === 0) {
      setQueue([]);
      return;
    }
    enqueueItems(parsed, true);
  };

  const updateActiveEntry = (patch: Partial<ImportQueueEntry>) => {
    setQueue((prev) =>
      prev.map((entry, idx) => (idx === activeIdx ? { ...entry, ...patch } : entry))
    );
  };

  const updateActiveMatrixRow = (rowId: string, patch: Partial<TrainingSheetRow>) => {
    if (!activeEntry?.item.matrixSheet) return;
    const nextMatrix = {
      ...activeEntry.item.matrixSheet,
      rows: activeEntry.item.matrixSheet.rows.map((r) =>
        r.id === rowId ? { ...r, ...patch } : r
      ),
    };
    updateActiveEntry({ item: { ...activeEntry.item, matrixSheet: nextMatrix } });
  };

  const handleSaveAll = async (e: React.FormEvent) => {
    e.preventDefault();
    const selected = queue.filter((q) => q.include);
    if (selected.length === 0) {
      setError(t('errParseExcel'));
      return;
    }

    setError(null);
    setSaving(true);
    try {
      let primaryTab: ImportCompletionInfo['targetTab'] = 'calendar';
      let primaryId: string | undefined;

      for (const entry of selected) {
        const targetAth = athletes.find((a) => a.id === entry.targetAthleteId);
        const assignedUids =
          entry.targetAthleteId === 'all'
            ? squadAssignedUids
            : targetAth?.linkedUid
              ? [targetAth.linkedUid]
              : [];
        const kind = entry.kindOverride;

        if (kind === 'weekly_calendar') {
          const weeks =
            entry.item.calendarWeeks.length > 0
              ? entry.item.calendarWeeks
              : parseWeeklyCalendarGrid(entry.item.rawGrid, entry.item.sheetName);
          for (const wk of weeks) {
            const calId = await saveWeeklyCalendar({
              teamId: team.id,
              coachId: user.uid,
              title: wk.title || entry.item.sheetName,
              startDate: wk.startDate,
              endDate: wk.endDate,
              targetAthleteId: entry.targetAthleteId,
              targetAthleteUid: targetAth?.linkedUid || '',
              assignedUids,
              isCampMode: wk.isCampMode,
              weeklyGoals: wk.weeklyGoals,
              weeklyCoachNotes: wk.weeklyCoachNotes,
              weeklyStrengthSummary: wk.weeklyStrengthSummary,
              days: wk.days,
            });
            if (!primaryId) {
              primaryId = calId;
              primaryTab = 'calendar';
            }
          }
        } else if (kind === 'training_matrix') {
          const mat =
            entry.item.matrixSheet ||
            convertGridToTrainingSheet(entry.item.rawGrid, entry.item.sheetName);
          if (mat && mat.rows.length > 0) {
            const sheetId = await saveTrainingSheet({
              teamId: team.id,
              coachId: user.uid,
              title: mat.sheetName || entry.item.sheetName,
              startLabel: mat.startLabel,
              targetAthleteId: entry.targetAthleteId,
              targetAthleteUid: targetAth?.linkedUid || '',
              assignedUids,
              notes: '',
              hasFeedbackCols: mat.hasFeedbackCols,
              weekLabels: mat.weekLabels,
              rows: mat.rows,
            });
            if (!primaryId) {
              primaryId = sheetId;
              primaryTab = 'sheets';
            }
          }
        } else if (kind === 'intake_dossier') {
          const dos =
            entry.item.dossier || parseDossierGrid(entry.item.rawGrid, entry.item.sheetName);
          const resolvedAth = targetAth || athletes[0];
          if (resolvedAth) {
            const existing = athleteDossiers.find((d) => d.athleteId === resolvedAth.id);
            const mergeText = (a?: string, b?: string) =>
              [a, b]
                .map((s) => (s || '').trim())
                .filter(Boolean)
                .join('\n\n');

            const nextDebriefs = [...(existing?.debriefs || [])];
            if (dos.debriefConclusions.trim()) {
              nextDebriefs.unshift({
                id: createId('deb'),
                date: todayIso(),
                title: dos.debriefTitle || entry.item.sheetName,
                conclusions: dos.debriefConclusions,
              });
            }

            await saveAthleteDossier({
              existsAlready: Boolean(existing),
              teamId: team.id,
              coachId: user.uid,
              athleteId: resolvedAth.id,
              athleteUid: resolvedAth.linkedUid || '',
              background: existing?.background || dos.background,
              shortTermGoals: dos.shortTermGoals
                ? existing?.shortTermGoals && existing.shortTermGoals !== dos.shortTermGoals
                  ? mergeText(existing.shortTermGoals, dos.shortTermGoals)
                  : dos.shortTermGoals
                : existing?.shortTermGoals || '',
              longTermGoals: dos.longTermGoals || existing?.longTermGoals || '',
              injuryHistory: dos.injuryHistory
                ? existing?.injuryHistory && existing.injuryHistory !== dos.injuryHistory
                  ? mergeText(existing.injuryHistory, dos.injuryHistory)
                  : dos.injuryHistory
                : existing?.injuryHistory || '',
              painManagementFocus:
                dos.painManagementFocus || existing?.painManagementFocus || '',
              availability: dos.availability || existing?.availability || '',
              debriefs: nextDebriefs,
            });
          }
        } else if (kind === 'mobility_protocol' || kind === 'split_template') {
          const mob =
            entry.item.mobility || parseMobilityOrSplitGrid(entry.item.rawGrid, entry.item.sheetName);
          const mobId = await saveMobilityProtocol({
            teamId: team.id,
            coachId: user.uid,
            title: mob.title || entry.item.sheetName,
            protocolType: kind === 'split_template' ? 'split_template' : 'mobility',
            targetAthleteId: entry.targetAthleteId,
            targetAthleteUid: targetAth?.linkedUid || '',
            assignedUids,
            notes: mob.notes,
            items: mob.items,
            weeklySplitMap: mob.weeklySplitMap,
          });
          if (!primaryId) {
            primaryId = mobId;
            primaryTab = 'mobility';
          }
        } else if (kind === 'season_staff') {
          const stf = entry.item.seasonStaff || parseSeasonStaffGrid(entry.item.rawGrid);
          for (const member of stf.staff) {
            await saveSupportStaffMember({
              teamId: team.id,
              coachId: user.uid,
              assignedUids: squadAssignedUids,
              name: member.name,
              roleCategory: member.roleCategory,
              roleLabel: member.roleLabel,
              contactInfo: member.contactInfo,
              notes: member.notes,
            });
          }
          for (const ms of stf.milestones) {
            await saveSeasonMilestone({
              teamId: team.id,
              coachId: user.uid,
              assignedUids: squadAssignedUids,
              title: ms.title,
              date: ms.date,
              phaseTag: ms.phaseTag,
              category: ms.category,
              notes: ms.notes,
            });
          }
          if (!primaryId) {
            primaryTab = 'camps_staff';
          }
        }
      }

      setPasteText('');
      setQueue([]);
      onImported({ targetTab: primaryTab, targetId: primaryId });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('errSaveSession'));
    } finally {
      setSaving(false);
    }
  };

  const selectedCount = queue.filter((q) => q.include).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              {t('importModalTitle')}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">{t('importSmartSub')}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            aria-label={t('cancel')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSaveAll} className="flex-1 overflow-y-auto p-6 space-y-5">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                void handleFilesSelected(e.dataTransfer.files);
              }}
              className={`lg:col-span-5 border border-dashed rounded-xl p-5 flex flex-col justify-between transition-colors ${
                dragOver ? 'border-blue-500 bg-blue-50/50' : 'border-slate-300 bg-slate-50/70'
              }`}
            >
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                  <FileSpreadsheet className="w-4 h-4 text-blue-600" />
                  <span>{t('uploadExcelLabel')}</span>
                </div>
                <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                  {t('uploadExcelHint')}
                </p>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".xlsx,.xls,.csv,.tsv"
                  className="hidden"
                  onChange={(e) => {
                    void handleFilesSelected(e.target.files);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{t('chooseFilesBtn')}</span>
                </button>
              </div>
            </div>

            <div className="lg:col-span-7">
              <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                {t('orPasteLabel')}
              </label>
              <textarea
                rows={4}
                value={pasteText}
                onChange={(e) => handlePasteChange(e.target.value)}
                placeholder={t('pastePlaceholder')}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-mono text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          {queue.length > 0 && (
            <div className="space-y-4 pt-4 border-t border-slate-200">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-slate-700">
                  {t('detectedTabsCount')} ({queue.length})
                </div>
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
                  {queue.map((entry, idx) => (
                    <button
                      key={entry.item.id}
                      type="button"
                      onClick={() => setActiveIdx(idx)}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                        activeIdx === idx
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {!entry.include && <span className="text-slate-400 line-through">{entry.item.sheetName}</span>}
                      {entry.include && <span>{entry.item.sheetName}</span>}
                    </button>
                  ))}
                </div>
              </div>

              {activeEntry && (
                <div className="border border-slate-200 rounded-xl p-5 space-y-4 bg-white">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end pb-4 border-b border-slate-100">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        {t('detectedKindLabel')}
                      </label>
                      <select
                        value={activeEntry.kindOverride}
                        onChange={(e) => {
                          const nextKind = e.target.value as DetectedSheetKind;
                          updateActiveEntry({
                            kindOverride: nextKind,
                            item: reparseForKind(activeEntry.item, nextKind),
                          });
                        }}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-900"
                      >
                        {(
                          [
                            'weekly_calendar',
                            'training_matrix',
                            'intake_dossier',
                            'mobility_protocol',
                            'split_template',
                            'season_staff',
                          ] as DetectedSheetKind[]
                        ).map((k) => (
                          <option key={k} value={k}>
                            {kindLabel(k)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        {t('assignTo')}
                        {activeEntry.item.suggestedAthleteName && (
                          <span className="text-slate-400 font-normal ms-1">
                            ({t('suggestedAthleteHint')} {activeEntry.item.suggestedAthleteName})
                          </span>
                        )}
                      </label>
                      <select
                        value={activeEntry.targetAthleteId}
                        onChange={(e) =>
                          updateActiveEntry({ targetAthleteId: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs text-slate-900"
                      >
                        {activeEntry.kindOverride !== 'intake_dossier' && (
                          <option value="all">
                            {t('wholeSquad')} ({athletes.length})
                          </option>
                        )}
                        {athletes.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-center justify-between md:justify-end pb-1">
                      <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={activeEntry.include}
                          onChange={(e) => updateActiveEntry({ include: e.target.checked })}
                          className="rounded border-slate-300 text-blue-600"
                        />
                        <span>{t('includeInImport')}</span>
                      </label>
                    </div>
                  </div>

                  {/* Preview: Weekly Calendar */}
                  {activeEntry.kindOverride === 'weekly_calendar' && (
                    <div className="space-y-3">
                      <div className="text-xs font-medium text-slate-700 flex flex-wrap items-center gap-2">
                        <span>
                          {activeEntry.item.calendarWeeks.length} {t('previewWeeksCount')}
                        </span>
                        {activeEntry.item.calendarWeeks.some((w) => w.isCampMode) && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-blue-600">{t('previewCampDual')}</span>
                          </>
                        )}
                        {(() => {
                          const painCount = activeEntry.item.calendarWeeks.reduce(
                            (acc, w) => acc + w.days.filter((d) => d.hasPainFlag).length,
                            0
                          );
                          return painCount > 0 ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1 text-red-700 font-semibold">
                                <AlertTriangle className="w-3.5 h-3.5" />
                                {painCount} {t('previewPainDetected')}
                              </span>
                            </>
                          ) : null;
                        })()}
                      </div>

                      {activeEntry.item.calendarWeeks.slice(0, 2).map((wk, wIdx) => (
                        <div
                          key={wIdx}
                          className="border border-slate-200 rounded-lg overflow-hidden"
                        >
                          <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-800 flex items-center justify-between">
                            <span>{wk.title}</span>
                            <span dir="ltr" className="font-mono text-slate-500">
                              {wk.startDate} – {wk.endDate}
                            </span>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-7 divide-x divide-slate-100 text-[11px]">
                            {wk.days.map((d) => (
                              <div key={d.dayIndex} className="p-2 space-y-1">
                                <div className="font-semibold text-slate-700">
                                  {tCalendarDayName(d.dayIndex)}
                                </div>
                                <div className="text-slate-600 line-clamp-3">
                                  {d.blocks.join(', ') ||
                                    [d.amSession, d.pmSession].filter(Boolean).join(' / ') ||
                                    '—'}
                                </div>
                                {d.hasPainFlag && (
                                  <div className="text-red-700 font-medium inline-flex items-center gap-1">
                                    <AlertTriangle className="w-3 h-3" />
                                    <span>{t('painFlagBadge')}</span>
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Preview: Training Matrix */}
                  {activeEntry.kindOverride === 'training_matrix' && activeEntry.item.matrixSheet && (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-slate-700">
                          {activeEntry.item.matrixSheet.rows.length} {t('rowsCountWord')} ·{' '}
                          {activeEntry.item.matrixSheet.weekLabels.length} {t('weeksCountWord')}
                          {activeEntry.item.matrixSheet.hasFeedbackCols
                            ? ` · ${t('feedbackColHeader')}`
                            : ''}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const mat = activeEntry.item.matrixSheet!;
                            updateActiveEntry({
                              item: {
                                ...activeEntry.item,
                                matrixSheet: {
                                  ...mat,
                                  rows: [
                                    ...mat.rows,
                                    {
                                      id: createId('row'),
                                      category: '',
                                      details: '',
                                      weekTargets: mat.weekLabels.map(() => ''),
                                      weekFeedback: mat.weekLabels.map(() => ''),
                                      rowNote: '',
                                      rowType: 'exercise',
                                      linkedSessionType: 'Strength',
                                    },
                                  ],
                                },
                              },
                            });
                          }}
                          className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>{t('addTrainingRow')}</span>
                        </button>
                      </div>

                      <div className="overflow-x-auto border border-slate-200 rounded-lg max-h-64">
                        <table className="w-full text-start border-collapse text-xs">
                          <thead>
                            <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                              <th className="py-2 px-3 text-start">{t('sheetCategoryCol')}</th>
                              <th className="py-2 px-3 text-start">{t('sheetDetailsCol')}</th>
                              <th className="py-2 px-2 text-start">{t('sheetLinkedType')}</th>
                              {activeEntry.item.matrixSheet.weekLabels.map((wl, wIdx) => (
                                <th key={wIdx} className="py-2 px-2 text-center whitespace-nowrap">
                                  {wl}
                                </th>
                              ))}
                              <th className="py-2 px-2 w-8" />
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {activeEntry.item.matrixSheet.rows.map((row) => (
                              <tr key={row.id}>
                                <td className="p-1.5">
                                  <input
                                    type="text"
                                    value={row.category}
                                    onChange={(e) =>
                                      updateActiveMatrixRow(row.id, { category: e.target.value })
                                    }
                                    className="w-full px-2 py-1 rounded border border-slate-200 text-xs"
                                  />
                                </td>
                                <td className="p-1.5">
                                  <input
                                    type="text"
                                    value={row.details}
                                    onChange={(e) =>
                                      updateActiveMatrixRow(row.id, { details: e.target.value })
                                    }
                                    className="w-full px-2 py-1 rounded border border-slate-200 text-xs"
                                  />
                                </td>
                                <td className="p-1.5">
                                  <select
                                    value={row.linkedSessionType}
                                    onChange={(e) =>
                                      updateActiveMatrixRow(row.id, {
                                        linkedSessionType: e.target.value as SessionType,
                                      })
                                    }
                                    className="px-2 py-1 rounded border border-slate-200 bg-white text-xs"
                                  >
                                    {SESSION_TYPES.map((st) => (
                                      <option key={st} value={st}>
                                        {tSessionType(st)}
                                      </option>
                                    ))}
                                  </select>
                                </td>
                                {activeEntry.item.matrixSheet!.weekLabels.map((_, wIdx) => (
                                  <td key={wIdx} className="p-1.5 text-center font-mono">
                                    <span dir="ltr">{row.weekTargets[wIdx] || '—'}</span>
                                  </td>
                                ))}
                                <td className="p-1.5 text-center">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const mat = activeEntry.item.matrixSheet!;
                                      if (mat.rows.length <= 1) return;
                                      updateActiveEntry({
                                        item: {
                                          ...activeEntry.item,
                                          matrixSheet: {
                                            ...mat,
                                            rows: mat.rows.filter((r) => r.id !== row.id),
                                          },
                                        },
                                      });
                                    }}
                                    className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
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
                    </div>
                  )}

                  {/* Preview: Dossier */}
                  {activeEntry.kindOverride === 'intake_dossier' && activeEntry.item.dossier && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                      <div className="md:col-span-2 font-medium text-slate-700">
                        {t('previewDossierFields')}
                      </div>
                      {activeEntry.item.dossier.background && (
                        <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                          <div className="font-semibold text-slate-700 mb-1">
                            {t('dossierBackground')}
                          </div>
                          <p className="text-slate-600 whitespace-pre-line line-clamp-4">
                            {activeEntry.item.dossier.background}
                          </p>
                        </div>
                      )}
                      {activeEntry.item.dossier.injuryHistory && (
                        <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                          <div className="font-semibold text-slate-700 mb-1">
                            {t('dossierInjuryHistory')}
                          </div>
                          <p className="text-slate-600 whitespace-pre-line line-clamp-4">
                            {activeEntry.item.dossier.injuryHistory}
                          </p>
                        </div>
                      )}
                      {activeEntry.item.dossier.shortTermGoals && (
                        <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                          <div className="font-semibold text-slate-700 mb-1">
                            {t('dossierShortGoals')}
                          </div>
                          <p className="text-slate-600 whitespace-pre-line line-clamp-4">
                            {activeEntry.item.dossier.shortTermGoals}
                          </p>
                        </div>
                      )}
                      {activeEntry.item.dossier.debriefConclusions && (
                        <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                          <div className="font-semibold text-slate-700 mb-1">
                            {t('dossierDebriefsTitle')}
                          </div>
                          <p className="text-slate-600 whitespace-pre-line line-clamp-4">
                            {activeEntry.item.dossier.debriefConclusions}
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Preview: Mobility or Split */}
                  {(activeEntry.kindOverride === 'mobility_protocol' ||
                    activeEntry.kindOverride === 'split_template') &&
                    activeEntry.item.mobility && (
                      <div className="space-y-2 text-xs">
                        <div className="font-medium text-slate-700">
                          {activeEntry.item.mobility.items.length} {t('previewItemsCount')}
                        </div>
                        <div className="max-h-48 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                          {activeEntry.item.mobility.items.map((it) => (
                            <div key={it.id} className="px-3 py-2 flex items-start gap-3">
                              {it.splitCode && (
                                <span className="font-mono font-semibold text-blue-700">
                                  {it.splitCode}
                                </span>
                              )}
                              <span className="font-semibold text-slate-900 min-w-[140px]">
                                {it.category}
                              </span>
                              <span className="text-slate-600 line-clamp-2">{it.details}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                  {/* Preview: Season & Staff */}
                  {activeEntry.kindOverride === 'season_staff' && activeEntry.item.seasonStaff && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                      <div className="border border-slate-200 rounded-lg p-3 space-y-1.5">
                        <div className="font-semibold text-slate-800">
                          {t('staffSectionTitle')} ({activeEntry.item.seasonStaff.staff.length})
                        </div>
                        {activeEntry.item.seasonStaff.staff.map((st, idx) => (
                          <div key={idx} className="text-slate-600">
                            · <span className="font-medium text-slate-900">{st.name}</span> —{' '}
                            {tStaffRole(st.roleCategory)}
                          </div>
                        ))}
                      </div>
                      <div className="border border-slate-200 rounded-lg p-3 space-y-1.5">
                        <div className="font-semibold text-slate-800">
                          {t('seasonSectionTitle')} ({activeEntry.item.seasonStaff.milestones.length})
                        </div>
                        {activeEntry.item.seasonStaff.milestones.slice(0, 8).map((ms, idx) => (
                          <div key={idx} className="text-slate-600">
                            · <span className="font-medium text-slate-900">{ms.title}</span> —{' '}
                            {tSeasonPhase(ms.phaseTag)}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              {t('cancel')}
            </button>
            <button
              type="submit"
              disabled={saving || selectedCount === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <Check className="w-3.5 h-3.5" />
              <span>
                {saving
                  ? t('importingProgress')
                  : `${t('saveAllSelectedBtn')} (${selectedCount})`}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
