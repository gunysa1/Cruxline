import { useState } from 'react';
import { useLanguage } from '../../../context/LanguageContext';
import { SHARE_FORBIDDEN_ERROR } from '../../../calendar/syncEngine';
import { optInStatus } from '../../../planner/athleteWeek';
import { saveOptIn } from '../../../planner/plannerService';
import type { CalendarOptIn } from '../../../planner/types';
import { fillTemplate } from '../../../planner/weekGrid';
import type { AthleteProfile } from '../../../types/climbing';
import { field, primaryBtn } from '../plannerUi';

const EMAIL_RE = /^[^@\s]+@[^@\s]+$/;

interface Props {
  teamId: string;
  uid: string;
  athlete: AthleteProfile;
  optIn: CalendarOptIn | null;
  defaultEmail: string;
}

/** "Add to my Google Calendar" opt-in; the coach's browser does the actual sharing. */
export function CalendarOptInCard({ teamId, uid, athlete, optIn, defaultEmail }: Props) {
  const { t } = useLanguage();
  const [enabled, setEnabled] = useState(optIn?.enabled ?? false);
  const [email, setEmail] = useState(optIn?.email || defaultEmail);
  const [error, setError] = useState<'' | 'email' | 'save'>('');
  const [busy, setBusy] = useState(false);
  const status = optInStatus(optIn);
  const dirty = enabled !== (optIn?.enabled ?? false) || email.trim() !== (optIn?.email || defaultEmail);

  const save = async () => {
    const e = email.trim();
    if (!EMAIL_RE.test(e) || e.length > 254) {
      setError('email');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await saveOptIn(teamId, {
        id: athlete.id,
        teamId,
        coachId: athlete.coachId,
        athleteId: athlete.id,
        athleteUid: uid,
        enabled,
        email: e,
        state: 'pending',
        aclRuleId: '',
        sharedEmail: '',
        error: '',
      });
    } catch (err) {
      console.error(err);
      setError('save');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="bg-white border border-slate-200 rounded-lg p-3 space-y-3" aria-label={t('athCalendar')}>
      <h3 className="text-sm font-semibold text-slate-900">{t('athCalendar')}</h3>
      <label className="flex items-center gap-2 text-sm text-slate-800">
        <input type="checkbox" className="size-4" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
        {t('athCalendarToggle')}
      </label>
      <label className="block text-xs font-medium text-slate-600 space-y-1">
        {t('athCalendarEmail')}
        <input
          type="email"
          dir="ltr"
          autoComplete="email"
          className={field}
          maxLength={254}
          value={email}
          aria-invalid={error === 'email'}
          onChange={(e) => setEmail(e.target.value)}
        />
      </label>
      {status !== 'off' && (
        <div className={`text-xs ${status === 'error' ? 'text-red-600' : status === 'shared' ? 'text-emerald-700' : 'text-amber-700'}`} role="status">
          {status === 'pending' && t('athCalPending')}
          {status === 'shared' && t('athCalShared')}
          {status === 'error' &&
            (optIn?.error.startsWith(SHARE_FORBIDDEN_ERROR)
              ? t('athCalErrForbidden')
              : fillTemplate(t('athCalError'), { error: optIn?.error || '' }))}
        </div>
      )}
      {error && <div className="text-xs text-red-600" role="alert">{error === 'email' ? t('athCalErrEmail') : t('athSaveFailed')}</div>}
      <button type="button" className={primaryBtn} disabled={busy || (!dirty && !!optIn) || (!optIn && !enabled)} onClick={save}>{t('athCalendarSave')}</button>
    </section>
  );
}
