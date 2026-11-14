import React, { useEffect, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { createAthleteProfile, createBulkAthletes, updateAthleteProfile } from '../../firebase/firestoreService';
import type { AthleteProfile, Discipline, GradeScale } from '../../types/climbing';
import { DISCIPLINE_LABELS } from '../../utils/climbing';

interface AthleteModalProps {
  open: boolean;
  editingAthlete: AthleteProfile | null;
  onClose: () => void;
}

interface BulkRow {
  key: string;
  name: string;
  age: number;
  primaryDiscipline: Discipline;
  category: string;
  bodyWeightKg: number;
  notes: string;
}

export function AthleteModal({ open, editingAthlete, onClose }: AthleteModalProps) {
  const { user, team, displayScale } = useAuth();
  const { t, tDiscipline } = useLanguage();
  const [mode, setMode] = useState<'single' | 'bulk'>('single');

  const [name, setName] = useState('');
  const [age, setAge] = useState('18');
  const [primaryDiscipline, setPrimaryDiscipline] = useState<Discipline>('bouldering');
  const [category, setCategory] = useState('Senior');
  const [bodyWeightKg, setBodyWeightKg] = useState('64');
  const [preferredGradeScale, setPreferredGradeScale] = useState<GradeScale>(displayScale);
  const [notes, setNotes] = useState('');

  const [bulkRows, setBulkRows] = useState<BulkRow[]>([
    { key: '1', name: '', age: 17, primaryDiscipline: 'bouldering', category: 'Youth A', bodyWeightKg: 60, notes: '' },
    { key: '2', name: '', age: 19, primaryDiscipline: 'bouldering', category: 'Senior', bodyWeightKg: 65, notes: '' },
    { key: '3', name: '', age: 16, primaryDiscipline: 'bouldering', category: 'Youth A', bodyWeightKg: 57, notes: '' },
  ]);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingAthlete) {
      setMode('single');
      setName(editingAthlete.name);
      setAge(String(editingAthlete.age));
      setPrimaryDiscipline(editingAthlete.primaryDiscipline);
      setCategory(editingAthlete.category);
      setBodyWeightKg(String(editingAthlete.bodyWeightKg));
      setPreferredGradeScale(editingAthlete.preferredGradeScale);
      setNotes(editingAthlete.notes);
    } else {
      setName('');
      setAge('18');
      setPrimaryDiscipline('bouldering');
      setCategory('Senior');
      setBodyWeightKg('64');
      setPreferredGradeScale(displayScale);
      setNotes('');
    }
  }, [open, editingAthlete, displayScale]);

  if (!open || !user || !team) return null;

  const handleSubmitSingle = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError(t('errNameRequired'));
      return;
    }
    setSaving(true);
    try {
      if (editingAthlete) {
        await updateAthleteProfile(team.id, editingAthlete.id, {
          name,
          age: Number(age) || 18,
          primaryDiscipline,
          category,
          bodyWeightKg: Number(bodyWeightKg) || 64,
          preferredGradeScale,
          notes,
        });
      } else {
        await createAthleteProfile({
          teamId: team.id,
          coachId: user.uid,
          teamName: team.name,
          name,
          age: Number(age) || 18,
          primaryDiscipline,
          category,
          bodyWeightKg: Number(bodyWeightKg) || 64,
          preferredGradeScale,
          notes,
        });
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('errSaveAthlete'));
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitBulk = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const valid = bulkRows.filter((r) => r.name.trim().length > 0);
    if (valid.length === 0) {
      setError(t('errAtLeastOneAthlete'));
      return;
    }
    setSaving(true);
    try {
      await createBulkAthletes({
        teamId: team.id,
        coachId: user.uid,
        teamName: team.name,
        athletes: valid.map((r) => ({
          name: r.name,
          age: r.age,
          primaryDiscipline: r.primaryDiscipline,
          category: r.category,
          bodyWeightKg: r.bodyWeightKg,
          preferredGradeScale: displayScale,
          notes: r.notes,
        })),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('errAddAthletes'));
    } finally {
      setSaving(false);
    }
  };

  const addBulkRow = () => {
    if (bulkRows.length >= 12) return;
    setBulkRows((prev) => [
      ...prev,
      {
        key: `${Date.now()}-${prev.length}`,
        name: '',
        age: 18,
        primaryDiscipline: 'bouldering',
        category: 'Senior',
        bodyWeightKg: 62,
        notes: '',
      },
    ]);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              {editingAthlete ? `${t('editProfileModal')} · ${editingAthlete.name}` : t('addAthleteModal')}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {editingAthlete ? t('editProfileSub') : t('addAthleteSub')}
            </p>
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

        {!editingAthlete && (
          <div className="px-6 pt-4">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setMode('single')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                  mode === 'single'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t('singleAthleteTab')}
              </button>
              <button
                type="button"
                onClick={() => setMode('bulk')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                  mode === 'bulk'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t('bulkRosterTab')}
              </button>
            </div>
          </div>
        )}

        <div className="p-6 overflow-y-auto flex-1">
          {error && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {error}
            </div>
          )}

          {mode === 'single' ? (
            <form id="single-athlete-form" onSubmit={handleSubmitSingle} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    {t('athleteNameLabel')}
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={t('athleteNamePlaceholder')}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    {t('ageLabel')}
                  </label>
                  <input
                    type="number"
                    required
                    min={6}
                    max={99}
                    value={age}
                    onChange={(e) => setAge(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    {t('primaryDisciplineLabel')}
                  </label>
                  <select
                    value={primaryDiscipline}
                    onChange={(e) => setPrimaryDiscipline(e.target.value as Discipline)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    {(Object.keys(DISCIPLINE_LABELS) as Discipline[]).map((d) => (
                      <option key={d} value={d}>
                        {tDiscipline(d)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    {t('categoryLabel')}
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={40}
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    placeholder={t('categoryPlaceholder')}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    {t('preferredScaleLabel')}
                  </label>
                  <select
                    value={preferredGradeScale}
                    onChange={(e) => setPreferredGradeScale(e.target.value as GradeScale)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="v_scale">{t('vScaleOption')}</option>
                    <option value="font">{t('fontOption')}</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  {t('coachNotesModalLabel')}
                </label>
                <textarea
                  rows={4}
                  maxLength={2000}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={t('coachNotesModalPlaceholder')}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </form>
          ) : (
            <form id="bulk-athlete-form" onSubmit={handleSubmitBulk} className="space-y-3">
              <div className="text-xs text-slate-600 mb-2">{t('bulkHint')}</div>
              {bulkRows.map((row, idx) => (
                <div
                  key={row.key}
                  className="grid grid-cols-12 gap-2 items-center p-2.5 rounded-lg border border-slate-200 bg-slate-50/50"
                >
                  <input
                    type="text"
                    placeholder={`${t('colAthlete')} ${idx + 1}`}
                    maxLength={80}
                    value={row.name}
                    onChange={(e) => {
                      const val = e.target.value;
                      setBulkRows((prev) =>
                        prev.map((item) => (item.key === row.key ? { ...item, name: val } : item))
                      );
                    }}
                    className="col-span-4 px-2.5 py-1.5 rounded-md border border-slate-200 bg-white text-xs text-slate-900"
                  />
                  <input
                    type="number"
                    min={6}
                    max={99}
                    title={t('ageLabel')}
                    value={row.age}
                    onChange={(e) => {
                      const val = Number(e.target.value) || 18;
                      setBulkRows((prev) =>
                        prev.map((item) => (item.key === row.key ? { ...item, age: val } : item))
                      );
                    }}
                    className="col-span-2 px-2 py-1.5 rounded-md border border-slate-200 bg-white font-mono text-xs text-slate-900"
                  />
                  <select
                    value={row.primaryDiscipline}
                    onChange={(e) => {
                      const val = e.target.value as Discipline;
                      setBulkRows((prev) =>
                        prev.map((item) =>
                          item.key === row.key ? { ...item, primaryDiscipline: val } : item
                        )
                      );
                    }}
                    className="col-span-3 px-2 py-1.5 rounded-md border border-slate-200 bg-white text-xs text-slate-900"
                  >
                    {(Object.keys(DISCIPLINE_LABELS) as Discipline[]).map((d) => (
                      <option key={d} value={d}>
                        {tDiscipline(d)}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    step="0.5"
                    min={20}
                    max={200}
                    title={t('bodyWeightLabel')}
                    value={row.bodyWeightKg}
                    onChange={(e) => {
                      const val = Number(e.target.value) || 60;
                      setBulkRows((prev) =>
                        prev.map((item) =>
                          item.key === row.key ? { ...item, bodyWeightKg: val } : item
                        )
                      );
                    }}
                    className="col-span-2 px-2 py-1.5 rounded-md border border-slate-200 bg-white font-mono text-xs text-slate-900"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setBulkRows((prev) =>
                        prev.length > 1 ? prev.filter((item) => item.key !== row.key) : prev
                      )
                    }
                    className="col-span-1 flex justify-center p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                    aria-label="Remove row"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
              {bulkRows.length < 12 && (
                <button
                  type="button"
                  onClick={addBulkRow}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer pt-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t('addRow')}</span>
                </button>
              )}
            </form>
          )}
        </div>

        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            {t('cancel')}
          </button>
          <button
            type="submit"
            form={mode === 'single' ? 'single-athlete-form' : 'bulk-athlete-form'}
            disabled={saving}
            className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
          >
            {saving
              ? t('saving')
              : editingAthlete
                ? t('saveChanges')
                : mode === 'single'
                  ? t('createAthleteBtn')
                  : t('createAllAthletesBtn')}
          </button>
        </div>
      </div>
    </div>
  );
}
