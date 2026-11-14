import React, { useMemo, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import type { BenchmarkType } from '../../types/climbing';
import {
  BENCHMARK_PROTOCOLS,
  daysAgoIso,
  formatGrade,
  todayIso,
} from '../../utils/climbing';
import {
  GradePerformanceChart,
  StrengthTrendChart,
  VolumeLoadChart,
} from '../charts/PerformanceCharts';

export function ProgressDashboardView() {
  const { userAccount, athletes, sessions, benchmarks, displayScale } = useAuth();
  const { t, tBenchmark } = useLanguage();
  const isCoach = userAccount?.role === 'coach';

  const [selectedAthleteId, setSelectedAthleteId] = useState<string>(
    isCoach ? 'all' : userAccount?.athleteId || athletes[0]?.id || 'all'
  );
  const [rangePreset, setRangePreset] = useState<'7d' | '30d' | '90d' | 'all' | 'custom'>('30d');
  const [fromDate, setFromDate] = useState(daysAgoIso(29));
  const [toDate, setToDate] = useState(todayIso());
  const [strengthType, setStrengthType] = useState<BenchmarkType>('max_hang_20mm');

  const effectiveRange = useMemo(() => {
    const today = todayIso();
    if (rangePreset === '7d') return { from: daysAgoIso(6, today), to: today };
    if (rangePreset === '30d') return { from: daysAgoIso(29, today), to: today };
    if (rangePreset === '90d') return { from: daysAgoIso(89, today), to: today };
    if (rangePreset === 'all') return { from: '2000-01-01', to: '2099-12-31' };
    return { from: fromDate || '2000-01-01', to: toDate || '2099-12-31' };
  }, [rangePreset, fromDate, toDate]);

  const activeAthleteFilter = isCoach ? selectedAthleteId : userAccount?.athleteId || 'all';

  const filteredSessions = useMemo(() => {
    return sessions.filter((s) => {
      if (activeAthleteFilter !== 'all' && s.athleteId !== activeAthleteFilter) return false;
      if (s.date < effectiveRange.from || s.date > effectiveRange.to) return false;
      return true;
    });
  }, [sessions, activeAthleteFilter, effectiveRange]);

  const filteredBenchmarks = useMemo(() => {
    return benchmarks.filter((b) => {
      if (activeAthleteFilter !== 'all' && b.athleteId !== activeAthleteFilter) return false;
      if (b.date < effectiveRange.from || b.date > effectiveRange.to) return false;
      return true;
    });
  }, [benchmarks, activeAthleteFilter, effectiveRange]);

  const summary = useMemo(() => {
    const totalSent = filteredSessions.reduce((acc, s) => acc + s.problemsSent, 0);
    const totalAttempted = filteredSessions.reduce((acc, s) => acc + s.problemsAttempted, 0);
    const totalMinutes = filteredSessions.reduce((acc, s) => acc + s.durationMinutes, 0);
    const totalLoad = filteredSessions.reduce((acc, s) => acc + s.load, 0);
    const sendRate = totalAttempted > 0 ? Math.round((totalSent / totalAttempted) * 100) : 0;
    const peakGrade =
      filteredSessions.length > 0
        ? Math.max(...filteredSessions.map((s) => s.maxGradeIndex))
        : null;

    const protocolTests = filteredBenchmarks
      .filter((b) => b.testType === strengthType)
      .sort((a, b) => a.date.localeCompare(b.date));
    const protocol = BENCHMARK_PROTOCOLS[strengthType];
    const useBw = protocol.usesAddedWeight && protocol.unit === 'kg';
    let strengthDelta: string | null = null;
    if (protocolTests.length >= 2) {
      const first = useBw ? protocolTests[0].bwPercent : protocolTests[0].rawValue;
      const last = useBw
        ? protocolTests[protocolTests.length - 1].bwPercent
        : protocolTests[protocolTests.length - 1].rawValue;
      const diff = Number((last - first).toFixed(1));
      strengthDelta = `${diff >= 0 ? '+' : ''}${diff}${useBw ? '% BW' : ` ${protocol.unit}`}`;
    } else if (protocolTests.length === 1) {
      const single = useBw ? protocolTests[0].bwPercent : protocolTests[0].rawValue;
      strengthDelta = `${single}${useBw ? '% BW' : ` ${protocol.unit}`}`;
    }

    return {
      totalSent,
      totalAttempted,
      totalMinutes,
      totalLoad,
      sendRate,
      peakGrade,
      strengthDelta,
    };
  }, [filteredSessions, filteredBenchmarks, strengthType]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900 tracking-tight">
            {t('progressTitle')}
          </h1>
          <p className="text-sm text-slate-500 mt-1">{t('progressDesc')}</p>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          {isCoach && (
            <div className="flex items-center gap-2">
              <label htmlFor="progress-athlete" className="text-xs font-medium text-slate-600">
                {t('athleteFilterLabel')}
              </label>
              <select
                id="progress-athlete"
                value={selectedAthleteId}
                onChange={(e) => setSelectedAthleteId(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="all">
                  {t('allSquadAthletes')} ({athletes.length})
                </option>
                {athletes.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: '7d', label: t('preset7d') },
                { id: '30d', label: t('preset30d') },
                { id: '90d', label: t('preset90d') },
                { id: 'all', label: t('presetAll') },
                { id: 'custom', label: t('presetCustom') },
              ] as const
            ).map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => setRangePreset(preset.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  rangePreset === preset.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        {rangePreset === 'custom' && (
          <div className="flex items-center gap-2 text-xs">
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 font-mono text-xs text-slate-900"
            />
            <span className="text-slate-400">{t('to')}</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 font-mono text-xs text-slate-900"
            />
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">{t('totalVolumeClimbed')}</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {summary.totalSent}
            </span>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              / {summary.totalAttempted} {t('attShort')} · <span dir="ltr">{summary.totalMinutes}m</span>
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">{t('peakDifficultySent')}</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span dir="ltr" className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {summary.peakGrade !== null ? formatGrade(summary.peakGrade, displayScale) : '—'}
            </span>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {summary.sendRate}% {t('sendRate')}
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">{t('cumulativeLoad')}</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {summary.totalLoad}
            </span>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {filteredSessions.length}{' '}
              {filteredSessions.length === 1 ? t('sessionWord') : t('sessionsWord')}
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">
            {tBenchmark(strengthType).shortLabel}
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span dir="ltr" className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {summary.strengthDelta ?? '—'}
            </span>
            <span className="text-xs text-slate-500">{t('periodDelta')}</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <VolumeLoadChart sessions={filteredSessions} />
        </div>
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
          <GradePerformanceChart sessions={filteredSessions} scale={displayScale} />
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <StrengthTrendChart
          benchmarks={filteredBenchmarks}
          selectedType={strengthType}
          onSelectType={setStrengthType}
        />
      </div>
    </div>
  );
}
