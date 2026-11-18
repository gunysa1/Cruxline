import { useEffect, useMemo, useState } from 'react';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { CalendarCheck, CalendarX, ChevronLeft, ChevronRight, Copy, Plus, RefreshCw, Save, SlidersHorizontal, Trash2, Unlink } from 'lucide-react';
import { SHARE_FORBIDDEN_ERROR } from '../../calendar/syncEngine';
import { useCalendarSync, type CalendarSync } from '../../calendar/useCalendarSync';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { blockForSave, currentWeekIndex, newEmptyBlock, savedBlockIdFromKey, type BlockDraft } from '../../planner/blockEdit';
import { addDays, weekStart } from '../../planner/dates';
import { copyBlock, deleteBlock, getPlannerDb, saveBlock } from '../../planner/plannerService';
import type { PlannerBlock } from '../../planner/types';
import { useCoachOptIns, useCoachUnsyncedSessions, usePlannerData } from '../../planner/usePlannerData';
import { usePendingRequestCounts } from '../../planner/usePendingRequests';
import { fillTemplate } from '../../planner/weekGrid';
import { todayIso } from '../../utils/climbing';
import { BlockTable } from './BlockTable';
import { PlanningProfileEditor } from './PlanningProfileEditor';
import { RequestBanner } from './RequestBanner';
import { WeekGrid } from './WeekGrid';
import { planningOrDefault } from '../../planner/weekGrid';
import { btn } from './plannerUi';

interface Draft {
  key: string; // `${athleteId}|${blockId or 'new'}`
  value: BlockDraft;
  dirty: boolean;
}

