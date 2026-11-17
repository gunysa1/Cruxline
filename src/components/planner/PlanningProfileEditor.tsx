import { useId, useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import {
  addRule, addSlot, hasRule, MAX_GROUP_LEN, MAX_RULES, MAX_SLOTS, MAX_TEXT_LEN, normalizePlanning, planningIssues,
  removeRule, removeSlot, toggleRule, updateRule, updateSlot, type RuleType,
} from '../../planner/planningEdit';
import { savePlanning } from '../../planner/plannerService';
import type { AthletePlanning, PlannerBlock } from '../../planner/types';
import { Dialog, btn, field, primaryBtn } from './plannerUi';

interface Props {
  teamId: string;
  coachId: string;
  athleteName: string;
  /** Starting point: the stored doc or the default profile. */
  initial: AthletePlanning;
  /** Latest stored doc; its googleCalendarId is preserved on save (calendar sync owns it). */
  live: AthletePlanning | null;
  block: PlannerBlock | null;
  onClose: () => void;
}

const lbl = 'block text-xs font-medium text-slate-600 space-y-1';

export function PlanningProfileEditor({ teamId, coachId, athleteName, initial, live, block, onClose }: Props) {
  const { t, tCalendarDayName } = useLanguage();
  const [p, setP] = useState<AthletePlanning>(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const listId = useId();

  const groups = useMemo(() => [...new Set((block?.rows ?? []).map((r) => r.group.trim()).filter(Boolean))], [block]);
  const issues = planningIssues(p);
  const issueText = { slotEndBeforeStart: t('plannerPlanEndBeforeStart'), slotEndWithoutStart: t('plannerPlanEndWithoutStart'), ruleIncomplete: t('plannerPlanRuleIncomplete') };

  const save = async () => {
    if (issues.length) return;
    setSaving(true);
    setError('');
    try {
      const out = normalizePlanning({ ...p, teamId, coachId, googleCalendarId: live?.googleCalendarId ?? p.googleCalendarId });
      await savePlanning(teamId, coachId, out);
      onClose();
    } catch (err) {
      console.error(err);
      setError(t('plannerSaveFailed'));
      setSaving(false);
    }
  };

  const num = (v: string) => (v === '' ? 0 : Number(v));
  const toggles: { type: RuleType; label: ReturnType<typeof t> }[] = [
    { type: 'maxConsecutive', label: t('plannerRuleMaxConsecutive') },
    { type: 'taperBeforeCompetition', label: t('plannerRuleTaper') },
  ];

  return (
    <Dialog title={`${t('plannerPlanningProfile')} · ${athleteName}`} onClose={onClose} wide>
      <datalist id={listId}>{groups.map((g) => <option key={g} value={g} />)}</datalist>

      <section className="space-y-2">
        <h3 className="text-xs font-semibold text-slate-700">{t('plannerPlanSlots')}</h3>
        {p.slots.length === 0 && <div className="text-xs text-slate-500">{t('plannerPlanNoSlots')}</div>}
        {p.slots.map((s, i) => (
          <div key={i} className="grid grid-cols-2 sm:grid-cols-6 gap-2 items-end border border-slate-200 rounded-md p-2">
            <label className={lbl}>
              {t('plannerPlanDay')}
              <select className={field} value={s.dayIndex} onChange={(e) => setP(updateSlot(p, i, { dayIndex: Number(e.target.value) }))}>
                {[0, 1, 2, 3, 4, 5, 6].map((d) => <option key={d} value={d}>{tCalendarDayName(d)}</option>)}
              </select>
            </label>
            <label className={lbl}>
              {t('plannerPlanStart')}
              <input type="time" className={field} value={s.startTime} onChange={(e) => setP(updateSlot(p, i, { startTime: e.target.value }))} />
            </label>
            <label className={lbl}>
              {t('plannerPlanEnd')}
              <input type="time" className={field} value={s.endTime} onChange={(e) => setP(updateSlot(p, i, { endTime: e.target.value }))} />
            </label>
            <label className={lbl}>
              {t('plannerPlanPlace')}
              <input className={field} maxLength={MAX_TEXT_LEN} value={s.place} onChange={(e) => setP(updateSlot(p, i, { place: e.target.value }))} />
            </label>
            <label className={lbl}>
              {t('plannerPlanLabel')}
              <input className={field} maxLength={MAX_TEXT_LEN} value={s.label} onChange={(e) => setP(updateSlot(p, i, { label: e.target.value }))} />
            </label>
            <button type="button" className={`${btn} text-red-600 justify-self-start`} aria-label={t('plannerPlanRemove')} title={t('plannerPlanRemove')} onClick={() => setP(removeSlot(p, i))}>
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
        <button type="button" className={btn} disabled={p.slots.length >= MAX_SLOTS} onClick={() => setP(addSlot(p))}>
          <Plus className="w-3.5 h-3.5" />
          {t('plannerPlanAddSlot')}
        </button>
      </section>

      <section className="space-y-2">
        <h3 className="text-xs font-semibold text-slate-700">{t('plannerPlanRules')}</h3>
        <label className={lbl}>
          {t('plannerPlanMaxGroups')}
          <input
            type="number" min={1} max={10} className={`${field} !w-24`} value={p.maxGroupsPerSession}
            onChange={(e) => setP({ ...p, maxGroupsPerSession: num(e.target.value) })}
          />
        </label>

        {toggles.map(({ type, label }) => {
          const idx = p.rules.findIndex((r) => r.type === type);
          const rule = p.rules[idx];
          return (
            <div key={type} className="flex flex-wrap items-center gap-2 text-sm text-slate-800">
              <label className="inline-flex items-center gap-2">
                <input type="checkbox" checked={hasRule(p, type)} onChange={() => setP(toggleRule(p, type))} />
                {label}
              </label>
              {rule && (rule.type === 'maxConsecutive' || rule.type === 'taperBeforeCompetition') && (
                <input
                  type="number" min={1} max={rule.type === 'maxConsecutive' ? 7 : 14} aria-label={t('plannerPlanDays')}
                  className={`${field} !w-20`} value={rule.days}
                  onChange={(e) => setP(updateRule(p, idx, { ...rule, days: num(e.target.value) }))}
                />
              )}
              <span className="text-xs text-slate-500">{t('plannerPlanDays')}</span>
            </div>
          );
        })}

        {p.rules.map((r, i) =>
          r.type === 'notDayAfter' || r.type === 'beforeRest' ? (
            <div key={i} className="flex flex-wrap items-end gap-2 border border-slate-200 rounded-md p-2">
              <span className="text-xs font-medium text-slate-700 self-center">
                {r.type === 'notDayAfter' ? t('plannerRuleNotDayAfter') : t('plannerRuleBeforeRest')}
              </span>
              <label className={lbl}>
                {t('plannerGroup')}
                <input list={listId} className={field} maxLength={MAX_GROUP_LEN} value={r.group} onChange={(e) => setP(updateRule(p, i, { ...r, group: e.target.value }))} />
              </label>
              {r.type === 'notDayAfter' && (
                <label className={lbl}>
                  {t('plannerPlanAfterGroup')}
                  <input list={listId} className={field} maxLength={MAX_GROUP_LEN} value={r.afterGroup} onChange={(e) => setP(updateRule(p, i, { ...r, afterGroup: e.target.value }))} />
                </label>
              )}
              <button type="button" className={`${btn} text-red-600`} aria-label={t('plannerPlanRemove')} title={t('plannerPlanRemove')} onClick={() => setP(removeRule(p, i))}>
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : null,
        )}
        <div className="flex flex-wrap gap-2">
          <button type="button" className={btn} disabled={p.rules.length >= MAX_RULES} onClick={() => setP(addRule(p, 'notDayAfter'))}>
            <Plus className="w-3.5 h-3.5" />
            {t('plannerRuleNotDayAfter')}
          </button>
          <button type="button" className={btn} disabled={p.rules.length >= MAX_RULES} onClick={() => setP(addRule(p, 'beforeRest'))}>
            <Plus className="w-3.5 h-3.5" />
            {t('plannerRuleBeforeRest')}
          </button>
        </div>
      </section>

      {issues.length > 0 && (
        <ul className="text-xs text-red-600 list-disc ps-4" role="alert">
          {issues.map((k) => <li key={k}>{issueText[k]}</li>)}
        </ul>
      )}
      {error && <div className="text-xs text-red-600" role="alert">{error}</div>}
      <div className="flex justify-end gap-2">
        <button type="button" className={btn} onClick={onClose}>{t('plannerCancel')}</button>
        <button type="button" className={primaryBtn} disabled={saving || issues.length > 0} onClick={save}>
          {saving ? t('plannerSaving') : t('plannerSave')}
        </button>
      </div>
    </Dialog>
  );
}
