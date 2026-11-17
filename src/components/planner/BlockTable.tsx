import { Plus, Trash2 } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { MAX_BLOCK_WEEKS, groupRowsByCategory, newRow, resizeBlockWeeks, type BlockDraft } from '../../planner/blockEdit';
import type { BlockRow } from '../../planner/types';
import type { SessionType } from '../../types/climbing';
import { SESSION_TYPES } from '../../utils/climbing';

interface BlockTableProps {
  block: BlockDraft;
  /** Column index (0-based) to highlight as the viewed week, or null. */
  currentWeek: number | null;
  onChange: (next: BlockDraft) => void;
}

const inputCls =
  'w-full bg-transparent border border-transparent hover:border-slate-200 focus:border-blue-500 focus:bg-white rounded px-1.5 py-1 text-xs text-slate-900 outline-none';

export function BlockTable({ block, currentWeek, onChange }: BlockTableProps) {
  const { t, tSessionType } = useLanguage();
  const groups = groupRowsByCategory(block.rows);

  const patchRow = (id: string, patch: Partial<BlockRow>) =>
    onChange({ ...block, rows: block.rows.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  const patchArr = (row: BlockRow, key: 'targets' | 'timesPerWeek', i: number, value: string | number) => {
    const arr = [...row[key]] as Array<string | number>;
    arr[i] = value;
    patchRow(row.id, { [key]: arr } as Partial<BlockRow>);
  };
  const renameCategory = (rows: BlockRow[], category: string) => {
    const ids = new Set(rows.map((r) => r.id));
    onChange({ ...block, rows: block.rows.map((r) => (ids.has(r.id) ? { ...r, category } : r)) });
  };
  const addRow = (category = '', sessionType: SessionType = SESSION_TYPES[0]) =>
    onChange({ ...block, rows: [...block.rows, { ...newRow(block.weekCount, sessionType), category }] });

  const lastRow = block.rows[block.rows.length - 1];
  const hlCell = (i: number) => (i === currentWeek ? 'bg-blue-50' : '');

  return (
    <div className="bg-white border border-slate-200 rounded-lg shadow-sm">
      <div className="p-4 border-b border-slate-200 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs font-medium text-slate-600 grow min-w-48">
          {t('plannerBlockTitle')}
          <input
            className="border border-slate-300 rounded px-2 py-1.5 text-sm text-slate-900"
            value={block.title}
            maxLength={120}
            onChange={(e) => onChange({ ...block, title: e.target.value })}
          />
        </label>
        <div className="flex flex-col gap-1 text-xs font-medium text-slate-600">
          {t('plannerWeeks')}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={block.weekCount <= 1}
              onClick={() => onChange(resizeBlockWeeks(block, block.weekCount - 1))}
              className="px-2 py-1.5 border border-slate-300 rounded text-xs hover:bg-slate-50 disabled:opacity-40"
            >
              {t('plannerRemoveWeek')}
            </button>
            <span className="tabular-nums text-sm text-slate-900 px-1">{block.weekCount}</span>
            <button
              type="button"
              disabled={block.weekCount >= MAX_BLOCK_WEEKS}
              onClick={() => onChange(resizeBlockWeeks(block, block.weekCount + 1))}
              className="px-2 py-1.5 border border-slate-300 rounded text-xs hover:bg-slate-50 disabled:opacity-40"
            >
              {t('plannerAddWeek')}
            </button>
          </div>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="bg-slate-50 text-slate-600">
              <th className="text-start font-medium px-3 py-2 min-w-40">{t('plannerExercise')}</th>
              <th className="text-start font-medium px-3 py-2 min-w-28">{t('plannerGroup')}</th>
              <th className="text-start font-medium px-3 py-2 min-w-36">{t('plannerSessionType')}</th>
              {block.weekLabels.map((label, i) => (
                <th key={i} className={`text-start font-medium px-2 py-2 min-w-36 ${hlCell(i)}`}>
                  <input
                    aria-label={t('plannerWeekLabel')}
                    className={`${inputCls} font-semibold`}
                    value={label}
                    maxLength={60}
                    onChange={(e) =>
                      onChange({ ...block, weekLabels: block.weekLabels.map((l, j) => (j === i ? e.target.value : l)) })
                    }
                  />
                </th>
              ))}
              <th className="w-8" />
            </tr>
          </thead>
          {groups.map((g) => (
            <tbody key={g.rows[0].id} className="border-t border-slate-200">
              <tr className="bg-slate-50/60">
                <td colSpan={block.weekCount + 4} className="px-3 py-1.5">
                  <div className="flex items-center gap-2">
                    <input
                      aria-label={t('plannerCategory')}
                      placeholder={t('plannerCategory')}
                      className={`${inputCls} font-semibold max-w-60`}
                      value={g.category}
                      maxLength={60}
                      onChange={(e) => renameCategory(g.rows, e.target.value)}
                    />
                    <button
                      type="button"
                      onClick={() => addRow(g.category, g.rows[g.rows.length - 1].sessionType)}
                      className="text-xs text-blue-600 hover:text-blue-800 inline-flex items-center gap-1"
                    >
                      <Plus className="w-3 h-3" />
                      {t('plannerAddRow')}
                    </button>
                  </div>
                </td>
              </tr>
              {g.rows.map((r) => (
                <tr key={r.id} className="border-t border-slate-100 align-top">
                  <td className="px-2 py-1">
                    <input aria-label={t('plannerExercise')} className={inputCls} value={r.exercise} maxLength={120}
                      onChange={(e) => patchRow(r.id, { exercise: e.target.value })} />
                  </td>
                  <td className="px-2 py-1">
                    <input aria-label={t('plannerGroup')} className={inputCls} value={r.group} maxLength={60}
                      onChange={(e) => patchRow(r.id, { group: e.target.value })} />
                  </td>
                  <td className="px-2 py-1">
                    <select aria-label={t('plannerSessionType')} className={inputCls} value={r.sessionType}
                      onChange={(e) => patchRow(r.id, { sessionType: e.target.value as SessionType })}>
                      {SESSION_TYPES.map((s) => (
                        <option key={s} value={s}>{tSessionType(s)}</option>
                      ))}
                    </select>
                  </td>
                  {r.targets.map((target, i) => (
                    <td key={i} className={`px-2 py-1 ${hlCell(i)}`}>
                      <div className="flex items-center gap-1">
                        <input aria-label={t('plannerTarget')} className={inputCls} value={target} maxLength={80}
                          onChange={(e) => patchArr(r, 'targets', i, e.target.value)} />
                        <input
                          aria-label={t('plannerTimes')}
                          title={t('plannerTimes')}
                          type="number"
                          min={0}
                          max={14}
                          className="w-11 shrink-0 border border-slate-200 rounded px-1 py-1 text-xs text-center tabular-nums"
                          value={r.timesPerWeek[i] ?? 0}
                          onChange={(e) => patchArr(r, 'timesPerWeek', i, Math.max(0, Math.min(14, Number(e.target.value) || 0)))}
                        />
                      </div>
                    </td>
                  ))}
                  <td className="px-1 py-1 text-center">
                    <button
                      type="button"
                      aria-label={t('plannerRemoveRow')}
                      title={t('plannerRemoveRow')}
                      onClick={() => onChange({ ...block, rows: block.rows.filter((x) => x.id !== r.id) })}
                      className="p-1 text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>

      <div className="p-3 border-t border-slate-200">
        <button
          type="button"
          onClick={() => addRow('', lastRow?.sessionType)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:text-blue-800"
        >
          <Plus className="w-3.5 h-3.5" />
          {t('plannerAddRow')}
        </button>
      </div>
    </div>
  );
}
