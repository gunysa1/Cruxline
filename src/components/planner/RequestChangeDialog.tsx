import { useState } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import type { UiKey } from '../../i18n/translations';
import { createChangeRequest } from '../../planner/plannerService';
import type { PlannedSession } from '../../planner/types';
import type { AthleteProfile } from '../../types/climbing';
import { Dialog, btn, field, primaryBtn } from './plannerUi';

interface Props {
  teamId: string;
  athlete: AthleteProfile;
  /** The day the request is about (YYYY-MM-DD). */
  date: string;
  /** The session the request is about, if any. */
  session?: PlannedSession | null;
  onClose: () => void;
  onSent?: () => void;
}

type Err = 'message' | 'date' | 'endBeforeStart' | 'endWithoutStart';
const ERR_KEY: Record<Err, UiKey> = {
  message: 'reqErrMessage',
  date: 'reqErrDate',
  endBeforeStart: 'reqErrEndBeforeStart',
  endWithoutStart: 'reqErrEndWithoutStart',
};
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Validates the request form; exported for testing. */
export function validateRequestForm(f: { message: string; proposedDate: string; start: string; end: string }): Err[] {
  const errs: Err[] = [];
  if (!f.message.trim()) errs.push('message');
  if (f.proposedDate && (!DATE_RE.test(f.proposedDate) || Number.isNaN(Date.parse(f.proposedDate)))) errs.push('date');
  if (f.end && !f.start) errs.push('endWithoutStart');
  else if (f.start && f.end && f.end <= f.start) errs.push('endBeforeStart');
  return errs;
}

/** Athlete asks the coach for a schedule change; never edits a workout directly. */
export function RequestChangeDialog({ teamId, athlete, date, session, onClose, onSent }: Props) {
  const { t, formatShort } = useLanguage();
  const [message, setMessage] = useState('');
  const [proposedDate, setProposedDate] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [errors, setErrors] = useState<Err[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const submit = async () => {
    const errs = validateRequestForm({ message, proposedDate, start, end });
    setErrors(errs);
    if (errs.length > 0) return;
    setBusy(true);
    setFailed(false);
    try {
      await createChangeRequest(teamId, {
        coachId: athlete.coachId,
        athleteId: athlete.id,
        athleteUid: athlete.linkedUid,
        sessionIds: session ? [session.id] : [],
        date,
        message: message.trim(),
        proposedDate,
        proposedStartTime: start,
        proposedEndTime: end,
      });
      onSent?.();
      onClose();
    } catch (err) {
      console.error(err);
      setFailed(true);
      setBusy(false);
    }
  };

  const label = 'block text-xs font-medium text-slate-600 space-y-1';
  const has = (e: Err) => errors.includes(e);
  return (
    <Dialog title={`${t('reqDialogTitle')} · ${formatShort(date)}`} onClose={onClose}>
      <label className={label}>
        {t('reqMessage')}
        <textarea className={field} rows={3} maxLength={1000} value={message} aria-invalid={has('message')} onChange={(e) => setMessage(e.target.value)} />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className={`${label} col-span-2`}>
          {t('reqProposedDate')}
          <input type="date" className={field} value={proposedDate} aria-invalid={has('date')} onChange={(e) => setProposedDate(e.target.value)} />
        </label>
        <label className={label}>
          {t('reqProposedStart')}
          <input type="time" className={field} value={start} aria-invalid={has('endWithoutStart')} onChange={(e) => setStart(e.target.value)} />
        </label>
        <label className={label}>
          {t('reqProposedEnd')}
          <input type="time" className={field} value={end} aria-invalid={has('endBeforeStart') || has('endWithoutStart')} onChange={(e) => setEnd(e.target.value)} />
        </label>
      </div>
      {errors.length > 0 && (
        <ul className="text-xs text-red-600 list-disc ps-4" role="alert">
          {errors.map((e) => <li key={e}>{t(ERR_KEY[e])}</li>)}
        </ul>
      )}
      {failed && <div className="text-xs text-red-600" role="alert">{t('plannerSaveFailed')}</div>}
      <div className="flex justify-end gap-2">
        <button type="button" className={btn} onClick={onClose}>{t('plannerCancel')}</button>
        <button type="button" className={primaryBtn} disabled={busy} onClick={submit}>{t('reqSend')}</button>
      </div>
    </Dialog>
  );
}
