import { useMemo, useState } from 'react';
import { CheckCheck, Eraser, MoreHorizontal, Moon, Plus, Sparkles, X } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import type { UiKey } from '../../i18n/translations';
import { draftWeek, type DraftWarning } from '../../planner/draftWeek';
import { confirmDrafts, replaceDrafts, saveWeek } from '../../planner/plannerService';
import type { DayContextKind, PlannedSession, PlannerWeek, PlannerWeekDay, SyncState } from '../../planner/types';
import type { PlannerData } from '../../planner/usePlannerData';
import { draftIdsInWeek, formatDraftWarning, planningOrDefault, sessionsByDate, weekOrEmpty } from '../../planner/weekGrid';
import type { AthleteProfile } from '../../types/climbing';
import { todayIso } from '../../utils/climbing';
import { CONTEXT_KIND_KEY, DayEditor } from './DayEditor';
import { SessionEditor } from './SessionEditor';
import { WeekNotes } from './WeekNotes';
import { btn } from './plannerUi';

const SYNC: Record<SyncState, { dot: string; label: UiKey }> = {
  none: { dot: 'bg-slate-300', label: 'plannerSyncNone' },
  pending: { dot: 'bg-amber-400', label: 'plannerSyncPending' },
  synced: { dot: 'bg-green-500', label: 'plannerSyncSynced' },
  error: { dot: 'bg-red-500', label: 'plannerSyncError' },
};

const CONTEXT_CHIP: Record<DayContextKind, string> = {
  school: 'bg-sky-50 text-sky-800 border-sky-200',
  team: 'bg-violet-50 text-violet-800 border-violet-200',
  competition: 'bg-rose-50 text-rose-800 border-rose-200',
  travel: 'bg-amber-50 text-amber-800 border-amber-200',
  busy: 'bg-slate-100 text-slate-700 border-slate-200',
  other: 'bg-slate-50 text-slate-600 border-slate-200',
};

const WARNING_KEY: Record<DraftWarning['kind'], UiKey> = {
  outsideBlock: 'plannerWarnOutsideBlock',
  unmetTarget: 'plannerWarnUnmetTarget',
  ruleViolation: 'plannerWarnRuleViolation',
};

const timeRange = (start: string, end: string) => (start ? (end ? `${start}–${end}` : start) : '');

interface WeekGridProps {
  teamId: string;
  coachId: string;
  athlete: AthleteProfile;
  sunday: string;
  data: PlannerData;
}

type Editing = { session: PlannedSession | null; date: string } | null;

