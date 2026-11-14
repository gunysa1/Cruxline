import React, { useMemo, useState } from 'react';
import { Dumbbell, Trash2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { deleteBenchmarkTest } from '../../firebase/firestoreService';
import type { BenchmarkType } from '../../types/climbing';
import { BENCHMARK_PROTOCOLS, formatDisplayDate } from '../../utils/climbing';
import { StrengthTrendChart } from '../charts/PerformanceCharts';

interface BenchmarksViewProps {
  onOpenLogBenchmark: (defaultType: BenchmarkType) => void;
}

export function BenchmarksView({ onOpenLogBenchmark }: BenchmarksViewProps) {
  const { user, userAccount, team, athletes, benchmarks } = useAuth();
  const isCoach = userAccount?.role === 'coach';

  const [selectedType, setSelectedType] = useState<BenchmarkType>('max_hang_20mm');
  const [athleteFilter, setAthleteFilter] = useState<string>(
    isCoach ? 'all' : userAccount?.athleteId || 'all'
  );

  const protocol = BENCHMARK_PROTOCOLS[selectedType];
  const athleteMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const a of athletes) m.set(a.id, a.name);
    return m;
  }, [athletes]);

  const filteredBenchmarks = useMemo(() => {
    return benchmarks
      .filter((b) => {
        if (b.testType !== selectedType) return false;
        if (athleteFilter !== 'all' && b.athleteId !== athleteFilter) return false;
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [benchmarks, selectedType, athleteFilter]);

  const squadStandings = useMemo(() => {
    return athletes
      .map((athlete) => {
        const tests = benchmarks
          .filter((b) => b.athleteId === athlete.id && b.testType === selectedType)
          .sort((a, b) => b.date.localeCompare(a.date));
        const latest = tests[0] || null;
        const previous = tests[1] || null;
        const useBw = protocol.usesAddedWeight && protocol.unit === 'kg';
        const delta =
          latest && previous
            ? Number(
                ((useBw ? latest.bwPercent : latest.rawValue) -
                  (useBw ? previous.bwPercent : previous.rawValue)).toFixed(1)
              )
            : null;
        return { athlete, latest, delta };
      })
      .sort((a, b) => {
        const aVal = a.latest
          ? protocol.unit === 'kg'
            ? a.latest.bwPercent
            : a.latest.rawValue
          : -1;
        const bVal = b.latest
          ? protocol.unit === 'kg'
            ? b.latest.bwPercent
            : b.latest.rawValue
          : -1;
        return bVal - aVal;
      });
  }, [athletes, benchmarks, selectedType, protocol]);

  const handleDelete = async (id: string) => {
    if (!team) return;
    await deleteBenchmarkTest(team.id, id);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900 tracking-tight">
            Fingerboard &amp; Strength Benchmarks
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Standardized 20mm edge max hangs, repeaters, weighted pull-ups, pinch, and explosive
            power tests.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onOpenLogBenchmark(selectedType)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 cursor-pointer"
        >
          <Dumbbell className="w-3.5 h-3.5" />
          <span>Log Benchmark</span>
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {(Object.keys(BENCHMARK_PROTOCOLS) as BenchmarkType[]).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setSelectedType(key)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                selectedType === key
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {BENCHMARK_PROTOCOLS[key].shortLabel}
            </button>
          ))}
        </div>

        {isCoach && (
          <select
            value={athleteFilter}
            onChange={(e) => setAthleteFilter(e.target.value)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-800"
          >
            <option value="all">All Squad Athletes</option>
            {athletes.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <StrengthTrendChart
          benchmarks={benchmarks.filter(
            (b) => athleteFilter === 'all' || b.athleteId === athleteFilter
          )}
          selectedType={selectedType}
          onSelectType={setSelectedType}
        />
      </div>

      {isCoach && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h2 className="text-xs font-semibold text-slate-700">
              Latest Squad Assessment Standings · {protocol.label}
            </h2>
          </div>
          {squadStandings.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Add athletes to compare benchmark standings.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-4">Athlete</th>
                    <th className="py-2.5 px-3 text-right">Body Weight</th>
                    <th className="py-2.5 px-3 text-right">Latest Result</th>
                    <th className="py-2.5 px-3 text-right">% Body Weight</th>
                    <th className="py-2.5 px-3 text-right">Delta vs Prev</th>
                    <th className="py-2.5 px-4 text-right">Last Tested</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {squadStandings.map(({ athlete, latest, delta }) => (
                    <tr key={athlete.id} className="h-11">
                      <td className="py-2.5 px-4 font-semibold text-slate-900">{athlete.name}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-600 tabular-nums">
                        {athlete.bodyWeightKg} kg
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-900 tabular-nums">
                        {latest
                          ? protocol.usesAddedWeight && protocol.unit === 'kg'
                            ? `${latest.addedWeightKg >= 0 ? '+' : ''}${latest.addedWeightKg} kg`
                            : `${latest.rawValue} ${latest.unit}`
                          : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-800 tabular-nums">
                        {latest && protocol.unit === 'kg' ? `${latest.bwPercent}% BW` : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {delta === null ? (
                          <span className="text-slate-400">—</span>
                        ) : (
                          <span className={delta >= 0 ? 'text-emerald-700' : 'text-red-700'}>
                            {delta >= 0 ? '+' : ''}
                            {delta}
                            {protocol.usesAddedWeight && protocol.unit === 'kg'
                              ? '% BW'
                              : ` ${protocol.unit}`}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-slate-500">
                        {latest ? formatDisplayDate(latest.date) : 'Not tested'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-xs font-semibold text-slate-700">
            Measurement History · {protocol.shortLabel}
          </h2>
          <span className="text-xs font-mono text-slate-500">{filteredBenchmarks.length} entries</span>
        </div>
        {filteredBenchmarks.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No {protocol.shortLabel} benchmarks recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-4">Date</th>
                  {isCoach && <th className="py-2.5 px-3">Athlete</th>}
                  <th className="py-2.5 px-3 text-right">Value</th>
                  <th className="py-2.5 px-3 text-right">% BW</th>
                  <th className="py-2.5 px-3">Notes</th>
                  <th className="py-2.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredBenchmarks.map((b) => {
                  const canDelete = isCoach || b.authorUid === user?.uid;
                  return (
                    <tr key={b.id} className="h-11">
                      <td className="py-2.5 px-4 font-mono text-slate-600">
                        {formatDisplayDate(b.date)}
                      </td>
                      {isCoach && (
                        <td className="py-2.5 px-3 font-semibold text-slate-900">
                          {athleteMap.get(b.athleteId) || 'Athlete'}
                        </td>
                      )}
                      <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-900 tabular-nums">
                        {b.unit === 'kg' && protocol.usesAddedWeight
                          ? `${b.addedWeightKg >= 0 ? '+' : ''}${b.addedWeightKg} kg (${b.rawValue} kg)`
                          : `${b.rawValue} ${b.unit}`}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-700 tabular-nums">
                        {b.unit === 'kg' ? `${b.bwPercent}%` : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">{b.notes || '—'}</td>
                      <td className="py-2.5 px-4 text-right">
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => void handleDelete(b.id)}
                            className="p-1.5 rounded text-slate-400 hover:text-red-600 cursor-pointer"
                            aria-label="Delete benchmark"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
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
