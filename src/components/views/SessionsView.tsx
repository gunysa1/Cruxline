import React, { useMemo, useState } from 'react';
import { MessageSquare, Plus } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import type { SessionType, TrainingSession } from '../../types/climbing';
import { formatDisplayDate, formatGrade, SESSION_TYPES } from '../../utils/climbing';

interface SessionsViewProps {
  onOpenLogSession: () => void;
  onInspectSession: (session: TrainingSession) => void;
}

export function SessionsView({ onOpenLogSession, onInspectSession }: SessionsViewProps) {
  const { userAccount, athletes, sessions, displayScale } = useAuth();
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
            Training Session Logbook
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Review logged exercises, routes climbed, duration, RPE exertion, coach comments, and
            athlete feedback.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenLogSession}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Log Session</span>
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
                <option value="all">All Athletes ({athletes.length})</option>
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
              <option value="all">All Session Types</option>
              {SESSION_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div className="text-xs font-mono text-slate-500 tabular-nums">
            {filtered.length} session{filtered.length === 1 ? '' : 's'}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="p-12 text-center">
            <h3 className="font-display text-base font-semibold text-slate-900">
              No training sessions recorded
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Log your first climbing or strength session to track RPE load and coach/athlete notes.
            </p>
            <button
              type="button"
              onClick={onOpenLogSession}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Log First Session</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-4">Date</th>
                  {isCoach && <th className="py-2.5 px-3">Athlete</th>}
                  <th className="py-2.5 px-3">Session Type</th>
                  <th className="py-2.5 px-3">Exercises / Routes</th>
                  <th className="py-2.5 px-3 text-right">Duration</th>
                  <th className="py-2.5 px-3 text-right">RPE</th>
                  <th className="py-2.5 px-3 text-right">Load</th>
                  <th className="py-2.5 px-3 text-right">Max Grade</th>
                  <th className="py-2.5 px-4 text-right">Notes</th>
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
                        {formatDisplayDate(s.date)}
                      </td>
                      {isCoach && (
                        <td className="py-2.5 px-3 font-semibold text-slate-900 whitespace-nowrap">
                          {athleteNameMap.get(s.athleteId) || 'Athlete'}
                        </td>
                      )}
                      <td className="py-2.5 px-3 text-slate-800 font-medium whitespace-nowrap">
                        {s.sessionType}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 max-w-xs truncate">
                        {s.exercisesOrRoutes.length > 0
                          ? s.exercisesOrRoutes.map((e) => e.name).join(', ')
                          : `${s.problemsSent} sent / ${s.problemsAttempted} att`}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-700 tabular-nums">
                        {s.durationMinutes}m
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-700 tabular-nums">
                        {s.rpe}/10
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-900 tabular-nums">
                        {s.load}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-900 tabular-nums">
                        {formatGrade(s.maxGradeIndex, displayScale)}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 ${
                            hasFeedback ? 'text-blue-600 font-medium' : 'text-slate-400'
                          }`}
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>
                            {s.coachComments && s.athleteFeedback
                              ? 'Both'
                              : s.coachComments
                                ? 'Coach'
                                : s.athleteFeedback
                                  ? 'Athlete'
                                  : 'Add'}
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