export function WeekGrid({ teamId, coachId, athlete, sunday, data }: WeekGridProps) {
  const { t, tSessionType, tCalendarDayName, formatShort } = useLanguage();
  const [editing, setEditing] = useState<Editing>(null);
  const [dayIndex, setDayIndex] = useState<number | null>(null);
  const [busy, setBusy] = useState<'' | 'draft' | 'other'>('');
  const [error, setError] = useState('');
  const [warnings, setWarnings] = useState<{ key: string; list: DraftWarning[] }>({ key: '', list: [] });

  const viewKey = `${athlete.id}|${sunday}`;
  const week = useMemo(() => weekOrEmpty(data.week, sunday, athlete), [data.week, sunday, athlete]);
  const grid = useMemo(() => sessionsByDate(data.sessions, sunday), [data.sessions, sunday]);
  const draftIds = useMemo(() => draftIdsInWeek(data.sessions, sunday), [data.sessions, sunday]);
  const planning = planningOrDefault(data.planning, athlete.id);
  const noSlots = planning.slots.length === 0;
  const shownWarnings = warnings.key === viewKey ? warnings.list : [];
  const today = todayIso();

  const run = async (fn: () => Promise<void>, kind: 'draft' | 'other' = 'other') => {
    setBusy(kind);
    setError('');
    try {
      await fn();
    } catch (err) {
      console.error(err);
      setError(t('plannerActionFailed'));
    } finally {
      setBusy('');
    }
  };

  const onDraft = () => {
    const res = draftWeek({
      block: data.block,
      week: data.week,
      sunday,
      planning,
      confirmed: data.sessions.filter((s) => s.status === 'confirmed'),
    });
    // Nothing proposed (e.g. outside the block): show why, keep existing drafts.
    if (res.sessions.length === 0) {
      setWarnings({ key: viewKey, list: res.warnings });
      return;
    }
    if (draftIds.length && !window.confirm(t('plannerReplaceDraftsConfirm'))) return;
    void run(async () => {
      await replaceDrafts(teamId, coachId, athlete.id, sunday, res.sessions);
      setWarnings({ key: viewKey, list: res.warnings });
    }, 'draft');
  };

  const onClear = () => {
    if (!draftIds.length || !window.confirm(t('plannerClearDraftsConfirm'))) return;
    void run(async () => {
      await replaceDrafts(teamId, coachId, athlete.id, sunday, []);
      setWarnings({ key: '', list: [] });
    });
  };

  const onConfirmWeek = () => {
    if (!draftIds.length || !window.confirm(t('plannerConfirmWeekConfirm'))) return;
    void run(() => confirmDrafts(teamId, athlete.id, draftIds));
  };

  /** Writes against the latest week doc so concurrent fields are not lost. */
  const writeWeek = (next: PlannerWeek) => saveWeek(teamId, coachId, next);
  const saveDay = (i: number, day: Pick<PlannerWeekDay, 'isRest' | 'context'>) =>
    writeWeek({ ...week, days: week.days.map((d, j) => (j === i ? { ...d, ...day } : d)) });

  if (data.loading) return <div className="text-xs text-slate-500">{t('plannerLoading')}</div>;

  return (
    <div className="space-y-4">
      <section className="bg-white border border-slate-200 rounded-lg shadow-sm">
        {/* Week actions */}
        <div className="flex flex-wrap items-center gap-2 p-3 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900 me-auto">{t('plannerWeekActions')}</h3>
          <button type="button" className={btn} onClick={onDraft} disabled={!!busy}>
            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            {busy === 'draft' ? t('plannerDrafting') : t('plannerDraftWeek')}
          </button>
          <button type="button" className={btn} onClick={onClear} disabled={!!busy || draftIds.length === 0}>
            <Eraser className="w-3.5 h-3.5" />
            {t('plannerClearDrafts')}
          </button>
          <button type="button" className={btn} onClick={onConfirmWeek} disabled={!!busy || draftIds.length === 0}>
            <CheckCheck className="w-3.5 h-3.5" />
            {t('plannerConfirmWeek')}
            {draftIds.length > 0 && <span className="tabular-nums text-slate-500">({draftIds.length})</span>}
          </button>
        </div>

        {(noSlots || error || shownWarnings.length > 0) && (
          <div className="p-3 space-y-2 border-b border-slate-200">
            {noSlots && <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-md p-2">{t('plannerNoSlotsHint')}</div>}
            {error && <div className="text-xs text-red-600" role="alert">{error}</div>}
            {shownWarnings.length > 0 && (
              <div className="bg-amber-50 border border-amber-200 rounded-md p-2">
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-xs font-semibold text-amber-900">{t('plannerWarnings')}</span>
                  <button type="button" className="ms-auto p-0.5 text-amber-700 hover:text-amber-900" aria-label={t('plannerDismiss')}
                    title={t('plannerDismiss')} onClick={() => setWarnings({ key: '', list: [] })}>
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <ul className="space-y-0.5 text-xs text-amber-900">
                  {shownWarnings.map((w, i) => (
                    <li key={i}>
                      <span className="font-medium">{t(WARNING_KEY[w.kind])}:</span> <span dir="auto">{formatDraftWarning(w, t, formatShort)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* Sun..Sat grid */}
        <div className="overflow-x-auto">
          <div className="grid grid-cols-7 min-w-[56rem] divide-x divide-slate-200 rtl:divide-x-reverse">
            {grid.map((g, i) => {
              const day = week.days[i];
              return (
                <div key={g.date} className={`flex flex-col min-h-48 ${day.isRest ? 'bg-slate-50' : ''}`}>
                  <div className={`flex items-center gap-1 px-2 py-1.5 border-b border-slate-200 ${g.date === today ? 'bg-blue-50' : ''}`}>
                    <div className="leading-tight">
                      <div className="text-xs font-semibold text-slate-900">{tCalendarDayName(i)}</div>
                      <div className="text-[11px] text-slate-500 tabular-nums">{formatShort(g.date)}</div>
                    </div>
                    <button type="button" className="ms-auto p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                      aria-label={t('plannerEditDay')} title={t('plannerEditDay')} onClick={() => setDayIndex(i)}>
                      <MoreHorizontal className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex-1 p-1.5 space-y-1.5">
                    {day.isRest && (
                      <div className="flex items-center gap-1 text-[11px] font-medium text-slate-500">
                        <Moon className="w-3 h-3" />
                        {t('plannerRestDay')}
                      </div>
                    )}
                    {day.context.map((c, j) => (
                      <div key={j} className={`text-[11px] border rounded px-1.5 py-0.5 ${CONTEXT_CHIP[c.kind]}`}>
                        <span className="font-medium">{c.label || t(CONTEXT_KIND_KEY[c.kind])}</span>
                        {c.startTime && <span className="opacity-75 tabular-nums"> · {timeRange(c.startTime, c.endTime)}</span>}
                      </div>
                    ))}
                    {g.sessions.map((s) => (
                      <SessionCard key={s.id} session={s} onOpen={() => setEditing({ session: s, date: s.date })}
                        typeLabel={tSessionType(s.sessionType)} />
                    ))}
                  </div>

                  <button type="button" className="m-1.5 mt-0 inline-flex items-center justify-center gap-1 rounded border border-dashed border-slate-300 py-1 text-[11px] text-slate-500 hover:text-blue-700 hover:border-blue-400"
                    onClick={() => setEditing({ session: null, date: g.date })}>
                    <Plus className="w-3 h-3" />
                    {t('plannerAddSession')}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <WeekNotes key={viewKey} week={week} onSave={(notes) => writeWeek({ ...week, ...notes })} />

      {editing && (
        <SessionEditor
          teamId={teamId}
          coachId={coachId}
          athlete={athlete}
          block={data.block}
          session={editing.session}
          defaultDate={editing.date}
          onClose={() => setEditing(null)}
        />
      )}
      {dayIndex !== null && (
        <DayEditor
          day={week.days[dayIndex]}
          dayIndex={dayIndex}
          onSave={(d) => saveDay(dayIndex, d)}
          onClose={() => setDayIndex(null)}
        />
      )}
    </div>
  );
}

function SessionCard({ session: s, onOpen, typeLabel }: { session: PlannedSession; onOpen: () => void; typeLabel: string }) {
  const { t } = useLanguage();
  const draft = s.status === 'draft';
  const sync = SYNC[s.sync?.state ?? 'none'] ?? SYNC.none;
  const syncTitle = s.sync?.state === 'error' && s.sync.error ? `${t(sync.label)}: ${s.sync.error}` : t(sync.label);
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`w-full text-start rounded-md border px-1.5 py-1 text-xs hover:shadow-sm ${
        draft ? 'border-dashed border-slate-400 bg-white/70' : 'border-solid border-blue-200 bg-blue-50/60'
      }`}
    >
      <div className="flex items-center gap-1">
        {draft ? (
          <span className="text-[10px] uppercase tracking-wide text-slate-500">{t('plannerDraft')}</span>
        ) : (
          <span className={`inline-block w-2 h-2 rounded-full shrink-0 ${sync.dot}`} title={syncTitle} aria-label={syncTitle} role="img" />
        )}
        {s.startTime && <span className="tabular-nums text-slate-600">{timeRange(s.startTime, s.endTime)}</span>}
      </div>
      <div className="font-medium text-slate-900 truncate">{s.title || typeLabel}</div>
      {s.place && <div className="text-[11px] text-slate-500 truncate">{s.place}</div>}
    </button>
  );
}
