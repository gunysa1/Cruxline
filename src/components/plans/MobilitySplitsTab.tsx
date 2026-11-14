import React, { useEffect, useState } from 'react';
import { Check, Edit3, Plus, StretchHorizontal, Trash2, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import {
  deleteMobilityProtocol,
  saveMobilityProtocol,
} from '../../firebase/firestoreService';
import type {
  MobilityProtocol,
  MobilityProtocolItem,
  MobilityProtocolType,
} from '../../types/climbing';
import { createId } from '../../utils/climbing';

interface MobilitySplitsTabProps {
  selectedProtocolId: string;
  onSelectProtocolId: (id: string) => void;
  externalCreateType?: MobilityProtocolType | null;
  onHandledExternalCreate?: () => void;
}

export function MobilitySplitsTab({
  selectedProtocolId,
  onSelectProtocolId,
  externalCreateType = null,
  onHandledExternalCreate,
}: MobilitySplitsTabProps) {
  const { user, userAccount, team, athletes, mobilityProtocols } = useAuth();
  const { lang, t, tCalendarDayName } = useLanguage();
  const isCoach = userAccount?.role === 'coach';

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingProtocol, setEditingProtocol] = useState<MobilityProtocol | null>(null);
  const [title, setTitle] = useState('');
  const [protocolType, setProtocolType] = useState<MobilityProtocolType>('mobility');
  const [targetAthleteId, setTargetAthleteId] = useState('all');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<MobilityProtocolItem[]>([]);
  const [weeklySplitMap, setWeeklySplitMap] = useState<string[]>(['', '', '', '', '', '', '']);
  const [saving, setSaving] = useState(false);

  const activeProtocol =
    mobilityProtocols.find((p) => p.id === selectedProtocolId) || mobilityProtocols[0] || null;

  const openNewEditor = (type: MobilityProtocolType) => {
    setEditingProtocol(null);
    setProtocolType(type);
    setTitle(
      type === 'mobility'
        ? lang === 'he'
          ? 'תוכנית גמישות ומוביליטי'
          : 'Climbing Mobility Routine'
        : lang === 'he'
          ? 'ספליט כוח A/B/C/D'
          : 'A/B/C/D Strength Split'
    );
    setTargetAthleteId('all');
    setNotes('');
    setItems(
      type === 'mobility'
        ? [
            {
              id: createId('mob'),
              splitCode: '',
              category: lang === 'he' ? 'פיסוק אקטיבי / פתיחת אגן' : 'Active Frog / Hip Opener',
              details: lang === 'he' ? '3 סטים × 45 שניות' : '3 sets × 45s hold',
            },
          ]
        : [
            {
              id: createId('mob'),
              splitCode: 'A',
              category: lang === 'he' ? 'משיכות וכוח אצבעות' : 'Pulling & Finger Strength',
              details: '',
            },
            {
              id: createId('mob'),
              splitCode: 'B',
              category: lang === 'he' ? 'דחיפות וכתפיים' : 'Antagonist & Shoulders',
              details: '',
            },
          ]
    );
    setWeeklySplitMap(['A', '', 'B', '', 'C', '', '']);
    setEditorOpen(true);
  };

  useEffect(() => {
    if (externalCreateType && isCoach) {
      openNewEditor(externalCreateType);
      onHandledExternalCreate?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalCreateType]);

  const openEditEditor = (p: MobilityProtocol) => {
    setEditingProtocol(p);
    setTitle(p.title);
    setProtocolType(p.protocolType);
    setTargetAthleteId(p.targetAthleteId);
    setNotes(p.notes);
    setItems(p.items.map((i) => ({ ...i })));
    setWeeklySplitMap([...p.weeklySplitMap]);
    setEditorOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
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

      const id = await saveMobilityProtocol({
        existingId: editingProtocol?.id,
        teamId: team.id,
        coachId: user.uid,
        title,
        protocolType,
        targetAthleteId,
        targetAthleteUid: targetAth?.linkedUid || '',
        assignedUids,
        notes,
        items,
        weeklySplitMap,
      });
      onSelectProtocolId(id);
      setEditorOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!team) return;
    await deleteMobilityProtocol(team.id, id);
    if (selectedProtocolId === id) onSelectProtocolId('');
  };

  const getTargetLabel = (id: string) => {
    if (id === 'all') return t('wholeSquad');
    return athletes.find((a) => a.id === id)?.name || t('colAthlete');
  };

  if (editorOpen && isCoach) {
    return (
      <form
        onSubmit={handleSave}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
      >
        <div className="flex items-center justify-between pb-4 border-b border-slate-200">
          <h2 className="font-display text-lg font-semibold text-slate-900">
            {editingProtocol
              ? `${t('editProtocolBtn')} · ${editingProtocol.title}`
              : protocolType === 'split_template'
                ? t('newSplitTemplateBtn')
                : t('newMobilityBtn')}
          </h2>
          <button
            type="button"
            onClick={() => setEditorOpen(false)}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            aria-label={t('cancel')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              {t('blockTitle')}
            </label>
            <input
              type="text"
              required
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              {t('protocolTypeLabel')}
            </label>
            <select
              value={protocolType}
              onChange={(e) => setProtocolType(e.target.value as MobilityProtocolType)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-900"
            >
              <option value="mobility">{t('protocolTypeMobility')}</option>
              <option value="split_template">{t('protocolTypeSplit')}</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              {t('assignTo')}
            </label>
            <select
              value={targetAthleteId}
              onChange={(e) => setTargetAthleteId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-900"
            >
              <option value="all">
                {t('wholeSquad')} ({athletes.length})
              </option>
              {athletes.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {protocolType === 'split_template' && (
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-2">
              {t('weeklySplitMapLabel')}
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-7 gap-2">
              {Array.from({ length: 7 }, (_, idx) => (
                <div key={idx} className="p-2.5 rounded-lg border border-slate-200 bg-slate-50/70">
                  <div className="text-[11px] font-semibold text-slate-700 mb-1">
                    {tCalendarDayName(idx)}
                  </div>
                  <input
                    type="text"
                    maxLength={120}
                    value={weeklySplitMap[idx] || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      setWeeklySplitMap((prev) => prev.map((v, i) => (i === idx ? val : v)));
                    }}
                    placeholder="A / B / -"
                    className="w-full px-2 py-1 rounded border border-slate-200 bg-white text-xs text-slate-900 text-center font-mono"
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-700">{t('protocolDetailsCol')}</span>
            <button
              type="button"
              onClick={() =>
                setItems((prev) => [
                  ...prev,
                  { id: createId('mob'), splitCode: '', category: '', details: '' },
                ])
              }
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('addItemRow')}</span>
            </button>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-start border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                  {protocolType === 'split_template' && (
                    <th className="py-2 px-3 text-center w-24">{t('splitCodeCol')}</th>
                  )}
                  <th className="py-2 px-3 text-start min-w-[200px]">{t('exerciseCol')}</th>
                  <th className="py-2 px-3 text-start min-w-[320px]">{t('protocolDetailsCol')}</th>
                  <th className="py-2 px-2 w-10" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {items.map((item) => (
                  <tr key={item.id} className="align-top">
                    {protocolType === 'split_template' && (
                      <td className="p-2">
                        <input
                          type="text"
                          maxLength={16}
                          value={item.splitCode}
                          onChange={(e) =>
                            setItems((prev) =>
                              prev.map((x) =>
                                x.id === item.id ? { ...x, splitCode: e.target.value } : x
                              )
                            )
                          }
                          placeholder="A"
                          className="w-full px-2 py-1.5 rounded border border-slate-200 text-center font-mono text-xs font-semibold text-slate-900"
                        />
                      </td>
                    )}
                    <td className="p-2">
                      <input
                        type="text"
                        maxLength={120}
                        value={item.category}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((x) =>
                              x.id === item.id ? { ...x, category: e.target.value } : x
                            )
                          )
                        }
                        className="w-full px-2 py-1.5 rounded border border-slate-200 text-xs font-medium text-slate-900"
                      />
                    </td>
                    <td className="p-2">
                      <textarea
                        rows={Math.min(4, Math.max(2, item.details.split('\n').length))}
                        maxLength={800}
                        value={item.details}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((x) =>
                              x.id === item.id ? { ...x, details: e.target.value } : x
                            )
                          )
                        }
                        className="w-full px-2 py-1.5 rounded border border-slate-200 text-xs text-slate-800"
                      />
                    </td>
                    <td className="p-2 text-center">
                      <button
                        type="button"
                        onClick={() =>
                          setItems((prev) =>
                            prev.length > 1 ? prev.filter((x) => x.id !== item.id) : prev
                          )
                        }
                        className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                        aria-label="Remove row"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            {t('mobilityNotesLabel')}
          </label>
          <textarea
            rows={2}
            maxLength={1500}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900"
          />
        </div>

        <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200">
          <button
            type="button"
            onClick={() => setEditorOpen(false)}
            className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            {t('cancel')}
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            <span>{saving ? t('saving') : t('saveProtocolBtn')}</span>
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className="space-y-5">
      {isCoach && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {mobilityProtocols.length > 1 ? (
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
              {mobilityProtocols.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onSelectProtocolId(p.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    activeProtocol?.id === p.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {p.title}
                </button>
              ))}
            </div>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => openNewEditor('mobility')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('newMobilityBtn')}</span>
            </button>
            <button
              type="button"
              onClick={() => openNewEditor('split_template')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('newSplitTemplateBtn')}</span>
            </button>
          </div>
        </div>
      )}

      {!isCoach && mobilityProtocols.length > 1 && (
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto w-fit max-w-full">
          {mobilityProtocols.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onSelectProtocolId(p.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                activeProtocol?.id === p.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {p.title}
            </button>
          ))}
        </div>
      )}

      {!activeProtocol ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <StretchHorizontal className="w-8 h-8 text-slate-400 mx-auto mb-3" />
          <h3 className="font-display text-base font-semibold text-slate-900">
            {t('noMobilityTitle')}
          </h3>
          <p className="text-xs text-slate-500 mt-1 max-w-lg mx-auto leading-relaxed">
            {isCoach ? t('noMobilityDescCoach') : t('noMobilityDescAthlete')}
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-6 border-b border-slate-200 flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-xl font-semibold text-slate-900">
                {activeProtocol.title}
              </h2>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className="font-medium text-blue-600">
                  {activeProtocol.protocolType === 'split_template'
                    ? t('protocolTypeSplit')
                    : t('protocolTypeMobility')}
                </span>
                <span aria-hidden="true">·</span>
                <span>{getTargetLabel(activeProtocol.targetAthleteId)}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {activeProtocol.items.length} {t('rowsCountWord')}
                </span>
              </div>
              {activeProtocol.notes && (
                <p className="text-sm text-slate-600 mt-3 max-w-3xl">{activeProtocol.notes}</p>
              )}
            </div>

            {isCoach && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openEditEditor(activeProtocol)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>{t('editProtocolBtn')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete(activeProtocol.id)}
                  className="p-2 rounded-lg border border-slate-200 text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                  aria-label="Delete protocol"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {activeProtocol.protocolType === 'split_template' &&
            activeProtocol.weeklySplitMap.some(Boolean) && (
              <div className="px-6 py-4 bg-slate-50/70 border-b border-slate-200">
                <div className="text-xs font-semibold text-slate-700 mb-2">
                  {t('weeklySplitMapLabel')}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-7 gap-2">
                  {Array.from({ length: 7 }, (_, idx) => (
                    <div
                      key={idx}
                      className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-center"
                    >
                      <div className="text-[11px] text-slate-500">{tCalendarDayName(idx)}</div>
                      <div className="mt-0.5 text-xs font-semibold font-mono text-slate-900">
                        {activeProtocol.weeklySplitMap[idx] || '—'}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

          <div className="overflow-x-auto">
            <table className="w-full text-start border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                  {activeProtocol.protocolType === 'split_template' && (
                    <th className="py-3 px-4 text-center w-20">{t('splitCodeCol')}</th>
                  )}
                  <th className="py-3 px-4 text-start min-w-[200px]">{t('exerciseCol')}</th>
                  <th className="py-3 px-4 text-start min-w-[320px]">{t('protocolDetailsCol')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {activeProtocol.items.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70 align-top">
                    {activeProtocol.protocolType === 'split_template' && (
                      <td className="py-3.5 px-4 text-center font-mono font-semibold text-blue-700">
                        {item.splitCode || '—'}
                      </td>
                    )}
                    <td className="py-3.5 px-4 font-semibold text-slate-900">{item.category}</td>
                    <td className="py-3.5 px-4 text-slate-700 whitespace-pre-line leading-relaxed">
                      {item.details || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
