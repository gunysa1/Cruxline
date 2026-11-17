import { useState } from 'react';
import { useLanguage } from '../../../context/LanguageContext';
import { withdrawChangeRequest } from '../../../planner/plannerService';
import type { ChangeRequest } from '../../../planner/types';
import { fillTemplate } from '../../../planner/weekGrid';
import { btn } from '../plannerUi';

const BADGE: Record<ChangeRequest['status'], string> = {
  pending: 'bg-amber-50 text-amber-800',
  approved: 'bg-emerald-50 text-emerald-800',
  rejected: 'bg-red-50 text-red-700',
  withdrawn: 'bg-slate-100 text-slate-600',
};

/** The athlete's requests for the selected day; pending ones can be withdrawn. */
export function DayRequests({ teamId, requests }: { teamId: string; requests: ChangeRequest[] }) {
  const { t, formatShort } = useLanguage();
  const [busyId, setBusyId] = useState('');
  const [failed, setFailed] = useState(false);
  if (requests.length === 0) return null;

  const statusText = (s: ChangeRequest['status']) =>
    s === 'pending' ? t('athReqPending') : s === 'approved' ? t('athReqApproved') : t('athReqRejected');

  const withdraw = async (id: string) => {
    setBusyId(id);
    setFailed(false);
    try {
      await withdrawChangeRequest(teamId, id);
    } catch (err) {
      console.error(err);
      setFailed(true);
    } finally {
      setBusyId('');
    }
  };

  return (
    <section className="space-y-2" aria-label={t('athRequests')}>
      <h3 className="text-xs font-semibold text-slate-600">{t('athRequests')}</h3>
      {requests.map((r) => {
        const proposed = [r.proposedDate && formatShort(r.proposedDate), [r.proposedStartTime, r.proposedEndTime].filter(Boolean).join('–')]
          .filter(Boolean)
          .join(' ');
        return (
          <div key={r.id} className="bg-white border border-slate-200 rounded-lg p-2.5 space-y-1.5">
            <span className={`inline-block text-xs font-medium rounded-full px-2 py-0.5 ${BADGE[r.status]}`}>{statusText(r.status)}</span>
            <p className="text-sm text-slate-900 whitespace-pre-wrap break-words">{r.message}</p>
            {proposed && <p className="text-xs text-slate-600">{fillTemplate(t('reqProposes'), { when: proposed })}</p>}
            {r.coachReply && <p className="text-xs text-slate-700 break-words">{fillTemplate(t('athReqCoachReply'), { reply: r.coachReply })}</p>}
            {r.status === 'pending' && (
              <button type="button" className={btn} disabled={busyId === r.id} onClick={() => withdraw(r.id)}>
                {t('athReqWithdraw')}
              </button>
            )}
          </div>
        );
      })}
      {failed && <div className="text-xs text-red-600" role="alert">{t('athSaveFailed')}</div>}
    </section>
  );
}
