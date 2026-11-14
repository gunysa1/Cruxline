import React, { useMemo, useState } from 'react';
import { Check, Copy, Search, UserPlus } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import type { AthleteProfile } from '../../types/climbing';
import {
  computeAthleteMetrics,
  DISCIPLINE_LABELS,
  formatGrade,
  type ReadinessStatus,
} from '../../utils/climbing';

interface SquadOverviewViewProps {
  onSelectAthlete: (athlete: AthleteProfile) => void;
  onOpenAddAthlete: () => void;
  onOpenLogSessionForAthlete: (athleteId: string) => void;
}

export function SquadOverviewView({
  onSelectAthlete,
  onOpenAddAthlete,
  onOpenLogSessionForAthlete,
}: SquadOverviewViewProps) {
  const { athletes, sessions, benchmarks, mesocycles, displayScale, dataLoading } = useAuth();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ReadinessStatus>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const enriched = useMemo(() => {
    return athletes.map((athlete) => ({
      athlete,
      metrics: computeAthleteMetrics(athlete, sessions, benchmarks),
    }));
  }, [athletes, sessions, benchmarks]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enriched.filter(({ athlete, metrics }) => {
      if (statusFilter !== 'all' && metrics.readinessStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        athlete.name.toLowerCase().includes(q) ||
        athlete.category.toLowerCase().includes(q) ||
        DISCIPLINE_LABELS[athlete.primaryDiscipline].toLowerCase().includes(q)
      );
    });
  }, [enriched, search, statusFilter]);

  const teamStats = useMemo(() => {
    const total7dSessions = enriched.reduce((sum, item) => sum + item.metrics.sessions7d, 0);
    const avgAcuteLoad =
      enriched.length > 0
        ? Math.round(
            enriched.reduce((sum, item) => sum + item.metrics.acuteLoad7d, 0) / enriched.length
          )
        : 0;
    const flaggedCount = enriched.filter(
      (item) =>
        item.metrics.readinessStatus === 'High Load' ||
        item.metrics.readinessStatus === 'Deload Due'
    ).length;
    const linkedCount = enriched.filter((item) => Boolean(item.athlete.linkedUid)).length;
    return { total7dSessions, avgAcuteLoad, flaggedCount, linkedCount };
  }, [enriched]);

  const activeMesocycle = mesocycles[0] || null;

  const handleCopyInvite = (e: React.MouseEvent, athlete: AthleteProfile) => {
    e.stopPropagation();
    void navigator.clipboard?.writeText(athlete.inviteCode);
    setCopiedId(athlete.id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const getStatusClass = (status: ReadinessStatus) => {
    switch (status) {
      case 'Nominal':
        return 'text-emerald-700 font-medium';
      case 'High Load':
        return 'text-amber-700 font-medium';
      case 'Deload Due':
        return 'text-red-700 font-semibold';
      default:
        return 'text-slate-500';
    }
  };

  if (dataLoading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="h-72 bg-white border border-slate-200 rounded-xl animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900 tracking-tight">
            Squad Command Center
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            {activeMesocycle
              ? `Active Mesocycle: ${activeMesocycle.title} · ${activeMesocycle.phase} Phase`
              : 'Monitor weekly RPE training load, ACWR readiness, and boulder grade output across your roster.'}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Roster Athletes</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {athletes.length}
            </span>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {teamStats.linkedCount} portal linked
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">7-Day Team Sessions</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {teamStats.total7dSessions}
            </span>
            <span className="text-xs text-slate-500">logged past 7d</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Mean 7-Day Load</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {teamStats.avgAcuteLoad}
            </span>
            <span className="text-xs text-slate-500 font-mono">sRPE units</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Load Alerts</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span
              className={`font-mono text-2xl font-semibold tabular-nums ${
                teamStats.flaggedCount > 0 ? 'text-amber-700' : 'text-slate-900'
              }`}
            >
              {teamStats.flaggedCount}
            </span>
            <span className="text-xs text-slate-500">ACWR &ge; 1.25 or sore</span>
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search athlete, category, discipline..."
              className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {(['all', 'Nominal', 'High Load', 'Deload Due', 'No Recent Log'] as const).map(
              (tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusFilter(tab)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    statusFilter === tab
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab === 'all' ? 'All Athletes' : tab}
                </button>
              )
            )}
          </div>
        </div>

        {athletes.length === 0 ? (
          <div className="p-12 text-center">
            <h3 className="font-display text-base font-semibold text-slate-900">
              Your coaching roster is empty
            </h3>
            <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
              Add your competitive athletes individually or use Quick-Add Squad Roster to set up
              your ~10 climbers and generate their portal invite codes.
            </p>
            <button
              type="button"
              onClick={onOpenAddAthlete}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Add Your Athletes</span>
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            No athletes match your current search or readiness filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-4">Athlete</th>
                  <th className="py-2.5 px-3">Discipline</th>
                  <th className="py-2.5 px-3 text-right">7d Load</th>
                  <th className="py-2.5 px-3 text-right">ACWR</th>
                  <th className="py-2.5 px-3 text-right">Peak Grade</th>
                  <th className="py-2.5 px-3 text-right">20mm Hang</th>
                  <th className="py-2.5 px-3">Readiness</th>
                  <th className="py-2.5 px-3">Portal Invite</th>
                  <th className="py-2.5 px-4 text-right">Quick Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filtered.map(({ athlete, metrics }) => (
                  <tr
                    key={athlete.id}
                    onClick={() => onSelectAthlete(athlete)}
                    className="hover:bg-slate-50/80 transition-colors cursor-pointer h-11"
                  >
                    <td className="py-2.5 px-4">
                      <div className="font-semibold text-slate-900">{athlete.name}</div>
                      <div className="text-[11px] text-slate-500">
                        {athlete.category} · Age {athlete.age} · {athlete.bodyWeightKg} kg
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                      {DISCIPLINE_LABELS[athlete.primaryDiscipline]}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-900 tabular-nums">
                      {metrics.acuteLoad7d}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-700 tabular-nums">
                      {metrics.acwr !== null ? metrics.acwr.toFixed(2) : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-900 tabular-nums">
                      {metrics.latestMaxGradeIndex !== null
                        ? formatGrade(metrics.latestMaxGradeIndex, displayScale)
                        : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-700 tabular-nums">
                      {metrics.latestMaxHangBwPercent !== null
                        ? `${metrics.latestMaxHangBwPercent}% BW`
                        : '—'}
                    </td>
                    <td className={`py-2.5 px-3 whitespace-nowrap ${getStatusClass(metrics.readinessStatus)}`}>
                      {metrics.readinessStatus}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      {athlete.linkedUid ? (
                        <span className="text-emerald-700 font-medium">Linked</span>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => handleCopyInvite(e, athlete)}
                          className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-600 hover:text-blue-600 cursor-pointer"
                          title="Copy invite code for athlete"
                        >
                          <span>{athlete.inviteCode}</span>
                          {copiedId === athlete.id ? (
                            <Check className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenLogSessionForAthlete(athlete.id);
                        }}
                        className="text-blue-600 hover:text-blue-800 font-medium cursor-pointer"
                      >
                        Log Session
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
