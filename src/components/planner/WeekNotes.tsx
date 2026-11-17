import { useState } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import type { UiKey } from '../../i18n/translations';
import type { PlannerWeek } from '../../planner/types';
import { field, primaryBtn } from './plannerUi';

type NoteKey = 'weeklyGoals' | 'weeklyCoachNotes' | 'weeklyStrengthSummary';

const NOTES: Array<{ key: NoteKey; label: UiKey }> = [
  { key: 'weeklyGoals', label: 'plannerWeeklyGoals' },
  { key: 'weeklyCoachNotes', label: 'plannerWeeklyCoachNotes' },
  { key: 'weeklyStrengthSummary', label: 'plannerWeeklyStrengthSummary' },
];

interface WeekNotesProps {
  /** Mount with a key per athlete+week so local edits never carry over. */
  week: PlannerWeek;
  onSave: (notes: Pick<PlannerWeek, NoteKey>) => Promise<void>;
}

export function WeekNotes({ week, onSave }: WeekNotesProps) {
  const { t } = useLanguage();
  const [notes, setNotes] = useState<Pick<PlannerWeek, NoteKey>>(() => ({
    weeklyGoals: week.weeklyGoals,
    weeklyCoachNotes: week.weeklyCoachNotes,
    weeklyStrengthSummary: week.weeklyStrengthSummary,
  }));
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle');

  const submit = async () => {
    setStatus('saving');
    try {
      await onSave(notes);
      setDirty(false);
      setStatus('saved');
    } catch (err) {
      console.error(err);
      setStatus('failed');
    }
  };

  return (
    <section className="bg-white border border-slate-200 rounded-lg shadow-sm p-4 space-y-3">
      <div className="flex items-center gap-2">
        <h3 className="text-sm font-semibold text-slate-900">{t('plannerWeekNotes')}</h3>
        <div className="ms-auto flex items-center gap-2">
          {dirty && <span className="text-xs text-amber-600">{t('plannerUnsaved')}</span>}
          {!dirty && status === 'saved' && <span className="text-xs text-green-600">{t('plannerSaved')}</span>}
          {status === 'failed' && <span className="text-xs text-red-600" role="alert">{t('plannerActionFailed')}</span>}
          <button type="button" className={primaryBtn} onClick={submit} disabled={!dirty || status === 'saving'}>
            {status === 'saving' ? t('plannerSaving') : t('plannerSaveNotes')}
          </button>
        </div>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        {NOTES.map(({ key, label }) => (
          <label key={key} className="block text-xs font-medium text-slate-600 space-y-1">
            {t(label)}
            <textarea
              className={`${field} min-h-24`}
              value={notes[key]}
              maxLength={2000}
              onChange={(e) => {
                setNotes((n) => ({ ...n, [key]: e.target.value }));
                setDirty(true);
              }}
            />
          </label>
        ))}
      </div>
    </section>
  );
}
