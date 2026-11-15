import React, { useMemo, useState } from 'react';
import { AlertTriangle, Check, Copy, Search, UserPlus } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { athletePainDays } from '../../planner/legacy';
import { useLanguage } from '../../context/LanguageContext';
import type { AthleteProfile } from '../../types/climbing';
import {
  computeAthleteMetrics,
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
  const {
    athletes,
    sessions,
    benchmarks,
    mesocycles,
    weeklyCalendars,
    athleteDays,
    displayScale,
    dataLoading,
  } = useAuth();
  const { t, tDiscipline, tPhase, tReadiness } = useLanguage();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ReadinessStatus>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const enriched = useMemo(() => {
    return athletes.map((athlete) => {
      const metrics = computeAthleteMetrics(athlete, sessions, benchmarks);
      const painFlagCount = athletePainDays(athlete.id, weeklyCalendars, athleteDays, false).length;
      return {
        athlete,
        metrics,
        painFlagCount,
      };
    });
  }, [athletes, sessions, benchmarks, weeklyCalendars, athleteDays]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enriched.filter(({ athlete, metrics }) => {
      if (statusFilter !== 'all' && metrics.readinessStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        athlete.name.toLowerCase().includes(q) ||
        athlete.category.toLowerCase().includes(q) ||
        tDiscipline(athlete.primaryDiscipline).toLowerCase().includes(q)
      );
    });
  }, [enriched, search, statusFilter, tDiscipline]);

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
        item.metrics.readinessStatus === 'Deload Due' ||
        item.painFlagCount > 0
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
            {t('squadCommandCenter')}
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            {activeMesocycle
              ? `${t('activeMesocyclePrefix')} ${activeMesocycle.title} · ${tPhase(activeMesocycle.phase)} ${t('phaseSuffix')}`
              : t('squadCommandDesc')}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">{t('rosterAthletes')}</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {athletes.length}
            </span>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {teamStats.linkedCount} {t('portalLinked')}
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">{t('sevenDaySessions')}</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {teamStats.total7dSessions}
            </span>
            <span className="text-xs text-slate-500">{t('loggedPast7d')}</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">{t('mean7dLoad')}</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {teamStats.avgAcuteLoad}
            </span>
            <span className="text-xs text-slate-500 font-mono">{t('srpeUnits')}</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">{t('loadAlerts')}</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span
              className={`font-mono text-2xl font-semibold tabular-nums ${
                teamStats.flaggedCount > 0 ? 'text-amber-700' : 'text-slate-900'
              }`}
            >
              {teamStats.flaggedCount}
            </span>
            <span className="text-xs text-slate-500">{t('acwrThreshold')}</span>
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('searchAthletesPlaceholder')}
              className="w-full ps-9 pe-3 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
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
                  {tab === 'all' ? t('allAthletes') : tReadiness(tab)}
                </button>
              )
            )}
          </div>
        </div>

        {athletes.length === 0 ? (
          <div className="p-12 text-center">
            <h3 className="font-display text-base font-semibold text-slate-900">
              {t('emptyRosterTitle')}
            </h3>
            <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
              {t('emptyRosterDesc')}
            </p>
            <button
              type="button"
              onClick={onOpenAddAthlete}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>{t('addYourAthletes')}</span>
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            {t('noMatchingAthletes')}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-start border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-4 text-start">{t('colAthlete')}</th>
                  <th className="py-2.5 px-3 text-start">{t('colDiscipline')}</th>
                  <th className="py-2.5 px-3 text-end">{t('col7dLoad')}</th>
                  <th className="py-2.5 px-3 text-end">{t('colAcwr')}</th>
                  <th className="py-2.5 px-3 text-end">{t('colPeakGrade')}</th>
                  <th className="py-2.5 px-3 text-end">{t('col20mmHang')}</th>
                  <th className="py-2.5 px-3 text-start">{t('colReadiness')}</th>
                  <th className="py-2.5 px-3 text-start">{t('colPortalInvite')}</th>
                  <th className="py-2.5 px-4 text-end">{t('colQuickAction')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filtered.map(({ athlete, metrics, painFlagCount }) => (
                  <tr
                    key={athlete.id}
                    onClick={() => onSelectAthlete(athlete)}
                    className="hover:bg-slate-50/80 transition-colors cursor-pointer h-11"
                  >
                    <td className="py-2.5 px-4">
                      <div className="font-semibold text-slate-900">{athlete.name}</div>
                      <div className="text-[11px] text-slate-500">
                        {athlete.category} · {t('agePrefix')} {athlete.age} ·{' '}
                        <span dir="ltr">{athlete.bodyWeightKg} kg</span>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                      {tDiscipline(athlete.primaryDiscipline)}
                    </td>
                    <td className="py-2.5 px-3 text-end font-mono text-slate-900 tabular-nums">
                      {metrics.acuteLoad7d}
                    </td>
                    <td className="py-2.5 px-3 text-end font-mono text-slate-700 tabular-nums">
                      {metrics.acwr !== null ? metrics.acwr.toFixed(2) : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-end font-mono font-semibold text-slate-900 tabular-nums">
                      <span dir="ltr">
                        {metrics.latestMaxGradeIndex !== null
                          ? formatGrade(metrics.latestMaxGradeIndex, displayScale)
                          : '—'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-end font-mono text-slate-700 tabular-nums">
                      <span dir="ltr">
                        {metrics.latestMaxHangBwPercent !== null
                          ? `${metrics.latestMaxHangBwPercent}% BW`
                          : '—'}
                      </span>
                    </td>
                    <td className={`py-2.5 px-3 whitespace-nowrap ${getStatusClass(metrics.readinessStatus)}`}>
                      <span>{tReadiness(metrics.readinessStatus)}</span>
                      {painFlagCount > 0 && (
                        <span className="ms-2 inline-flex items-center gap-1 text-red-700 font-semibold">
                          <AlertTriangle className="w-3 h-3" />
                          <span>
                            {painFlagCount} {t('painAlertsCount')}
                          </span>
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      {athlete.linkedUid ? (
                        <span className="text-emerald-700 font-medium">{t('linked')}</span>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => handleCopyInvite(e, athlete)}
                          className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-600 hover:text-blue-600 cursor-pointer"
                          title={t('copyInviteTitle')}
                        >
                          <span dir="ltr">{athlete.inviteCode}</span>
                          {copiedId === athlete.id ? (
                            <Check className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-end whitespace-nowrap">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenLogSessionForAthlete(athlete.id);
                        }}
                        className="text-blue-600 hover:text-blue-800 font-medium cursor-pointer"
                      >
                        {t('logSession')}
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
