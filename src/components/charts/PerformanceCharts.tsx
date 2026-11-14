import React, { useMemo, useState } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import type {
  BenchmarkTest,
  BenchmarkType,
  GradeScale,
  TrainingSession,
} from '../../types/climbing';
import {
  BENCHMARK_PROTOCOLS,
  BOULDER_GRADES,
  formatGrade,
} from '../../utils/climbing';

interface VolumeLoadChartProps {
  sessions: TrainingSession[];
}

export function VolumeLoadChart({ sessions }: VolumeLoadChartProps) {
  const { t, formatShort } = useLanguage();
  const [metric, setMetric] = useState<'load' | 'volume'>('volume');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const buckets = useMemo(() => {
    const byDate = new Map<
      string,
      { date: string; sent: number; attempted: number; load: number; minutes: number; count: number }
    >();
    for (const s of sessions) {
      const existing = byDate.get(s.date) || {
        date: s.date,
        sent: 0,
        attempted: 0,
        load: 0,
        minutes: 0,
        count: 0,
      };
      existing.sent += s.problemsSent;
      existing.attempted += s.problemsAttempted;
      existing.load += s.load;
      existing.minutes += s.durationMinutes;
      existing.count += 1;
      byDate.set(s.date, existing);
    }
    return Array.from(byDate.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-24);
  }, [sessions]);

  if (buckets.length === 0) {
    return (
      <div className="h-56 flex items-center justify-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg text-center px-4">
        {t('emptyVolumeChart')}
      </div>
    );
  }

  const maxVal = Math.max(
    1,
    ...buckets.map((b) => (metric === 'load' ? b.load : Math.max(b.attempted, b.sent)))
  );

  const width = 640;
  const height = 210;
  const padL = 44;
  const padR = 16;
  const padT = 18;
  const padB = 28;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;
  const slotW = innerW / buckets.length;
  const barW = Math.min(26, Math.max(6, slotW * 0.56));

  const hovered = hoveredIdx !== null ? buckets[hoveredIdx] : null;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            {metric === 'volume' ? t('volumeOverTimeTitle') : t('loadOverTimeTitle')}
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {metric === 'volume' ? t('volumeOverTimeSub') : t('loadOverTimeSub')}
          </p>
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setMetric('volume')}
            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              metric === 'volume'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t('volumeTab')}
          </button>
          <button
            type="button"
            onClick={() => setMetric('load')}
            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              metric === 'load'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t('srpeLoadTab')}
          </button>
        </div>
      </div>

      <div className="relative">
        <div dir="ltr">
          <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-52 overflow-visible">
          {[0, 0.25, 0.5, 0.75, 1].map((tick) => {
            const y = padT + innerH * (1 - tick);
            const label = Math.round(maxVal * tick);
            return (
              <g key={tick}>
                <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="#e2e8f0" strokeDasharray="3 3" />
                <text
                  x={padL - 8}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-slate-400 font-mono text-[10px]"
                >
                  {label}
                </text>
              </g>
            );
          })}

          {buckets.map((b, i) => {
            const cx = padL + slotW * i + slotW / 2;
            const x = cx - barW / 2;
            if (metric === 'load') {
              const h = (b.load / maxVal) * innerH;
              const y = padT + innerH - h;
              return (
                <g
                  key={b.date}
                  onMouseEnter={() => setHoveredIdx(i)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  className="cursor-pointer"
                >
                  <rect
                    x={x}
                    y={y}
                    width={barW}
                    height={Math.max(2, h)}
                    rx={3}
                    fill={hoveredIdx === i ? '#1d4ed8' : '#2563eb'}
                  />
                  {(buckets.length <= 12 || i % Math.ceil(buckets.length / 8) === 0) && (
                    <text
                      x={cx}
                      y={height - 8}
                      textAnchor="middle"
                      className="fill-slate-500 font-mono text-[9px]"
                    >
                      {formatShort(b.date)}
                    </text>
                  )}
                </g>
              );
            }

            const attH = (b.attempted / maxVal) * innerH;
            const sentH = (b.sent / maxVal) * innerH;
            return (
              <g
                key={b.date}
                onMouseEnter={() => setHoveredIdx(i)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="cursor-pointer"
              >
                <rect
                  x={x}
                  y={padT + innerH - attH}
                  width={barW}
                  height={Math.max(2, attH)}
                  rx={3}
                  fill="#cbd5e1"
                />
                <rect
                  x={x}
                  y={padT + innerH - sentH}
                  width={barW}
                  height={Math.max(2, sentH)}
                  rx={3}
                  fill={hoveredIdx === i ? '#1d4ed8' : '#2563eb'}
                />
                {(buckets.length <= 12 || i % Math.ceil(buckets.length / 8) === 0) && (
                  <text
                    x={cx}
                    y={height - 8}
                    textAnchor="middle"
                    className="fill-slate-500 font-mono text-[9px]"
                  >
                    {formatShort(b.date)}
                  </text>
                )}
              </g>
            );
          })}
          </svg>
        </div>

        {hovered && (
          <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-600 font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-md px-3 py-1.5">
            <span className="font-semibold text-slate-900">{formatShort(hovered.date)}</span>
            <span aria-hidden="true">·</span>
            <span>
              {hovered.sent} {t('sentWord')} / {hovered.attempted} {t('attShort')}
            </span>
            <span aria-hidden="true">·</span>
            <span dir="ltr">{hovered.load} sRPE</span>
            <span aria-hidden="true">·</span>
            <span dir="ltr">{hovered.minutes} min</span>
          </div>
        )}
      </div>
    </div>
  );
}

