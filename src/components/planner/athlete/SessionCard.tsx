import { useState } from 'react';
import { Check, MapPin } from 'lucide-react';
import { useLanguage } from '../../../context/LanguageContext';
import { saveTrainingSession } from '../../../firebase/firestoreService';
import { buildPlannedLog } from '../../../planner/athleteWeek';
import type { AthleteDay, PlannedSession } from '../../../planner/types';
import { fillTemplate } from '../../../planner/weekGrid';
import type { AthleteProfile, TrainingSession } from '../../../types/climbing';
import { btn, field, primaryBtn } from '../plannerUi';

interface Props {
  teamId: string;
  uid: string;
  athlete: AthleteProfile;
  session: PlannedSession;
  day: AthleteDay | null;
  log: TrainingSession | null;
  onRequestChange: () => void;
}

/** One confirmed session plus its "How did it go?" log. */
export function SessionCard({ teamId, uid, athlete, session, day, log, onRequestChange }: Props) {
  const { t, tSessionType } = useLanguage();
  const [open, setOpen] = useState(false);
  const timed = !!(session.startTime && session.endTime);

  return (
    <article className="bg-white border border-slate-200 rounded-lg p-3 space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <div className="text-xs text-slate-500 tabular-nums" dir="ltr">
            {session.startTime ? [session.startTime, session.endTime].filter(Boolean).join('–') : <span dir="auto">{t('athAllDay')}</span>}
          </div>
          <h3 className="text-sm font-semibold text-slate-900 break-words">{session.title || tSessionType(session.sessionType)}</h3>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600">
            {session.title && <span>{tSessionType(session.sessionType)}</span>}
            {session.place && (
              <span className="inline-flex items-center gap-0.5">
                <MapPin className="size-3" aria-hidden="true" />
                {session.place}
              </span>
            )}
            {session.gradeRange && <span dir="ltr">{session.gradeRange}</span>}
          </div>
        </div>
        {log && (
          <span className="inline-flex items-center gap-1 shrink-0 text-xs font-medium text-emerald-700 bg-emerald-50 rounded-full px-2 py-0.5">
            <Check className="size-3.5" aria-hidden="true" />
            {t('athLogged')}
          </span>
        )}
      </div>
      {session.prescription && <p className="text-sm text-slate-800 whitespace-pre-wrap break-words">{session.prescription}</p>}
      {log && !open && (
        <div className="text-xs text-slate-600 tabular-nums">
          RPE {log.rpe} · {fillTemplate(t('athDurationLoad'), { min: log.durationMinutes, load: log.load })}
        </div>
      )}

      {open ? (
        <LogForm
          teamId={teamId}
          uid={uid}
          athlete={athlete}
          session={session}
          day={day}
          log={log}
          timed={timed}
          onDone={() => setOpen(false)}
        />
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={primaryBtn} onClick={() => setOpen(true)}>
            {log ? t('athEditLog') : t('athHowDidItGo')}
          </button>
          <button type="button" className={btn} onClick={onRequestChange}>{t('athRequestChange')}</button>
        </div>
      )}
    </article>
  );
}

interface FormProps {
  teamId: string;
  uid: string;
  athlete: AthleteProfile;
  session: PlannedSession;
  day: AthleteDay | null;
  log: TrainingSession | null;
  timed: boolean;
  onDone: () => void;
}

function LogForm({ teamId, uid, athlete, session, day, log, timed, onDone }: FormProps) {
  const { t, tRpe } = useLanguage();
  const [rpe, setRpe] = useState(log?.rpe ?? 0);
  const [minutes, setMinutes] = useState(log && !timed ? String(log.durationMinutes) : '');
  const [note, setNote] = useState(log?.athleteFeedback ?? '');
  const [error, setError] = useState<'rpe' | 'minutes' | 'save' | ''>('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const built = buildPlannedLog({ teamId, athlete, uid, session, day, rpe, minutes, note, existing: log });
    if (!built.ok) {
      setError(built.error);
      return;
    }
    setBusy(true);
    setError('');
    try {
      await saveTrainingSession(built.params);
      onDone();
    } catch (err) {
      console.error(err);
      setError('save');
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3 border-t border-slate-100 pt-3">
      <fieldset className="space-y-1">
        <legend className="text-xs font-medium text-slate-600">{t('athRpe')}</legend>
        <div className="grid grid-cols-5 gap-1" dir="ltr">
          {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={rpe === n}
              onClick={() => setRpe(n)}
              className={`h-9 rounded-md border text-sm font-medium tabular-nums ${
                rpe === n ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white border-slate-300 text-slate-700'
              }`}
            >
              {n}
            </button>
          ))}
        </div>
        {rpe > 0 && <div className="text-xs text-slate-500">{tRpe(rpe)}</div>}
      </fieldset>
      {!timed && (
        <label className="block text-xs font-medium text-slate-600 space-y-1">
          {t('athMinutes')}
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={360}
            step={1}
            className={field}
            value={minutes}
            aria-invalid={error === 'minutes'}
            onChange={(e) => setMinutes(e.target.value)}
          />
        </label>
      )}
      <label className="block text-xs font-medium text-slate-600 space-y-1">
        {t('athNote')}
        <textarea className={field} rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      {error && (
        <div className="text-xs text-red-600" role="alert">
          {error === 'rpe' ? t('athErrRpe') : error === 'minutes' ? t('athErrMinutes') : t('athSaveFailed')}
        </div>
      )}
      <div className="flex gap-2">
        <button type="button" className={primaryBtn} disabled={busy} onClick={save}>{t('athSaveLog')}</button>
        <button type="button" className={btn} onClick={onDone}>{t('plannerCancel')}</button>
      </div>
    </div>
  );
}
