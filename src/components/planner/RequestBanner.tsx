import { useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { useLanguage } from '../../context/LanguageContext';
import { decideChangeRequest, getPlannerDb, savePlannedSession } from '../../planner/plannerService';
import { belongsToRequester, resolveRequest } from '../../planner/requests';
import { athleteIdentity } from '../../planner/blockEdit';
import type { ChangeRequest, PlannedSession, PlannerBlock } from '../../planner/types';
import type { AthleteProfile } from '../../types/climbing';
import { fillTemplate } from '../../planner/weekGrid';
import { btn, field, primaryBtn } from './plannerUi';
import { SessionEditor } from './SessionEditor';

interface Props {
  teamId: string;
  coachId: string;
  athlete: AthleteProfile;
  block: PlannerBlock | null;
  requests: ChangeRequest[];
  /** Sessions already loaded for the visible window; others are fetched by id. */
  sessions: PlannedSession[];
}

/** Pending change requests for one athlete, with approve / reject. */
export function RequestBanner({ teamId, coachId, athlete, block, requests, sessions }: Props) {
  const { t, formatShort } = useLanguage();
  const pending = requests.filter((r) => r.status === 'pending').sort((a, b) => a.date.localeCompare(b.date));
  const [fetched, setFetched] = useState<Record<string, PlannedSession | null>>({});
  const [busyId, setBusyId] = useState('');
  const [failed, setFailed] = useState(false);
  /** Reply box open for a request: rejecting, or approving a day-level request. */
  const [replying, setReplying] = useState<{ id: string; reply: string; decision: 'approved' | 'rejected' } | null>(null);
  const [editing, setEditing] = useState<{ req: ChangeRequest; session: PlannedSession } | null>(null);

  // Requests may refer to sessions outside the loaded window: fetch those by id.
  // Only this athlete's sessions can be acted on (a request may name foreign ids).
  const own = sessions.filter((s) => s.athleteId === athlete.id);
  const known = new Set(own.map((s) => s.id));
  const unknownIds = [...new Set(pending.flatMap((r) => r.sessionIds))].filter((id) => !known.has(id) && !(id in fetched));
  const unknownKey = unknownIds.join(',');
  useEffect(() => {
    if (!unknownKey) return;
    let cancelled = false;
    const ids = unknownKey.split(',');
    getPlannerDb()
      .then((db) =>
        Promise.all(
          ids.map(async (id) => {
            try {
              const snap = await getDoc(doc(db, 'teams', teamId, 'plannedSessions', id));
              const s = snap.exists() ? (snap.data() as PlannedSession) : null;
              return [id, s && s.athleteId === athlete.id ? s : null] as const;
            } catch {
              return [id, null] as const;
            }
          }),
        ),
      )
      .then((pairs) => {
        if (!cancelled) setFetched((f) => ({ ...f, ...Object.fromEntries(pairs) }));
      })
      .catch((err) => console.error(err));
    return () => {
      cancelled = true;
    };
  }, [unknownKey, teamId, athlete.id]);

  if (pending.length === 0) return null;

  const pool = [...own, ...Object.values(fetched).filter((s): s is PlannedSession => !!s && s.athleteId === athlete.id)];
  const loadingFor = (r: ChangeRequest) => r.sessionIds.some((id) => !known.has(id) && !(id in fetched));

  const run = async (id: string, fn: () => Promise<void>) => {
    setBusyId(id);
    setFailed(false);
    try {
      await fn();
    } catch (err) {
      console.error(err);
      setFailed(true);
    } finally {
      setBusyId('');
    }
  };

  const approve = (req: ChangeRequest) => {
    const res = resolveRequest(req, pool);
    if (res.kind === 'missing') return;
    if (res.kind === 'dayLevel') {
      setReplying({ id: req.id, reply: '', decision: 'approved' });
      return;
    }
    if (res.kind === 'manual') {
      setEditing({ req, session: res.sessions[0] });
      return;
    }
    // Never move a session to another athlete: identity is the session's own athlete.
    if (!belongsToRequester(req, res.session) || res.session.athleteId !== athlete.id) return;
    void run(req.id, async () => {
      const { athleteId, athleteUid } = athleteIdentity(athlete);
      const { date, startTime, endTime } = res.patch;
      await savePlannedSession(teamId, coachId, { id: res.session.id, athleteId, athleteUid, date, startTime, endTime });
      await decideChangeRequest(teamId, req.id, 'approved', '');
    });
  };

  const decide = () => {
    if (!replying) return;
    const { id, reply, decision } = replying;
    void run(id, async () => {
      await decideChangeRequest(teamId, id, decision, reply.trim());
      setReplying(null);
    });
  };

  return (
    <section className="bg-amber-50 border border-amber-200 rounded-lg p-3 space-y-2" aria-label={t('reqTitle')}>
      <h3 className="text-xs font-semibold text-amber-900">{t('reqTitle')}</h3>
      {pending.map((r) => {
        const res = resolveRequest(r, pool);
        const checking = loadingFor(r);
        const proposed = [r.proposedDate && formatShort(r.proposedDate), [r.proposedStartTime, r.proposedEndTime].filter(Boolean).join('–')]
          .filter(Boolean)
          .join(' ');
        return (
          <div key={r.id} className="bg-white border border-amber-100 rounded-md p-2.5 space-y-2">
            <div className="text-xs text-slate-500">{fillTemplate(t('reqForDate'), { date: formatShort(r.date) })}</div>
            <div className="text-sm text-slate-900 whitespace-pre-wrap break-words">{r.message}</div>
            {proposed && <div className="text-xs text-slate-700">{fillTemplate(t('reqProposes'), { when: proposed })}</div>}
            {!checking && res.kind === 'missing' && <div className="text-xs text-red-600">{t('reqSessionMissing')}</div>}
            {!checking && res.kind === 'manual' && <div className="text-xs text-slate-500">{t('reqManualHint')}</div>}
            {res.kind === 'dayLevel' && <div className="text-xs text-slate-500">{t('reqDayLevelHint')}</div>}
            {replying?.id === r.id ? (
              <div className="space-y-2">
                <input
                  className={field}
                  value={replying.reply}
                  maxLength={1000}
                  placeholder={t('reqReplyPlaceholder')}
                  aria-label={t('reqReplyPlaceholder')}
                  onChange={(e) => setReplying({ ...replying, reply: e.target.value })}
                />
                <div className="flex gap-2">
                  <button type="button" className={primaryBtn} disabled={busyId === r.id} onClick={decide}>
                    {replying.decision === 'approved' ? t('reqConfirmApprove') : t('reqConfirmReject')}
                  </button>
                  <button type="button" className={btn} onClick={() => setReplying(null)}>{t('plannerCancel')}</button>
                </div>
              </div>
            ) : (
              <div className="flex gap-2">
                <button
                  type="button"
                  className={primaryBtn}
                  disabled={busyId === r.id || checking || res.kind === 'missing'}
                  onClick={() => approve(r)}
                >
                  {t('reqApprove')}
                </button>
                <button type="button" className={btn} disabled={busyId === r.id} onClick={() => setReplying({ id: r.id, reply: '', decision: 'rejected' })}>
                  {t('reqReject')}
                </button>
              </div>
            )}
          </div>
        );
      })}
      {failed && <div className="text-xs text-red-600" role="alert">{t('reqFailed')}</div>}

      {editing && (
        <SessionEditor
          teamId={teamId}
          coachId={coachId}
          athlete={athlete}
          block={block}
          session={editing.session}
          defaultDate={editing.session.date}
          onClose={() => setEditing(null)}
          onSaved={() => decideChangeRequest(teamId, editing.req.id, 'approved', '')}
        />
      )}
    </section>
  );
}
