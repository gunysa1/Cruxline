import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { saveBenchmarkTest } from '../../firebase/firestoreService';
import type { BenchmarkType } from '../../types/climbing';
import { BENCHMARK_PROTOCOLS, todayIso } from '../../utils/climbing';

interface LogBenchmarkDrawerProps {
  open: boolean;
  defaultAthleteId?: string;
  defaultTestType?: BenchmarkType;
  onClose: () => void;
}

export function LogBenchmarkDrawer({
  open,
  defaultAthleteId,
  defaultTestType = 'max_hang_20mm',
  onClose,
}: LogBenchmarkDrawerProps) {
  const { user, userAccount, team, athletes } = useAuth();
  const { t, tBenchmark } = useLanguage();
  const isCoach = userAccount?.role === 'coach';

  const [athleteId, setAthleteId] = useState('');
  const [date, setDate] = useState(todayIso());
  const [testType, setTestType] = useState<BenchmarkType>(defaultTestType);
  const [addedWeightKg, setAddedWeightKg] = useState('12');
  const [rawValue, setRawValue] = useState('24');
  const [bodyWeightKg, setBodyWeightKg] = useState('64');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    const initialAthId =
      defaultAthleteId || (!isCoach ? userAccount?.athleteId || athletes[0]?.id || '' : athletes[0]?.id || '');
    setAthleteId(initialAthId);
    const ath = athletes.find((a) => a.id === initialAthId);
    if (ath) setBodyWeightKg(String(ath.bodyWeightKg));
    setDate(todayIso());
    setTestType(defaultTestType);
    setAddedWeightKg('12');
    setRawValue('24');
    setNotes('');
  }, [open, defaultAthleteId, defaultTestType, athletes, isCoach, userAccount]);

  if (!open || !user || !team) return null;

  const protocol = BENCHMARK_PROTOCOLS[testType];
  const protocolText = tBenchmark(testType);
  const selectedAthlete = athletes.find((a) => a.id === athleteId);
  const bw = Math.max(20, Number(bodyWeightKg) || 64);
  const added = Number(addedWeightKg) || 0;
  const raw = Math.max(0, Number(rawValue) || 0);

  const computedTotalKg = protocol.usesAddedWeight && protocol.unit === 'kg' ? bw + added : raw;
  const computedBwPercent =
    protocol.usesAddedWeight && protocol.unit === 'kg'
      ? Number(((computedTotalKg / bw) * 100).toFixed(1))
      : protocol.unit === 'kg'
        ? Number(((raw / bw) * 100).toFixed(1))
        : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!athleteId) {
      setError(t('errSelectAthlete'));
      return;
    }
    setSaving(true);
    try {
      await saveBenchmarkTest({
        teamId: team.id,
        coachId: team.coachId,
        athleteId,
        athleteUid: selectedAthlete?.linkedUid || '',
        authorUid: user.uid,
        date,
        testType,
        rawValue: protocol.usesAddedWeight && protocol.unit === 'kg' ? computedTotalKg : raw,
        addedWeightKg: protocol.usesAddedWeight ? added : 0,
        bodyWeightKg: bw,
        bwPercent: computedBwPercent,
        unit: protocol.unit,
        notes,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('errSaveBenchmark'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              {t('logBenchmarkTitle')}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">{protocolText.description}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                {t('colAthlete')}
              </label>
              <select
                value={athleteId}
                disabled={!isCoach}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setAthleteId(nextId);
                  const found = athletes.find((a) => a.id === nextId);
                  if (found) setBodyWeightKg(String(found.bodyWeightKg));
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 disabled:bg-slate-50"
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
                {t('testDateLabel')}
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono text-sm text-slate-900"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              {t('protocolLabel')}
            </label>
            <select
              value={testType}
              onChange={(e) => setTestType(e.target.value as BenchmarkType)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-900"
            >
              {(Object.keys(BENCHMARK_PROTOCOLS) as BenchmarkType[]).map((key) => (
                <option key={key} value={key}>
                  {tBenchmark(key).label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                {t('bodyWeightLabel')}
              </label>
              <input
                type="number"
                step="0.1"
                min={20}
                max={200}
                required
                value={bodyWeightKg}
                onChange={(e) => setBodyWeightKg(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono text-sm text-slate-900"
              />
            </div>

            {protocol.usesAddedWeight && protocol.unit === 'kg' ? (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  {t('addedWeightLabel')}
                </label>
                <input
                  type="number"
                  step="0.5"
                  min={-60}
                  max={200}
                  required
                  value={addedWeightKg}
                  onChange={(e) => setAddedWeightKg(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono text-sm text-slate-900"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  {t('resultLabel')} ({protocol.unit})
                </label>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  max={500}
                  required
                  value={rawValue}
                  onChange={(e) => setRawValue(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono text-sm text-slate-900"
                />
              </div>
            )}
          </div>

          {protocol.unit === 'kg' && (
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
              <span className="text-slate-600">{t('calculatedRelStrength')}</span>
              <span dir="ltr" className="font-mono font-semibold text-slate-900 tabular-nums">
                {computedTotalKg.toFixed(1)} kg · {computedBwPercent}% BW
              </span>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              {t('protocolNotesLabel')}
            </label>
            <textarea
              rows={2}
              maxLength={600}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={t('protocolNotesPlaceholder')}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              {t('cancel')}
            </button>
            <button
              type="submit"
              disabled={saving || athletes.length === 0}
              className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
            >
              {saving ? t('saving') : t('saveBenchmark')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
