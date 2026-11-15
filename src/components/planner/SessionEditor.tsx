import { useState } from 'react';
import { Check, Trash2 } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import type { UiKey } from '../../i18n/translations';
import { deletePlannedSession, savePlannedSession } from '../../planner/plannerService';
import type { PlannedSession, PlannerBlock } from '../../planner/types';
import { formFromSession, formToPatch, newSessionForm, type SessionForm, type SessionFormError } from '../../planner/weekGrid';
import type { AthleteProfile, SessionType } from '../../types/climbing';
import { SESSION_TYPES } from '../../utils/climbing';
import { Dialog, btn, field, primaryBtn } from './plannerUi';

const ERROR_KEY: Record<SessionFormError, UiKey> = {
  date: 'plannerErrDate',
  startTime: 'plannerErrStartTime',
  endTime: 'plannerErrEndTime',
  endBeforeStart: 'plannerErrEndBeforeStart',
  endWithoutStart: 'plannerErrEndWithoutStart',
};

interface SessionEditorProps {
  teamId: string;
  coachId: string;
  athlete: AthleteProfile;
  block: PlannerBlock | null;
  /** The session being edited, or null for a new one on `defaultDate`. */
  session: PlannedSession | null;
  defaultDate: string;
  onClose: () => void;
}

export function SessionEditor({ teamId, coachId, athlete, block, session, defaultDate, onClose }: SessionEditorProps) {
  const { t, tSessionType } = useLanguage();
  const [form, setForm] = useState<SessionForm>(() => (session ? formFromSession(session) : newSessionForm(defaultDate)));
  const [errors, setErrors] = useState<SessionFormError[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const isDraft = !session || session.status === 'draft';
  const set = <K extends keyof SessionForm>(k: K, v: SessionForm[K]) => setForm((f) => ({ ...f, [k]: v }));
  const toggleRow = (id: string) =>
    set('rowIds', form.rowIds.includes(id) ? form.rowIds.filter((r) => r !== id) : [...form.rowIds, id]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setFailed(false);
    try {
      await fn();
      onClose();
    } catch (err) {
      console.error(err);
      setFailed(true);
      setBusy(false);
    }
  };

  /** Saves the form. `confirm` promotes a draft; a confirmed session is never demoted. */
  const save = (confirm: boolean) => {
    const res = formToPatch(form);
    if (!res.ok) {
      setErrors(res.errors);
      return;
    }
    setErrors([]);
    void run(async () => {
      await savePlannedSession(teamId, coachId, {
        ...res.patch,
        id: session?.id,
        athleteId: athlete.id,
        athleteUid: athlete.linkedUid || session?.athleteUid || '',
        ...(confirm ? { status: 'confirmed' as const } : session ? {} : { status: 'draft' as const }),
      });
    });
  };

  const remove = () => {
    if (!session || !window.confirm(t('plannerDeleteSessionConfirm'))) return;
    void run(() => deletePlannedSession(teamId, session));
  };

  const rows = block?.rows ?? [];
  const has = (e: SessionFormError) => errors.includes(e);
  const label = 'block text-xs font-medium text-slate-600 space-y-1';

  return (
    <Dialog title={session ? t('plannerEditSession') : t('plannerNewSession')} onClose={onClose} wide>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <label className={`${label} col-span-2 sm:col-span-1`}>
          {t('plannerDate')}
          <input type="date" className={field} value={form.date} aria-invalid={has('date')} onChange={(e) => set('date', e.target.value)} />
        </label>
        <label className={label}>
          {t('plannerStartTime')}
          <input type="time" className={field} value={form.startTime}
            aria-invalid={has('startTime') || has('endWithoutStart')} onChange={(e) => set('startTime', e.target.value)} />
        </label>
        <label className={label}>
          {t('plannerEndTime')}
          <input type="time" className={field} value={form.endTime}
            aria-invalid={has('endTime') || has('endBeforeStart')} onChange={(e) => set('endTime', e.target.value)} />
        </label>
        <label className={`${label} col-span-2`}>
          {t('plannerSessionTitle')}
          <input className={field} value={form.title} maxLength={120} onChange={(e) => set('title', e.target.value)} />
        </label>
        <label className={`${label} col-span-2 sm:col-span-1`}>
          {t('plannerSessionType')}
          <select className={field} value={form.sessionType} onChange={(e) => set('sessionType', e.target.value as SessionType)}>
            {SESSION_TYPES.map((s) => (
              <option key={s} value={s}>{tSessionType(s)}</option>
            ))}
          </select>
        </label>
        <label className={`${label} col-span-2`}>
          {t('plannerPlace')}
          <input className={field} value={form.place} maxLength={120} onChange={(e) => set('place', e.target.value)} />
        </label>
        <label className={`${label} col-span-2 sm:col-span-1`}>
          {t('plannerGradeRange')}
          <input className={field} value={form.gradeRange} maxLength={40} onChange={(e) => set('gradeRange', e.target.value)} />
        </label>
      </div>

      <fieldset className="space-y-1">
        <legend className="text-xs font-medium text-slate-600 mb-1">{t('plannerLinkedRows')}</legend>
        {rows.length === 0 ? (
          <div className="text-xs text-slate-500">{t('plannerNoBlockRows')}</div>
        ) : (
          <div className="max-h-40 overflow-y-auto border border-slate-200 rounded-md divide-y divide-slate-100">
            {rows.map((r) => (
              <label key={r.id} className="flex items-center gap-2 px-2 py-1.5 text-xs text-slate-800 cursor-pointer hover:bg-slate-50">
                <input type="checkbox" checked={form.rowIds.includes(r.id)} onChange={() => toggleRow(r.id)} />
                <span className="font-medium">{r.exercise || '—'}</span>
                {r.group && <span className="text-slate-500">· {r.group}</span>}
                <span className="ms-auto text-slate-400">{tSessionType(r.sessionType)}</span>
              </label>
            ))}
          </div>
        )}
      </fieldset>

      <label className={label}>
        {t('plannerPrescription')}
        <textarea className={`${field} min-h-24`} value={form.prescription} maxLength={4000}
          onChange={(e) => set('prescription', e.target.value)} />
      </label>

      {errors.length > 0 && (
        <ul className="text-xs text-red-600 space-y-0.5" role="alert">
          {errors.map((e) => <li key={e}>{t(ERROR_KEY[e])}</li>)}
        </ul>
      )}
      {failed && <div className="text-xs text-red-600" role="alert">{t('plannerActionFailed')}</div>}

      <div className="flex flex-wrap items-center gap-2">
        {session && (
          <button type="button" className={`${btn} text-red-600`} onClick={remove} disabled={busy}>
            <Trash2 className="w-3.5 h-3.5" />
            {t('plannerDeleteSession')}
          </button>
        )}
        <div className="ms-auto flex flex-wrap gap-2">
          <button type="button" className={btn} onClick={onClose} disabled={busy}>{t('plannerCancel')}</button>
          <button type="button" className={isDraft ? btn : primaryBtn} onClick={() => save(false)} disabled={busy}>
            {t('plannerSaveSession')}
          </button>
          {isDraft && (
            <button type="button" className={primaryBtn} onClick={() => save(true)} disabled={busy}>
              <Check className="w-3.5 h-3.5" />
              {session ? t('plannerConfirmSession') : t('plannerSaveAndConfirm')}
            </button>
          )}
        </div>
      </div>
    </Dialog>
  );
}
