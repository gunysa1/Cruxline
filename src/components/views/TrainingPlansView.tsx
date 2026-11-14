import React, { useEffect, useState } from 'react';
import { CalendarPlus, Check, Edit3, Play, Trash2, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { deleteMesocycle, saveMesocycle } from '../../firebase/firestoreService';
import type {
  Mesocycle,
  MesocyclePhase,
  SessionType,
  WeekDayPrescription,
} from '../../types/climbing';
import {
  createDefaultWeekDays,
  daysAgoIso,
  formatDisplayDate,
  MESOCYCLE_PHASES,
  SESSION_TYPES,
  todayIso,
} from '../../utils/climbing';
import type { SessionPrefill } from '../drawers/LogSessionDrawer';

interface TrainingPlansViewProps {
  onStartLoggedWorkout: (prefill: SessionPrefill) => void;
}

export function TrainingPlansView({ onStartLoggedWorkout }: TrainingPlansViewProps) {
  const { user, userAccount, team, athletes, mesocycles } = useAuth();
  const isCoach = userAccount?.role === 'coach';

  const [builderOpen, setBuilderOpen] = useState(false);
  const [editingCycle, setEditingCycle] = useState<Mesocycle | null>(null);
  const [selectedCycleId, setSelectedCycleId] = useState<string>('');

  const [title, setTitle] = useState('4-Week Strength & Board Block');
  const [phase, setPhase] = useState<MesocyclePhase>('Strength');
  const [startDate, setStartDate] = useState(todayIso());
  const [endDate, setEndDate] = useState(daysAgoIso(-27));
  const [targetAthleteId, setTargetAthleteId] = useState('all');
  const [notes, setNotes] = useState('');
  const [weekDays, setWeekDays] = useState<WeekDayPrescription[]>(createDefaultWeekDays());
  const [saving, setSaving] = useState(false);

  const activeCycle =
    mesocycles.find((m) => m.id === selectedCycleId) || mesocycles[0] || null;

  useEffect(() => {
    if (!selectedCycleId && mesocycles.length > 0) {
      setSelectedCycleId(mesocycles[0].id);
    }
  }, [mesocycles, selectedCycleId]);

  const openNewBuilder = () => {
    setEditingCycle(null);
    setTitle('4-Week Strength & Board Block');
    setPhase('Strength');
    setStartDate(todayIso());
    setEndDate(daysAgoIso(-27));
    setTargetAthleteId('all');
    setNotes('Focus on high-quality finger recruitment and full 3-minute rests between limit attempts.');
    setWeekDays(createDefaultWeekDays());
    setBuilderOpen(true);
  };

  const openEditBuilder = (cycle: Mesocycle) => {
    setEditingCycle(cycle);
    setTitle(cycle.title);
    setPhase(cycle.phase);
    setStartDate(cycle.startDate);
    setEndDate(cycle.endDate);
    setTargetAthleteId(cycle.targetAthleteId);
    setNotes(cycle.notes);
    setWeekDays(cycle.weekDays.map((d) => ({ ...d, drills: [...d.drills] })));
    setBuilderOpen(true);
  };

  const handleSaveCycle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !team) return;
    setSaving(true);
    try {
      const targetAth = athletes.find((a) => a.id === targetAthleteId);
      const assignedUids =
        targetAthleteId === 'all'
          ? athletes.map((a) => a.linkedUid).filter(Boolean)
          : targetAth?.linkedUid
            ? [targetAth.linkedUid]
            : [];

      const id = await saveMesocycle({
        existingId: editingCycle?.id,
        teamId: team.id,
        coachId: user.uid,
        title,
        phase,
        startDate,
        endDate,
        targetAthleteId,
        targetAthleteUid: targetAth?.linkedUid || '',
        assignedUids,
        notes,
        weekDays,
      });
      setSelectedCycleId(id);
      setBuilderOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCycle = async (id: string) => {
    if (!team) return;
    await deleteMesocycle(team.id, id);
    if (selectedCycleId === id) setSelectedCycleId('');
  };

  const updateDay = (idx: number, patch: Partial<WeekDayPrescription>) => {
    setWeekDays((prev) =>
      prev.map((d, i) => (i === idx ? { ...d, ...patch } : d))
    );
  };

  const getTargetLabel = (id: string) => {
    if (id === 'all') return 'Whole Squad';
    return athletes.find((a) => a.id === id)?.name || 'Specific Athlete';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900 tracking-tight">
            {isCoach ? 'Weekly Mesocycles & Training Plans' : 'My Training Schedule'}
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            {isCoach
              ? 'Design structured weekly bouldering microcycles with target RPE zones and drill prescriptions.'
              : 'View your assigned weekly workouts and launch session logging directly from today’s plan.'}
          </p>
        </div>

        {isCoach && (
          <button
            type="button"
            onClick={openNewBuilder}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 cursor-pointer"
          >
            <CalendarPlus className="w-3.5 h-3.5" />
            <span>New Mesocycle</span>
          </button>
        )}
      </div>

      {builderOpen && isCoach ? (
        <form
          onSubmit={handleSaveCycle}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-6"
        >
          <div className="flex items-center justify-between pb-4 border-b border-slate-200">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              {editingCycle ? `Edit Mesocycle · ${editingCycle.title}` : 'Create Weekly Mesocycle'}
            </h2>
            <button
              type="button"
              onClick={() => setBuilderOpen(false)}
              className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              aria-label="Close builder"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="lg:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Block Title</label>
              <input
                type="text"
                required
                maxLength={100}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Phase</label>
              <select
                value={phase}
                onChange={(e) => setPhase(e.target.value as MesocyclePhase)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-900"
              >
                {MESOCYCLE_PHASES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Assign To</label>
              <select
                value={targetAthleteId}
                onChange={(e) => setTargetAthleteId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-900"
              >
                <option value="all">Whole Squad ({athletes.length})</option>
                {athletes.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">Start</label>
                <input
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full px-2 py-2 rounded-lg border border-slate-200 font-mono text-xs text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">End</label>
                <input
                  type="date"
                  required
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-2 py-2 rounded-lg border border-slate-200 font-mono text-xs text-slate-900"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Cycle Objectives &amp; Coaching Notes
            </label>
            <textarea
              rows={2}
              maxLength={1200}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
            {weekDays.map((day, idx) => (
              <div
                key={day.dayName}
                className={`p-4 rounded-xl border space-y-3 ${
                  day.isRestDay ? 'border-slate-200 bg-slate-50' : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-900">{day.dayName}</span>
                  <button
                    type="button"
                    onClick={() =>
                      updateDay(idx, {
                        isRestDay: !day.isRestDay,
                        focus: !day.isRestDay ? 'Rest' : 'Limit Bouldering',
                      })
                    }
                    className={`px-2 py-1 rounded text-[11px] font-medium cursor-pointer ${
                      day.isRestDay
                        ? 'bg-slate-200 text-slate-700'
                        : 'bg-blue-50 text-blue-700'
                    }`}
                  >
                    {day.isRestDay ? 'Rest Day' : 'Training Day'}
                  </button>
                </div>

                {!day.isRestDay && (
                  <>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Session Focus</label>
                      <select
                        value={day.focus === 'Rest' ? 'Limit Bouldering' : day.focus}
                        onChange={(e) => updateDay(idx, { focus: e.target.value as SessionType })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-900"
                      >
                        {SESSION_TYPES.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">Min</label>
                        <input
                          type="number"
                          min={10}
                          max={360}
                          value={day.targetDurationMin}
                          onChange={(e) =>
                            updateDay(idx, { targetDurationMin: Number(e.target.value) || 60 })
                          }
                          className="w-full px-2 py-1 rounded border border-slate-200 font-mono text-xs text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">RPE Min</label>
                        <input
                          type="number"
                          min={1}
                          max={10}
                          value={day.targetRpeMin}
                          onChange={(e) =>
                            updateDay(idx, { targetRpeMin: Number(e.target.value) || 5 })
                          }
                          className="w-full px-2 py-1 rounded border border-slate-200 font-mono text-xs text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">RPE Max</label>
                        <input
                          type="number"
                          min={1}
                          max={10}
                          value={day.targetRpeMax}
                          onChange={(e) =>
                            updateDay(idx, { targetRpeMax: Number(e.target.value) || 8 })
                          }
                          className="w-full px-2 py-1 rounded border border-slate-200 font-mono text-xs text-slate-900"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">
                        Drills (comma-separated)
                      </label>
                      <input
                        type="text"
                        value={day.drills.join(', ')}
                        onChange={(e) =>
                          updateDay(idx, {
                            drills: e.target.value
                              .split(',')
                              .map((s) => s.trim())
                              .filter(Boolean),
                          })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-900"
                      />
                    </div>
                  </>
                )}

                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Day Notes</label>
                  <input
                    type="text"
                    value={day.notes}
                    onChange={(e) => updateDay(idx, { notes: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-900"
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setBuilderOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save Mesocycle'}</span>
            </button>
          </div>
        </form>
      ) : mesocycles.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <h3 className="font-display text-base font-semibold text-slate-900">
            No mesocycles scheduled yet
          </h3>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            {isCoach
              ? 'Create a weekly mesocycle plan with daily focus, target RPE zones, and bouldering drills for your squad or individual athletes.'
              : 'Your coach has not assigned an active weekly mesocycle yet.'}
          </p>
          {isCoach && (
            <button
              type="button"
              onClick={openNewBuilder}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 cursor-pointer"
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              <span>Create First Mesocycle</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {mesocycles.length > 1 && (
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto w-fit max-w-full">
              {mesocycles.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelectedCycleId(m.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    activeCycle?.id === m.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {m.title}
                </button>
              ))}
            </div>
          )}

          {activeCycle && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-200">
                <div>
                  <h2 className="font-display text-xl font-semibold text-slate-900">
                    {activeCycle.title}
                  </h2>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-medium text-blue-600">{activeCycle.phase} Phase</span>
                    <span aria-hidden="true">·</span>
                    <span>{getTargetLabel(activeCycle.targetAthleteId)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">
                      {formatDisplayDate(activeCycle.startDate)} –{' '}
                      {formatDisplayDate(activeCycle.endDate)}
                    </span>
                  </div>
                  {activeCycle.notes && (
                    <p className="text-sm text-slate-600 mt-3 max-w-3xl">{activeCycle.notes}</p>
                  )}
                </div>

                {isCoach && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEditBuilder(activeCycle)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit Plan</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteCycle(activeCycle.id)}
                      className="p-2 rounded-lg border border-slate-200 text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                      aria-label="Delete mesocycle"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                {activeCycle.weekDays.map((day) => (
                  <div
                    key={day.dayIndex}
                    className={`p-4 rounded-xl border flex flex-col justify-between ${
                      day.isRestDay ? 'border-slate-200 bg-slate-50/70' : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-900">{day.dayName}</span>
                        <span className="font-mono text-slate-500">
                          {day.isRestDay ? 'Rest' : `${day.targetDurationMin}m`}
                        </span>
                      </div>

                      <div
                        className={`text-sm font-semibold mt-2 ${
                          day.isRestDay ? 'text-slate-500' : 'text-blue-600'
                        }`}
                      >
                        {day.focus}
                      </div>

                      {!day.isRestDay && (
                        <div className="text-xs font-mono text-slate-500 mt-0.5 tabular-nums">
                          Target RPE {day.targetRpeMin}–{day.targetRpeMax}
                        </div>
                      )}

                      {day.drills.length > 0 && (
                        <ul className="mt-3 space-y-1 text-xs text-slate-700">
                          {day.drills.map((dr, i) => (
                            <li key={i}>· {dr}</li>
                          ))}
                        </ul>
                      )}

                      {day.notes && (
                        <p className="mt-3 text-xs text-slate-500 leading-relaxed">{day.notes}</p>
                      )}
                    </div>

                    {!day.isRestDay && (
                      <button
                        type="button"
                        onClick={() =>
                          onStartLoggedWorkout({
                            athleteId:
                              activeCycle.targetAthleteId !== 'all'
                                ? activeCycle.targetAthleteId
                                : !isCoach
                                  ? userAccount?.athleteId
                                  : undefined,
                            sessionType: day.focus === 'Rest' ? 'Limit Bouldering' : day.focus,
                            durationMinutes: day.targetDurationMin,
                            drills: day.drills,
                          })
                        }
                        className="mt-4 w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
                      >
                        <Play className="w-3 h-3 text-blue-600" />
                        <span>Log This Workout</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