export function CoachPlannerView() {
  const { user, userAccount, athletes } = useAuth();
  const { t, formatShort } = useLanguage();
  const teamId = userAccount?.teamId ?? '';
  const coachId = user?.uid ?? '';

  const [athleteId, setAthleteId] = useState<string>('');
  const [sunday, setSunday] = useState(() => weekStart(todayIso()));
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [copyOpen, setCopyOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const effectiveAthleteId = athleteId || athletes[0]?.id || '';
  const athlete = athletes.find((a) => a.id === effectiveAthleteId) ?? null;
  const pendingCounts = usePendingRequestCounts(teamId, true);
  const data = usePlannerData(effectiveAthleteId || null, sunday);
  const coachOptIns = useCoachOptIns();
  const coachUnsynced = useCoachUnsyncedSessions();
  // Runs after every confirm/edit/move/delete/approve (they all put a session in the coach-wide
  // pending queue, whatever its athlete or week) and on open.
  const calendarSync = useCalendarSync({
    teamId,
    coachId,
    athleteId: effectiveAthleteId,
    athleteName: athlete?.name ?? '',
    planning: data.planning,
    sessions: data.syncSessions,
    loading: data.loading,
    pendingSessions: coachUnsynced.sessions,
    pendingLoading: coachUnsynced.loading,
    athletes,
    optIns: coachOptIns.optIns,
    optInsLoading: coachOptIns.loading,
  });

  // Live block unless the coach has a draft for this athlete (new, or edited).
  const liveKey = data.block ? `${effectiveAthleteId}|${data.block.id}` : '';
  const activeDraft = draft && draft.key.startsWith(`${effectiveAthleteId}|`) && (draft.dirty || draft.key === liveKey) ? draft : null;
  const shown: BlockDraft | null = activeDraft ? activeDraft.value : data.block;
  const dirty = !!activeDraft?.dirty;
  const shownKey = activeDraft ? activeDraft.key : liveKey;

  const edit = (value: BlockDraft) => setDraft({ key: shownKey || `${effectiveAthleteId}|new`, value, dirty: true });

  const confirmDiscard = () => !dirty || window.confirm(t('plannerDiscardConfirm'));

  const pickAthlete = (id: string) => {
    if (!confirmDiscard()) return;
    setDraft(null);
    setAthleteId(id);
  };
  const moveWeek = (n: number) => {
    if (!confirmDiscard()) return;
    setDraft(null);
    setSunday((s) => addDays(s, n * 7));
  };

  const startNew = () => {
    if (!athlete || !confirmDiscard()) return;
    setDraft({ key: `${athlete.id}|new`, value: newEmptyBlock(athlete, sunday), dirty: true });
  };

  const onSave = async () => {
    if (!shown || !teamId || !athlete || shown.athleteId !== athlete.id) return;
    setSaving(true);
    setError('');
    try {
      const existingId = savedBlockIdFromKey(shownKey) ?? undefined;
      // Reader identity comes from the athlete's current link, not the stored block.
      const id = await saveBlock(teamId, coachId, { ...blockForSave(shown, athlete), id: existingId });
      setDraft({ key: `${effectiveAthleteId}|${id}`, value: shown, dirty: false });
    } catch (err) {
      console.error(err);
      setError(t('plannerSaveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const onDelete = async () => {
    const id = savedBlockIdFromKey(shownKey);
    if (!id || !teamId || !window.confirm(t('plannerDeleteConfirm'))) return;
    try {
      await deleteBlock(teamId, id);
      setDraft(null);
    } catch (err) {
      console.error(err);
      setError(t('plannerSaveFailed'));
    }
  };

  const weekEnd = addDays(sunday, 6);
  const isThisWeek = sunday === weekStart(todayIso());

  if (athletes.length === 0) {
    return <div className="text-sm text-slate-500">{t('plannerNoAthletes')}</div>;
  }

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-3 bg-white border border-slate-200 rounded-lg shadow-sm p-3">
        <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
          {t('plannerAthlete')}
          <select
            className="border border-slate-300 rounded-md px-2 py-1.5 text-sm text-slate-900"
            value={effectiveAthleteId}
            onChange={(e) => pickAthlete(e.target.value)}
          >
            {athletes.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}{pendingCounts[a.id] ? ` (${fillTemplate(t('reqPending'), { n: pendingCounts[a.id] })})` : ''}
              </option>
            ))}
          </select>
        </label>

        <div className="flex items-center gap-1">
          <button type="button" className={btn} aria-label={t('plannerPrevWeek')} title={t('plannerPrevWeek')} onClick={() => moveWeek(-1)}>
            <ChevronLeft className="w-4 h-4 rtl:rotate-180" />
          </button>
          <div className="px-2 text-sm text-slate-900 tabular-nums text-center min-w-44">
            <span className="text-xs text-slate-500">{isThisWeek ? `${t('plannerThisWeek')} · ` : `${t('plannerWeekOf')} `}</span>
            {formatShort(sunday)} – {formatShort(weekEnd)}
          </div>
          <button type="button" className={btn} aria-label={t('plannerNextWeek')} title={t('plannerNextWeek')} onClick={() => moveWeek(1)}>
            <ChevronRight className="w-4 h-4 rtl:rotate-180" />
          </button>
        </div>

        <CalendarSyncIndicator sync={calendarSync} />

        <div className="ms-auto flex flex-wrap items-center gap-2">
          {dirty && <span className="text-xs text-amber-600">{t('plannerUnsaved')}</span>}
          <button type="button" className={btn} onClick={startNew} disabled={!athlete}>
            <Plus className="w-3.5 h-3.5" />
            {t('plannerNewBlock')}
          </button>
          <button type="button" className={btn} onClick={() => setProfileOpen(true)} disabled={!athlete || data.loading}>
            <SlidersHorizontal className="w-3.5 h-3.5" />
            {t('plannerPlanningProfile')}
          </button>
          <button type="button" className={btn} onClick={() => setCopyOpen(true)}>
            <Copy className="w-3.5 h-3.5" />
            {t('plannerCopyFrom')}
          </button>
          {shown && (
            <>
              <button
                type="button"
                onClick={onSave}
                disabled={saving || !dirty}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 text-white rounded-md text-xs font-medium hover:bg-blue-700 disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? t('plannerSaving') : t('plannerSave')}
              </button>
              {savedBlockIdFromKey(shownKey) && (
                <button type="button" className={`${btn} text-red-600`} onClick={onDelete}>
                  <Trash2 className="w-3.5 h-3.5" />
                  {t('plannerDeleteBlock')}
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {error && <div className="text-xs text-red-600" role="alert">{error}</div>}

      {/* Block table */}
      {data.loading && !activeDraft ? (
        <div className="text-xs text-slate-500">{t('plannerLoading')}</div>
      ) : shown ? (
        <BlockTable block={shown} currentWeek={currentWeekIndex(shown, sunday)} onChange={edit} />
      ) : (
        <div className="bg-white border border-dashed border-slate-300 rounded-lg p-8 text-center text-sm text-slate-500">
          {t('plannerNoBlock')}
        </div>
      )}

      {athlete && teamId && (
        <RequestBanner
          teamId={teamId}
          coachId={coachId}
          athlete={athlete}
          block={data.block}
          requests={data.requests}
          sessions={data.sessions}
        />
      )}

      {athlete && teamId && (
        <WeekGrid teamId={teamId} coachId={coachId} athlete={athlete} sunday={sunday} data={data} />
      )}

      {profileOpen && athlete && teamId && (
        <PlanningProfileEditor
          key={athlete.id}
          teamId={teamId}
          coachId={coachId}
          athleteName={athlete.name}
          initial={planningOrDefault(data.planning, athlete.id)}
          live={data.planning}
          block={data.block}
          onClose={() => setProfileOpen(false)}
        />
      )}

      {copyOpen && athlete && (
        <CopyDialog
          teamId={teamId}
          coachId={coachId}
          defaultAthleteId={effectiveAthleteId}
          defaultStart={sunday}
          onClose={() => setCopyOpen(false)}
          onCopied={(targetAthleteId) => {
            setCopyOpen(false);
            setDraft(null);
            setAthleteId(targetAthleteId);
          }}
        />
      )}
    </div>
  );
}

function CalendarSyncIndicator({ sync }: { sync: CalendarSync }) {
  const { t } = useLanguage();
  const chip = 'inline-flex items-center gap-1 text-xs font-medium';
  const hintText =
    sync.hint === 'loading'
      ? t('calSyncLoading')
      : sync.hint === 'reconnect'
        ? t('calSyncReconnectHint')
        : sync.hint === 'connectFailed'
          ? `${t('calSyncConnectFailed')}${sync.hintDetail ? ` (${sync.hintDetail})` : ''}`
          : sync.hint === 'disconnectFailed' || sync.hint === 'disconnectShares'
            ? `${t(sync.hint === 'disconnectShares' ? 'calSyncDisconnectShares' : 'calSyncDisconnectFailed')}${sync.hintDetail ? ` (${sync.hintDetail})` : ''}`
            : '';
  const onDisconnect = () => {
    if (window.confirm(t('calSyncDisconnectConfirm'))) void sync.disconnect();
  };

  if (sync.disconnecting) {
    return (
      <span className={`${chip} text-slate-500`} role="status">
        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
        {t('calSyncDisconnecting')}
      </span>
    );
  }

  if (!sync.configured || !sync.connected) {
    return (
      <div className="flex flex-wrap items-center gap-2" title={t('calSyncWindowNote')}>
        <span className={`${chip} text-slate-500`}>
          <CalendarX className="w-3.5 h-3.5" />
          {t('calSyncNotConnected')}
        </span>
        <button type="button" className={btn} onClick={sync.connect} disabled={!sync.configured}>
          {t('calSyncConnect')}
        </button>
        {!sync.configured && <span className="text-xs text-slate-500">{t('calSyncUnconfigured')}</span>}
        {hintText && <span className="text-xs text-amber-600" role="status">{hintText}</span>}
      </div>
    );
  }

  const status = sync.syncing ? (
    <span className={`${chip} text-slate-500`}>
      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
      {t('calSyncSyncing')}
    </span>
  ) : sync.unsynced === 0 ? (
    <span className={`${chip} text-emerald-700`}>
      <CalendarCheck className="w-3.5 h-3.5" />
      {t('calSyncSynced')}
    </span>
  ) : (
    <span className={`${chip} text-amber-700`} title={sync.lastError || undefined}>
      <CalendarX className="w-3.5 h-3.5" />
      {fillTemplate(t('calSyncNotSynced'), { n: sync.unsynced })}
    </span>
  );

  const shareChip = sync.shareErrors > 0 && (
    <span className={`${chip} text-red-600`} title={sync.shareError || undefined}>
      <CalendarX className="w-3.5 h-3.5" />
      {fillTemplate(t('calShareFailed'), { n: sync.shareErrors })}
      {sync.shareError.startsWith(SHARE_FORBIDDEN_ERROR) && <span className="font-normal">· {t('calShareForbidden')}</span>}
    </span>
  );

  return (
    <div className="flex flex-wrap items-center gap-2" title={t('calSyncWindowNote')} aria-live="polite">
      {status}
      {shareChip}
      {sync.needsReconnect ? (
        <>
          <button type="button" className={btn} onClick={sync.connect}>
            {t('calSyncReconnect')}
          </button>
          <span className="text-xs text-amber-600">{hintText || t('calSyncReconnectHint')}</span>
        </>
      ) : (
        !sync.syncing &&
        (sync.unsynced > 0 || sync.shareErrors > 0) && (
          <button type="button" className={btn} onClick={sync.retry}>
            <RefreshCw className="w-3.5 h-3.5" />
            {t('calSyncRetry')}
          </button>
        )
      )}
      {!sync.syncing && (
        <button type="button" className={btn} onClick={onDisconnect}>
          <Unlink className="w-3.5 h-3.5" />
          {t('calSyncDisconnect')}
        </button>
      )}
      {!sync.needsReconnect && (sync.hint === 'disconnectFailed' || sync.hint === 'disconnectShares') && hintText && (
        <span className="text-xs text-red-600" role="status">{hintText}</span>
      )}
    </div>
  );
}

interface CopyDialogProps {
  teamId: string;
  coachId: string;
  defaultAthleteId: string;
  defaultStart: string;
  onClose: () => void;
  onCopied: (athleteId: string) => void;
}

function CopyDialog({ teamId, coachId, defaultAthleteId, defaultStart, onClose, onCopied }: CopyDialogProps) {
  const { athletes } = useAuth();
  const { t } = useLanguage();
  const [blocks, setBlocks] = useState<PlannerBlock[] | null>(null);
  const [sourceId, setSourceId] = useState('');
  const [targetId, setTargetId] = useState(defaultAthleteId);
  const [start, setStart] = useState(defaultStart);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    getPlannerDb()
      .then((db) => getDocs(query(collection(db, 'teams', teamId, 'plannerBlocks'), where('coachId', '==', coachId))))
      .then((snap) => {
        if (cancelled) return;
        const list = snap.docs.map((d) => d.data() as PlannerBlock).sort((a, b) => b.startDate.localeCompare(a.startDate));
        setBlocks(list);
        setSourceId(list[0]?.id ?? '');
      })
      .catch((err) => {
        console.error(err);
        if (!cancelled) setBlocks([]);
      });
    return () => {
      cancelled = true;
    };
  }, [teamId, coachId]);

  const nameOf = useMemo(() => new Map(athletes.map((a) => [a.id, a.name])), [athletes]);
  const source = blocks?.find((b) => b.id === sourceId) ?? null;
  const target = athletes.find((a) => a.id === targetId) ?? null;

  const submit = async () => {
    if (!source || !target) return;
    setBusy(true);
    setError('');
    try {
      await copyBlock(teamId, coachId, source, target, weekStart(start));
      onCopied(target.id);
    } catch (err) {
      console.error(err);
      setError(t('plannerSaveFailed'));
      setBusy(false);
    }
  };

  const field = 'border border-slate-300 rounded-md px-2 py-1.5 text-sm text-slate-900 w-full';
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-md p-5 space-y-4">
        <h2 className="text-sm font-semibold text-slate-900">{t('plannerCopyTitle')}</h2>
        {blocks === null ? (
          <div className="text-xs text-slate-500">{t('plannerLoading')}</div>
        ) : blocks.length === 0 ? (
          <div className="text-xs text-slate-500">{t('plannerNoBlocksToCopy')}</div>
        ) : (
          <>
            <label className="block text-xs font-medium text-slate-600 space-y-1">
              {t('plannerCopySource')}
              <select className={field} value={sourceId} onChange={(e) => setSourceId(e.target.value)}>
                {blocks.map((b) => (
                  <option key={b.id} value={b.id}>
                    {(b.title || t('plannerUntitled'))} · {nameOf.get(b.athleteId) ?? ''} · {b.startDate}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-medium text-slate-600 space-y-1">
              {t('plannerCopyTarget')}
              <select className={field} value={targetId} onChange={(e) => setTargetId(e.target.value)}>
                {athletes.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-medium text-slate-600 space-y-1">
              {t('plannerStartDate')}
              <input type="date" className={field} value={start} onChange={(e) => setStart(e.target.value)} />
            </label>
          </>
        )}
        {error && <div className="text-xs text-red-600" role="alert">{error}</div>}
        <div className="flex justify-end gap-2">
          <button type="button" className={btn} onClick={onClose}>{t('plannerCancel')}</button>
          <button
            type="button"
            onClick={submit}
            disabled={busy || !source || !target || !start}
            className="px-3 py-1.5 bg-blue-600 text-white rounded-md text-xs font-medium hover:bg-blue-700 disabled:opacity-50"
          >
            {t('plannerCopyConfirm')}
          </button>
        </div>
      </div>
    </div>
  );
}
