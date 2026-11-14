import React, { useMemo, useState } from 'react';
import { MessageSquare, Plus } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import type { SessionType, TrainingSession } from '../../types/climbing';
import { formatGrade, SESSION_TYPES } from '../../utils/climbing';

interface SessionsViewProps {
  onOpenLogSession: () => void;
  onInspectSession: (session: TrainingSession) => void;
}

export function SessionsView({ onOpenLogSession, onInspectSession }: SessionsViewProps) {
  const { userAccount, athletes, sessions, displayScale } = useAuth();
  const { t, tSessionType, formatDate } = useLanguage();
  const isCoach = userAccount?.role === 'coach';

  const [athleteFilter, setAthleteFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | SessionType>('all');

  const athleteNameMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const a of athletes) m.set(a.id, a.name);
    return m;
  }, [athletes]);

  const filtered = useMemo(() => {
    return sessions.filter((s) => {
      if (isCoach && athleteFilter !== 'all' && s.athleteId !== athleteFilter) return false;
      if (typeFilter !== 'all' && s.sessionType !== typeFilter) return false;
      return true;
    });
  }, [sessions, isCoach, athleteFilter, typeFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900 tracking-tight">
            {t('sessionLogbookTitle')}
          </h1>
          <p className="text-sm text-slate-500 mt-1">{t('sessionLogbookDesc')}</p>
        </div>
        <button
          type="button"
          onClick={onOpenLogSession}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{t('logSession')}</span>
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            {isCoach && (
              <select
                value={athleteFilter}
                onChange={(e) => setAthleteFilter(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-800"
              >
                <option value="all">
                  {t('allAthletes')} ({athletes.length})
                </option>
                {athletes.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            )}

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'all' | SessionType)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-800"
            >
              <option value="all">{t('allSessionTypes')}</option>
              {SESSION_TYPES.map((st) => (
                <option key={st} value={st}>
                  {tSessionType(st)}
                </option>
              ))}
            </select>
          </div>

          <div className="text-xs font-mono text-slate-500 tabular-nums">
            {filtered.length} {filtered.length === 1 ? t('sessionWord') : t('sessionsWord')}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="p-12 text-center">
            <h3 className="font-display text-base font-semibold text-slate-900">
              {t('noSessionsRecordedTitle')}
            </h3>
            <p className="text-xs text-slate-500 mt-1">{t('noSessionsRecordedDesc')}</p>
            <button
              type="button"
              onClick={onOpenLogSession}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('logFirstSession')}</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-start border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-4 text-start">{t('colDate')}</th>
                  {isCoach && <th className="py-2.5 px-3 text-start">{t('colAthlete')}</th>}
                  <th className="py-2.5 px-3 text-start">{t('colSessionType')}</th>
                  <th className="py-2.5 px-3 text-start">{t('colExercisesRoutes')}</th>
                  <th className="py-2.5 px-3 text-end">{t('colDuration')}</th>
                  <th className="py-2.5 px-3 text-end">{t('colRpe')}</th>
                  <th className="py-2.5 px-3 text-end">{t('colLoad')}</th>
                  <th className="py-2.5 px-3 text-end">{t('colMaxGrade')}</th>
                  <th className="py-2.5 px-4 text-end">{t('colNotes')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filtered.map((s) => {
                  const hasFeedback = Boolean(s.coachComments || s.athleteFeedback);
                  return (
                    <tr
                      key={s.id}
                      onClick={() => onInspectSession(s)}
                      className="hover:bg-slate-50 cursor-pointer h-11"
                    >
                      <td className="py-2.5 px-4 font-mono text-slate-600 whitespace-nowrap">
                        {formatDate(s.date)}
                      </td>
                      {isCoach && (
                        <td className="py-2.5 px-3 font-semibold text-slate-900 whitespace-nowrap">
                          {athleteNameMap.get(s.athleteId) || t('colAthlete')}
                        </td>
                      )}
                      <td className="py-2.5 px-3 text-slate-800 font-medium whitespace-nowrap">
                        {tSessionType(s.sessionType)}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 max-w-xs truncate">
                        {s.exercisesOrRoutes.length > 0
                          ? s.exercisesOrRoutes.map((e) => e.name).join(', ')
                          : `${s.problemsSent} ${t('sentWord')} / ${s.problemsAttempted} ${t('attShort')}`}
                      </td>
                      <td className="py-2.5 px-3 text-end font-mono text-slate-700 tabular-nums">
                        <span dir="ltr">{s.durationMinutes}m</span>
                      </td>
                      <td className="py-2.5 px-3 text-end font-mono text-slate-700 tabular-nums">
                        <span dir="ltr">{s.rpe}/10</span>
                      </td>
                      <td className="py-2.5 px-3 text-end font-mono font-semibold text-slate-900 tabular-nums">
                        {s.load}
                      </td>
                      <td className="py-2.5 px-3 text-end font-mono font-semibold text-slate-900 tabular-nums">
                        <span dir="ltr">{formatGrade(s.maxGradeIndex, displayScale)}</span>
                      </td>
                      <td className="py-2.5 px-4 text-end whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 ${
                            hasFeedback ? 'text-blue-600 font-medium' : 'text-slate-400'
                          }`}
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>
                            {s.coachComments && s.athleteFeedback
                              ? t('notesBoth')
                              : s.coachComments
                                ? t('notesCoach')
                                : s.athleteFeedback
                                  ? t('notesAthlete')
                                  : t('notesAdd')}
                          </span>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