interface GradePerformanceChartProps {
  sessions: TrainingSession[];
  scale: GradeScale;
}

export function GradePerformanceChart({ sessions, scale }: GradePerformanceChartProps) {
  const { t } = useLanguage();

  const gradeStats = useMemo(() => {
    const map = new Map<number, { gradeIndex: number; attempts: number; sends: number; sessionCount: number }>();

    for (const s of sessions) {
      let hasItemGrades = false;
      for (const item of s.exercisesOrRoutes) {
        if (item.gradeIndex !== null && item.gradeIndex !== undefined) {
          hasItemGrades = true;
          const prev = map.get(item.gradeIndex) || {
            gradeIndex: item.gradeIndex,
            attempts: 0,
            sends: 0,
            sessionCount: 0,
          };
          prev.attempts += Math.max(1, item.attempts);
          if (item.sent) prev.sends += 1;
          map.set(item.gradeIndex, prev);
        }
      }
      if (!hasItemGrades && s.maxGradeIndex >= 0) {
        const prev = map.get(s.maxGradeIndex) || {
          gradeIndex: s.maxGradeIndex,
          attempts: 0,
          sends: 0,
          sessionCount: 0,
        };
        prev.attempts += Math.max(1, s.problemsAttempted);
        prev.sends += s.problemsSent;
        prev.sessionCount += 1;
        map.set(s.maxGradeIndex, prev);
      }
    }

    const active = Array.from(map.values()).sort((a, b) => a.gradeIndex - b.gradeIndex);
    if (active.length === 0) return [];
    const minG = Math.max(0, active[0].gradeIndex);
    const maxG = Math.min(17, active[active.length - 1].gradeIndex);
    const fullRange = [];
    for (let g = minG; g <= maxG; g += 1) {
      fullRange.push(
        map.get(g) || { gradeIndex: g, attempts: 0, sends: 0, sessionCount: 0 }
      );
    }
    return fullRange;
  }, [sessions]);

  if (gradeStats.length === 0) {
    return (
      <div className="h-56 flex items-center justify-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg text-center px-4">
        {t('emptyGradeChart')}
      </div>
    );
  }

  const maxCount = Math.max(1, ...gradeStats.map((g) => Math.max(g.attempts, g.sends)));

  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">{t('gradePerfTitle')}</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {scale === 'v_scale' ? t('gradePerfSubV') : t('gradePerfSubF')}
          </p>
        </div>
        <div dir="ltr" className="text-xs text-slate-500 font-mono">
          {BOULDER_GRADES[gradeStats[0].gradeIndex]?.[scale === 'v_scale' ? 'vScale' : 'font']} –{' '}
          {BOULDER_GRADES[gradeStats[gradeStats.length - 1].gradeIndex]?.[
            scale === 'v_scale' ? 'vScale' : 'font'
          ]}
        </div>
      </div>

      <div className="space-y-2.5">
        {gradeStats.map((g) => {
          const sendPct = g.attempts > 0 ? Math.round((g.sends / g.attempts) * 100) : 0;
          const attWidth = Math.round((g.attempts / maxCount) * 100);
          const sentWidth = Math.round((g.sends / maxCount) * 100);
          return (
            <div key={g.gradeIndex} className="grid grid-cols-12 items-center gap-3 text-xs">
              <div className="col-span-2 font-mono font-semibold text-slate-900 tabular-nums">
                <span dir="ltr">{formatGrade(g.gradeIndex, scale)}</span>
              </div>
              <div className="col-span-7 h-5 bg-slate-100 rounded relative overflow-hidden">
                <div
                  className="absolute inset-y-0 start-0 bg-slate-300 rounded-e"
                  style={{ width: `${attWidth}%` }}
                />
                <div
                  className="absolute inset-y-0 start-0 bg-blue-600 rounded-e"
                  style={{ width: `${sentWidth}%` }}
                />
              </div>
              <div className="col-span-3 text-end font-mono text-slate-600 tabular-nums">
                <span dir="ltr">
                  {g.sends}/{g.attempts} <span className="text-slate-400">({sendPct}%)</span>
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface StrengthTrendChartProps {
  benchmarks: BenchmarkTest[];
  selectedType: BenchmarkType;
  onSelectType: (t: BenchmarkType) => void;
}

export function StrengthTrendChart({
  benchmarks,
  selectedType,
  onSelectType,
}: StrengthTrendChartProps) {
  const { t, tBenchmark, formatShort } = useLanguage();
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const protocol = BENCHMARK_PROTOCOLS[selectedType];
  const protocolText = tBenchmark(selectedType);

  const series = useMemo(() => {
    return benchmarks
      .filter((b) => b.testType === selectedType)
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [benchmarks, selectedType]);

  const useBwMetric = protocol.usesAddedWeight && protocol.unit === 'kg';

  const values = series.map((b) => (useBwMetric ? b.bwPercent : b.rawValue));
  const minVal = values.length > 0 ? Math.floor(Math.min(...values) * 0.92) : 0;
  const maxVal = values.length > 0 ? Math.ceil(Math.max(...values) * 1.06) : 100;
  const span = Math.max(1, maxVal - minVal);

  const delta =
    values.length >= 2 ? Number((values[values.length - 1] - values[0]).toFixed(1)) : null;

  const width = 640;
  const height = 200;
  const padL = 48;
  const padR = 18;
  const padT = 18;
  const padB = 28;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const points = series.map((b, idx) => {
    const val = useBwMetric ? b.bwPercent : b.rawValue;
    const x =
      series.length === 1 ? padL + innerW / 2 : padL + (idx / (series.length - 1)) * innerW;
    const y = padT + innerH - ((val - minVal) / span) * innerH;
    return { x, y, val, test: b };
  });

  const pathD = points
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');

  const hovered = hoveredIdx !== null ? points[hoveredIdx] : null;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">{t('strengthImpTitle')}</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {protocolText.label}
            {delta !== null && (
              <>
                {' · '}
                <span className={delta >= 0 ? 'text-emerald-700 font-medium' : 'text-red-700 font-medium'}>
                  <span dir="ltr">
                    {delta >= 0 ? '+' : ''}
                    {delta}
                    {useBwMetric ? '% BW' : ` ${protocol.unit}`}
                  </span>{' '}
                  {t('acrossWord')} {series.length} {t('testsWord')}
                </span>
              </>
            )}
          </p>
        </div>

        <select
          value={selectedType}
          onChange={(e) => {
            onSelectType(e.target.value as BenchmarkType);
            setHoveredIdx(null);
          }}
          className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600"
        >
          {(Object.keys(BENCHMARK_PROTOCOLS) as BenchmarkType[]).map((key) => (
            <option key={key} value={key}>
              {tBenchmark(key).shortLabel}
            </option>
          ))}
        </select>
      </div>

      {series.length === 0 ? (
        <div className="h-48 flex items-center justify-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg text-center px-4">
          {t('noBenchmarksRange')} {protocolText.shortLabel}
        </div>
      ) : (
        <div dir="ltr">
          <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-48 overflow-visible">
            {[0, 0.5, 1].map((tick) => {
              const y = padT + innerH * (1 - tick);
              const labelVal = Math.round(minVal + span * tick);
              return (
                <g key={tick}>
                  <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="#e2e8f0" strokeDasharray="3 3" />
                  <text
                    x={padL - 8}
                    y={y + 3}
                    textAnchor="end"
                    className="fill-slate-400 font-mono text-[10px]"
                  >
                    {labelVal}
                    {useBwMetric ? '%' : protocol.unit}
                  </text>
                </g>
              );
            })}

            {points.length > 1 && (
              <path d={pathD} fill="none" stroke="#2563eb" strokeWidth={2.5} strokeLinejoin="round" />
            )}

            {points.map((pt, i) => (
              <g
                key={pt.test.id}
                onMouseEnter={() => setHoveredIdx(i)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="cursor-pointer"
              >
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={hoveredIdx === i ? 6 : 4.5}
                  fill="#ffffff"
                  stroke="#2563eb"
                  strokeWidth={2.5}
                />
                {(points.length <= 8 || i === 0 || i === points.length - 1 || i % 2 === 0) && (
                  <text
                    x={pt.x}
                    y={height - 8}
                    textAnchor="middle"
                    className="fill-slate-500 font-mono text-[9px]"
                  >
                    {formatShort(pt.test.date)}
                  </text>
                )}
              </g>
            ))}
          </svg>

          {hovered && (
            <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-600 font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-md px-3 py-1.5">
              <span className="font-semibold text-slate-900">{formatShort(hovered.test.date)}</span>
              <span aria-hidden="true">·</span>
              <span dir="ltr">
                {useBwMetric
                  ? `${hovered.test.bwPercent}% BW (${hovered.test.addedWeightKg >= 0 ? '+' : ''}${hovered.test.addedWeightKg} kg)`
                  : `${hovered.test.rawValue} ${hovered.test.unit}`}
              </span>
              {hovered.test.notes && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-sans text-slate-600">{hovered.test.notes}</span>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
