import React, { useEffect, useState } from 'react';
import { Check, Plus, Trash2, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { deleteTrainingSession, saveTrainingSession } from '../../firebase/firestoreService';
import type { ExerciseOrRouteItem, SessionType, TrainingSession } from '../../types/climbing';
import {
  BOULDER_GRADES,
  createId,
  formatGrade,
  SESSION_TYPES,
  todayIso,
} from '../../utils/climbing';

export interface SessionPrefill {
  athleteId?: string;
  date?: string;
  sessionType?: SessionType;
  durationMinutes?: number;
  drills?: string[];
  exercises?: ExerciseOrRouteItem[];
}

interface LogSessionDrawerProps {
  open: boolean;
  editingSession: TrainingSession | null;
  prefill?: SessionPrefill | null;
  onClose: () => void;
}

export function LogSessionDrawer({
  open,
  editingSession,
  prefill,
  onClose,
}: LogSessionDrawerProps) {
  const { user, userAccount, team, athletes, displayScale } = useAuth();
  const { t, tSessionType, tRpe } = useLanguage();
  const isCoach = userAccount?.role === 'coach';

  const [athleteId, setAthleteId] = useState('');
  const [date, setDate] = useState(todayIso());
  const [sessionType, setSessionType] = useState<SessionType>('Limit Bouldering');
  const [durationMinutes, setDurationMinutes] = useState('90');
  const [rpe, setRpe] = useState(7);
  const [maxGradeIndex, setMaxGradeIndex] = useState(6);
  const [problemsAttempted, setProblemsAttempted] = useState('14');
  const [problemsSent, setProblemsSent] = useState('9');
  const [readinessScore, setReadinessScore] = useState(4);
  const [exercisesOrRoutes, setExercisesOrRoutes] = useState<ExerciseOrRouteItem[]>([]);
  const [coachComments, setCoachComments] = useState('');
  const [athleteFeedback, setAthleteFeedback] = useState('');

  const [newItemName, setNewItemName] = useState('');
  const [newItemGrade, setNewItemGrade] = useState<string>('6');
  const [newItemSetsReps, setNewItemSetsReps] = useState('');
  const [newItemAttempts, setNewItemAttempts] = useState('3');
  const [newItemSent, setNewItemSent] = useState(true);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingSession) {
      setAthleteId(editingSession.athleteId);
      setDate(editingSession.date);
      setSessionType(editingSession.sessionType);
      setDurationMinutes(String(editingSession.durationMinutes));
      setRpe(editingSession.rpe);
      setMaxGradeIndex(editingSession.maxGradeIndex);
      setProblemsAttempted(String(editingSession.problemsAttempted));
      setProblemsSent(String(editingSession.problemsSent));
      setReadinessScore(editingSession.readinessScore);
      setExercisesOrRoutes(editingSession.exercisesOrRoutes || []);
      setCoachComments(editingSession.coachComments || '');
      setAthleteFeedback(editingSession.athleteFeedback || '');
    } else {
      const defaultAthlete =
        prefill?.athleteId ||
        (!isCoach ? userAccount?.athleteId || athletes[0]?.id || '' : athletes[0]?.id || '');
      setAthleteId(defaultAthlete);
      setDate(prefill?.date || todayIso());
      setSessionType(prefill?.sessionType || 'Limit Bouldering');
      setDurationMinutes(String(prefill?.durationMinutes || 90));
      setRpe(7);
      setMaxGradeIndex(6);
      setProblemsAttempted('14');
      setProblemsSent('9');
      setReadinessScore(4);
      setExercisesOrRoutes(
        prefill?.exercises && prefill.exercises.length > 0
          ? prefill.exercises
          : (prefill?.drills || []).map((dr) => ({
              id: createId('ex'),
              name: dr,
              gradeIndex: null,
              setsReps: '3 sets',
              attempts: 1,
              sent: true,
            }))
      );
      setCoachComments('');
      setAthleteFeedback('');
    }
  }, [open, editingSession, prefill, athletes, isCoach, userAccount]);

  if (!open || !user || !team || !userAccount) return null;

  const selectedAthlete = athletes.find((a) => a.id === athleteId);
  const parsedDuration = Math.max(1, Math.min(360, Number(durationMinutes) || 60));
  const computedLoad = parsedDuration * rpe;

  const canEditWorkoutFields =
    isCoach || !editingSession || editingSession.authorUid === user.uid;

  const handleAddExerciseOrRoute = () => {
    const trimmed = newItemName.trim();
    if (!trimmed) return;
    const gradeNum = newItemGrade === 'none' ? null : Number(newItemGrade);
    const nextItem: ExerciseOrRouteItem = {
      id: createId('ex'),
      name: trimmed,
      gradeIndex: gradeNum,
      setsReps: newItemSetsReps.trim(),
      attempts: Math.max(1, Number(newItemAttempts) || 1),
      sent: newItemSent,
    };
    setExercisesOrRoutes((prev) => [...prev.slice(0, 39), nextItem]);
    if (gradeNum !== null && newItemSent && gradeNum > maxGradeIndex) {
      setMaxGradeIndex(gradeNum);
    }
    setNewItemName('');
    setNewItemSetsReps('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!athleteId) {
      setError(t('createAthleteFirstWarning'));
      return;
    }
    setSaving(true);
    try {
      await saveTrainingSession({
        existingSession: editingSession || undefined,
        teamId: team.id,
        coachId: team.coachId,
        athleteId,
        athleteUid: selectedAthlete?.linkedUid || editingSession?.athleteUid || '',
        authorUid: editingSession?.authorUid || user.uid,
        actorRole: userAccount.role,
        date,
        sessionType,
        durationMinutes: parsedDuration,
        rpe,
        maxGradeIndex,
        problemsAttempted: Number(problemsAttempted) || 0,
        problemsSent: Number(problemsSent) || 0,
        readinessScore,
        exercisesOrRoutes,
        coachComments,
        athleteFeedback,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('errSaveSession'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!editingSession) return;
    setSaving(true);
    try {
      await deleteTrainingSession(team.id, editingSession.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('errDeleteSession'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40">
      <div className="bg-white border-s border-slate-200 w-full max-w-xl h-full flex flex-col">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              {editingSession ? t('sessionDrawerEdit') : t('sessionDrawerNew')}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {selectedAthlete ? `${selectedAthlete.name} · ` : ''}
              {t('calculatedLoad')}{' '}
              <span dir="ltr" className="font-mono font-semibold text-slate-900">
                {computedLoad} sRPE
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            aria-label="Close drawer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form id="session-log-form" onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {error}
            </div>
          )}

          {athletes.length === 0 ? (
            <div className="p-4 rounded-lg border border-amber-200 bg-amber-50 text-xs text-amber-800">
              {t('createAthleteFirstWarning')}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  {t('colAthlete')}
                </label>
                <select
                  value={athleteId}
                  disabled={!isCoach || Boolean(editingSession)}
                  onChange={(e) => setAthleteId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 disabled:bg-slate-50 disabled:text-slate-600"
                >
                  {athletes.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  {t('sessionDateLabel')}
                </label>
                <input
                  type="date"
                  required
                  disabled={!canEditWorkoutFields}
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono text-sm text-slate-900 disabled:bg-slate-50"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                {t('colSessionType')}
              </label>
              <select
                disabled={!canEditWorkoutFields}
                value={sessionType}
                onChange={(e) => setSessionType(e.target.value as SessionType)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 disabled:bg-slate-50"
              >
                {SESSION_TYPES.map((st) => (
                  <option key={st} value={st}>
                    {tSessionType(st)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                {t('durationMinLabel')}
              </label>
              <input
                type="number"
                min={1}
                max={360}
                required
                disabled={!canEditWorkoutFields}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono text-sm text-slate-900 disabled:bg-slate-50"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-slate-700">{t('rpeLabel')}</label>
              <span dir="ltr" className="text-xs font-mono font-semibold text-blue-600 tabular-nums">
                RPE {rpe}/10
              </span>
            </div>
            <div dir="ltr" className="grid grid-cols-10 gap-1">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((val) => (
                <button
                  key={val}
                  type="button"
                  disabled={!canEditWorkoutFields}
                  onClick={() => setRpe(val)}
                  className={`py-2 rounded-md font-mono text-xs font-medium transition-colors cursor-pointer disabled:cursor-default ${
                    rpe === val
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {val}
                </button>
              ))}
            </div>
            <div className="text-xs text-slate-500 mt-1.5">{tRpe(rpe)}</div>
          </div>

          <div className="grid grid-cols-3 gap-3 pt-1">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                {t('maxGradeSentLabel')}
              </label>
              <select
                dir="ltr"
                disabled={!canEditWorkoutFields}
                value={maxGradeIndex}
                onChange={(e) => setMaxGradeIndex(Number(e.target.value))}
                className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white font-mono text-xs text-slate-900 disabled:bg-slate-50"
              >
                {BOULDER_GRADES.map((g) => (
                  <option key={g.index} value={g.index}>
                    {formatGrade(g.index, displayScale, true)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                {t('attemptedLabel')}
              </label>
              <input
                type="number"
                min={0}
                max={250}
                disabled={!canEditWorkoutFields}
                value={problemsAttempted}
                onChange={(e) => setProblemsAttempted(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg border border-slate-200 font-mono text-xs text-slate-900 disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                {t('sentLabel')}
              </label>
              <input
                type="number"
                min={0}
                max={250}
                disabled={!canEditWorkoutFields}
                value={problemsSent}
                onChange={(e) => setProblemsSent(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg border border-slate-200 font-mono text-xs text-slate-900 disabled:bg-slate-50"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-slate-700">{t('readinessLabel')}</label>
              <span dir="ltr" className="text-xs text-slate-500 font-mono">
                {readinessScore}/5
              </span>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {[
                { val: 1, label: t('readiness1') },
                { val: 2, label: t('readiness2') },
                { val: 3, label: t('readiness3') },
                { val: 4, label: t('readiness4') },
                { val: 5, label: t('readiness5') },
              ].map((opt) => (
                <button
                  key={opt.val}
                  type="button"
                  disabled={!canEditWorkoutFields}
                  onClick={() => setReadinessScore(opt.val)}
                  className={`py-1.5 px-2 rounded-md text-xs font-medium border transition-colors cursor-pointer disabled:cursor-default ${
                    readinessScore === opt.val
                      ? 'border-blue-600 bg-blue-50 text-blue-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="pt-2 border-t border-slate-200">
            <label className="block text-xs font-medium text-slate-700 mb-2">
              {t('exercisesRoutesLabel')}
            </label>

            {canEditWorkoutFields && (
              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50 space-y-2.5 mb-3">
                <div className="grid grid-cols-12 gap-2">
                  <input
                    type="text"
                    placeholder={t('itemPlaceholder')}
                    value={newItemName}
                    onChange={(e) => setNewItemName(e.target.value)}
                    className="col-span-7 px-2.5 py-1.5 rounded-md border border-slate-200 bg-white text-xs text-slate-900"
                  />
                  <select
                    value={newItemGrade}
                    onChange={(e) => setNewItemGrade(e.target.value)}
                    className="col-span-5 px-2 py-1.5 rounded-md border border-slate-200 bg-white font-mono text-xs text-slate-900"
                  >
                    <option value="none">{t('strengthNoGrade')}</option>
                    {BOULDER_GRADES.map((g) => (
                      <option key={g.index} value={String(g.index)}>
                        {formatGrade(g.index, displayScale)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-12 gap-2 items-center">
                  <input
                    type="text"
                    placeholder={t('setsRepsPlaceholder')}
                    value={newItemSetsReps}
                    onChange={(e) => setNewItemSetsReps(e.target.value)}
                    className="col-span-5 px-2.5 py-1.5 rounded-md border border-slate-200 bg-white text-xs text-slate-900"
                  />
                  <div className="col-span-3 flex items-center gap-1.5">
                    <span className="text-xs text-slate-500">{t('attPrefix')}</span>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={newItemAttempts}
                      onChange={(e) => setNewItemAttempts(e.target.value)}
                      className="w-full px-2 py-1.5 rounded-md border border-slate-200 bg-white font-mono text-xs text-slate-900"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setNewItemSent((s) => !s)}
                    className={`col-span-2 py-1.5 px-2 rounded-md border text-xs font-medium cursor-pointer ${
                      newItemSent
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-700'
                        : 'border-slate-200 bg-white text-slate-600'
                    }`}
                  >
                    {newItemSent ? t('sentBadge') : t('projBadge')}
                  </button>
                  <button
                    type="button"
                    onClick={handleAddExerciseOrRoute}
                    className="col-span-2 inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-md bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t('addBtn')}</span>
                  </button>
                </div>
              </div>
            )}

            {exercisesOrRoutes.length === 0 ? (
              <div className="text-xs text-slate-400 italic py-2">{t('noExercisesYet')}</div>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {exercisesOrRoutes.map((item) => (
                  <div key={item.id} className="px-3 py-2 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0 flex items-center gap-2">
                      <span
                        className={`w-4 h-4 rounded flex items-center justify-center shrink-0 ${
                          item.sent ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-400'
                        }`}
                      >
                        <Check className="w-3 h-3" />
                      </span>
                      <span className="font-medium text-slate-900 truncate">{item.name}</span>
                      {item.gradeIndex !== null && (
                        <span dir="ltr" className="font-mono text-slate-600">
                          · {formatGrade(item.gradeIndex, displayScale)}
                        </span>
                      )}
                      {item.setsReps && <span className="text-slate-500">· {item.setsReps}</span>}
                      <span className="text-slate-400 font-mono">
                        · {item.attempts} {t('attShort')}
                      </span>
                    </div>
                    {canEditWorkoutFields && (
                      <button
                        type="button"
                        onClick={() =>
                          setExercisesOrRoutes((prev) => prev.filter((x) => x.id !== item.id))
                        }
                        className="p-1 text-slate-400 hover:text-red-600 cursor-pointer shrink-0"
                        aria-label="Remove item"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 pt-2 border-t border-slate-200">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                {t('coachCommentsLabel')}
              </label>
              <textarea
                rows={3}
                maxLength={1500}
                disabled={!isCoach}
                value={coachComments}
                onChange={(e) => setCoachComments(e.target.value)}
                placeholder={
                  isCoach ? t('coachCommentsPlaceholderCoach') : t('coachCommentsPlaceholderAthlete')
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 disabled:bg-slate-50 disabled:text-slate-600 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                {t('athleteFeedbackLabel')}
              </label>
              <textarea
                rows={3}
                maxLength={1500}
                disabled={isCoach && Boolean(editingSession)}
                value={athleteFeedback}
                onChange={(e) => setAthleteFeedback(e.target.value)}
                placeholder={t('athleteFeedbackPlaceholder')}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 disabled:bg-slate-50 disabled:text-slate-600 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>
        </form>

        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3 shrink-0">
          {editingSession && (isCoach || editingSession.authorUid === user.uid) ? (
            <button
              type="button"
              onClick={handleDelete}
              disabled={saving}
              className="px-3 py-2 rounded-lg border border-red-200 bg-white text-xs font-medium text-red-600 hover:bg-red-50 cursor-pointer"
            >
              {t('deleteSession')}
            </button>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              {t('cancel')}
            </button>
            <button
              type="submit"
              form="session-log-form"
              disabled={saving || athletes.length === 0}
              className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
            >
              {saving ? t('saving') : editingSession ? t('updateSession') : t('saveSessionLog')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
