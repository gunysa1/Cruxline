import { useState } from 'react';
import { useLanguage } from '../../../context/LanguageContext';
import { saveAthleteDay } from '../../../planner/plannerService';
import type { AthleteDay } from '../../../planner/types';
import type { AthleteProfile } from '../../../types/climbing';
import { field, primaryBtn } from '../plannerUi';

interface Props {
  teamId: string;
  uid: string;
  athlete: AthleteProfile;
  date: string;
  day: AthleteDay | null;
}

/** The athlete's own goal / summary / readiness / pain for one day. Mount with key={date}. */
export function DayForm({ teamId, uid, athlete, date, day }: Props) {
  const { t } = useLanguage();
  const [goal, setGoal] = useState(day?.goal ?? '');
  const [summary, setSummary] = useState(day?.summary ?? '');
  const [readiness, setReadiness] = useState<number | null>(day?.readiness ?? null);
  const [pain, setPain] = useState(day?.hasPainFlag ?? false);
  const [painNote, setPainNote] = useState(day?.painNote ?? '');
  const [status, setStatus] = useState<'idle' | 'busy' | 'saved' | 'failed'>('idle');

  const touch = () => status === 'saved' && setStatus('idle');

  const save = async () => {
    setStatus('busy');
    try {
      await saveAthleteDay(teamId, {
        id: `${athlete.id}_${date}`,
        teamId,
        coachId: athlete.coachId,
        athleteId: athlete.id,
        athleteUid: uid,
        date,
        goal,
        summary,
        readiness,
        hasPainFlag: pain,
        painNote: pain ? painNote : '',
      });
      setStatus('saved');
    } catch (err) {
      console.error(err);
      setStatus('failed');
    }
  };

  const label = 'block text-xs font-medium text-slate-600 space-y-1';
  return (
    <section className="bg-white border border-slate-200 rounded-lg p-3 space-y-3" aria-label={t('athMyDay')}>
      <h3 className="text-sm font-semibold text-slate-900">{t('athMyDay')}</h3>
      <label className={label}>
        {t('athGoal')}
        <textarea className={field} rows={2} maxLength={1000} value={goal} onChange={(e) => { setGoal(e.target.value); touch(); }} />
      </label>
      <fieldset className="space-y-1">
        <legend className="text-xs font-medium text-slate-600">{t('athReadiness')}</legend>
        <div className="flex items-center gap-1" dir="ltr">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={readiness === n}
              onClick={() => { setReadiness(n); touch(); }}
              className={`size-9 rounded-full border text-sm font-medium tabular-nums ${
                readiness === n ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white border-slate-300 text-slate-700'
              }`}
            >
              {n}
            </button>
          ))}
          {readiness !== null && (
            <button type="button" className="ms-1 text-xs text-slate-500 underline" onClick={() => { setReadiness(null); touch(); }}>
              {t('athReadinessClear')}
            </button>
          )}
        </div>
      </fieldset>
      <label className="flex items-center gap-2 text-sm text-slate-800">
        <input type="checkbox" className="size-4" checked={pain} onChange={(e) => { setPain(e.target.checked); touch(); }} />
        {t('athPain')}
      </label>
      {pain && (
        <label className={label}>
          {t('athPainNote')}
          <input className={field} maxLength={500} value={painNote} onChange={(e) => { setPainNote(e.target.value); touch(); }} />
        </label>
      )}
      <label className={label}>
        {t('athSummary')}
        <textarea className={field} rows={3} maxLength={1000} value={summary} onChange={(e) => { setSummary(e.target.value); touch(); }} />
      </label>
      <div className="flex items-center gap-3">
        <button type="button" className={primaryBtn} disabled={status === 'busy'} onClick={save}>{t('athSaveDay')}</button>
        {status === 'saved' && <span className="text-xs text-emerald-700" role="status">{t('plannerSaved')}</span>}
        {status === 'failed' && <span className="text-xs text-red-600" role="alert">{t('athSaveFailed')}</span>}
      </div>
    </section>
  );
}
