import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import type { UiKey } from '../../i18n/translations';
import type { DayContextItem, DayContextKind, PlannerWeekDay } from '../../planner/types';
import { validateContextItem, type TimeError } from '../../planner/weekGrid';
import { Dialog, btn, field, primaryBtn } from './plannerUi';

export const CONTEXT_KINDS: DayContextKind[] = ['school', 'team', 'competition', 'travel', 'busy', 'other'];

export const CONTEXT_KIND_KEY: Record<DayContextKind, UiKey> = {
  school: 'plannerCtxSchool',
  team: 'plannerCtxTeam',
  competition: 'plannerCtxCompetition',
  travel: 'plannerCtxTravel',
  busy: 'plannerCtxBusy',
  other: 'plannerCtxOther',
};

const TIME_ERROR_KEY: Record<TimeError, UiKey> = {
  startTime: 'plannerErrStartTime',
  endTime: 'plannerErrEndTime',
  endBeforeStart: 'plannerErrEndBeforeStart',
  endWithoutStart: 'plannerErrEndWithoutStart',
};

interface DayEditorProps {
  day: PlannerWeekDay;
  dayIndex: number;
  onSave: (day: Pick<PlannerWeekDay, 'isRest' | 'context'>) => Promise<void>;
  onClose: () => void;
}

/** Rest toggle and context items (school, team, competition…) for one day. */
export function DayEditor({ day, dayIndex, onSave, onClose }: DayEditorProps) {
  const { t, tCalendarDayName, formatShort } = useLanguage();
  const [isRest, setIsRest] = useState(day.isRest);
  const [items, setItems] = useState<DayContextItem[]>(day.context);
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const patch = (i: number, p: Partial<DayContextItem>) => setItems((xs) => xs.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const errorsOf = items.map(validateContextItem);
  const invalid = errorsOf.some((e) => e.length > 0);

  const submit = async () => {
    if (invalid) {
      setShowErrors(true);
      return;
    }
    setBusy(true);
    setFailed(false);
    try {
      await onSave({ isRest, context: items.map((x) => ({ ...x, label: x.label.trim(), startTime: x.startTime.trim(), endTime: x.endTime.trim() })) });
      onClose();
    } catch (err) {
      console.error(err);
      setFailed(true);
      setBusy(false);
    }
  };

  return (
    <Dialog title={`${t('plannerDayTitle')} · ${tCalendarDayName(dayIndex)} ${formatShort(day.date)}`} onClose={onClose}>
      <label className="flex items-center gap-2 text-sm text-slate-800">
        <input type="checkbox" checked={isRest} onChange={(e) => setIsRest(e.target.checked)} />
        {t('plannerMarkRest')}
      </label>

      <div className="space-y-2">
        <div className="text-xs font-medium text-slate-600">{t('plannerDayContext')}</div>
        {items.map((item, i) => (
          <div key={i} className="border border-slate-200 rounded-md p-2 space-y-2">
            <div className="flex items-center gap-2">
              <select aria-label={t('plannerContextKind')} className={`${field} w-auto`} value={item.kind}
                onChange={(e) => patch(i, { kind: e.target.value as DayContextKind })}>
                {CONTEXT_KINDS.map((k) => <option key={k} value={k}>{t(CONTEXT_KIND_KEY[k])}</option>)}
              </select>
              <input aria-label={t('plannerContextLabel')} placeholder={t('plannerContextLabel')} className={field}
                value={item.label} maxLength={120} onChange={(e) => patch(i, { label: e.target.value })} />
              <button type="button" className="p-1 text-slate-400 hover:text-red-600" aria-label={t('plannerRemoveContext')}
                title={t('plannerRemoveContext')} onClick={() => setItems((xs) => xs.filter((_, j) => j !== i))}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-1 text-xs text-slate-600 grow">
                {t('plannerStartTime')}
                <input type="time" className={field} value={item.startTime}
                  aria-invalid={showErrors && errorsOf[i].some((e) => e === 'startTime' || e === 'endWithoutStart')}
                  onChange={(e) => patch(i, { startTime: e.target.value })} />
              </label>
              <label className="flex items-center gap-1 text-xs text-slate-600 grow">
                {t('plannerEndTime')}
                <input type="time" className={field} value={item.endTime}
                  aria-invalid={showErrors && errorsOf[i].some((e) => e === 'endTime' || e === 'endBeforeStart')}
                  onChange={(e) => patch(i, { endTime: e.target.value })} />
              </label>
            </div>
            {showErrors && errorsOf[i].length > 0 && (
              <div className="text-xs text-red-600" role="alert">{errorsOf[i].map((e) => t(TIME_ERROR_KEY[e])).join(' ')}</div>
            )}
          </div>
        ))}
        {items.length < 10 && (
          <button type="button" className="text-xs text-blue-600 hover:text-blue-800 inline-flex items-center gap-1"
            onClick={() => setItems((xs) => [...xs, { kind: 'school', label: '', startTime: '', endTime: '' }])}>
            <Plus className="w-3 h-3" />
            {t('plannerAddContext')}
          </button>
        )}
      </div>

      {failed && <div className="text-xs text-red-600" role="alert">{t('plannerActionFailed')}</div>}
      <div className="flex justify-end gap-2">
        <button type="button" className={btn} onClick={onClose} disabled={busy}>{t('plannerCancel')}</button>
        <button type="button" className={primaryBtn} onClick={submit} disabled={busy}>{t('plannerApply')}</button>
      </div>
    </Dialog>
  );
}
