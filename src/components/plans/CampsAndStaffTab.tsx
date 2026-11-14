import React, { useMemo, useState } from 'react';
import { Calendar, Check, Flag, Plus, ShieldCheck, Trash2, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import {
  deleteSeasonMilestone,
  deleteSupportStaffMember,
  saveSeasonMilestone,
  saveSupportStaffMember,
} from '../../firebase/firestoreService';
import type { SeasonPhaseTag, StaffRoleCategory } from '../../types/climbing';
import { todayIso } from '../../utils/climbing';

interface CampsAndStaffTabProps {
  onOpenCalendarWeek: (calendarId: string) => void;
  onCreateCampWeek: () => void;
}

const SEASON_PHASES: SeasonPhaseTag[] = [
  'competition',
  'base_strength',
  'max_strength',
  'power',
  'base_endurance',
  'route_endurance',
  'high_intensity_interval',
  'treatment',
  'deload',
];

const STAFF_ROLES: StaffRoleCategory[] = [
  'medical',
  'nutrition',
  'wada',
  'delegation',
  'coaching',
  'other',
];

export function CampsAndStaffTab({
  onOpenCalendarWeek,
  onCreateCampWeek,
}: CampsAndStaffTabProps) {
  const { user, userAccount, team, athletes, weeklyCalendars, seasonMilestones, staffContacts } =
    useAuth();
  const { t, tStaffRole, tSeasonPhase, formatDate } = useLanguage();
  const isCoach = userAccount?.role === 'coach';

  const campCalendars = useMemo(
    () => weeklyCalendars.filter((c) => c.isCampMode),
    [weeklyCalendars]
  );

  // Milestone form
  const [milestoneFormOpen, setMilestoneFormOpen] = useState(false);
  const [msTitle, setMsTitle] = useState('');
  const [msDate, setMsDate] = useState(todayIso());
  const [msPhase, setMsPhase] = useState<SeasonPhaseTag>('competition');
  const [msCategory, setMsCategory] = useState('');
  const [msNotes, setMsNotes] = useState('');
  const [savingMs, setSavingMs] = useState(false);

  // Staff form
  const [staffFormOpen, setStaffFormOpen] = useState(false);
  const [stName, setStName] = useState('');
  const [stCategory, setStCategory] = useState<StaffRoleCategory>('medical');
  const [stRoleLabel, setStRoleLabel] = useState('');
  const [stContact, setStContact] = useState('');
  const [stNotes, setStNotes] = useState('');
  const [savingSt, setSavingSt] = useState(false);

  const squadAssignedUids = useMemo(
    () => athletes.map((a) => a.linkedUid).filter(Boolean),
    [athletes]
  );

  const handleSaveMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !team) return;
    setSavingMs(true);
    try {
      await saveSeasonMilestone({
        teamId: team.id,
        coachId: user.uid,
        assignedUids: squadAssignedUids,
        title: msTitle,
        date: msDate,
        phaseTag: msPhase,
        category: msCategory,
        notes: msNotes,
      });
      setMsTitle('');
      setMsCategory('');
      setMsNotes('');
      setMilestoneFormOpen(false);
    } finally {
      setSavingMs(false);
    }
  };

  const handleSaveStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !team) return;
    setSavingSt(true);
    try {
      await saveSupportStaffMember({
        teamId: team.id,
        coachId: user.uid,
        assignedUids: squadAssignedUids,
        name: stName,
        roleCategory: stCategory,
        roleLabel: stRoleLabel || tStaffRole(stCategory),
        contactInfo: stContact,
        notes: stNotes,
      });
      setStName('');
      setStRoleLabel('');
      setStContact('');
      setStNotes('');
      setStaffFormOpen(false);
    } finally {
      setSavingSt(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. Training Camps (AM/PM dual session weeks) */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-6 border-b border-slate-200 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              {t('campsSectionTitle')}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">{t('campsSectionDesc')}</p>
          </div>
          {isCoach && (
            <button
              type="button"
              onClick={onCreateCampWeek}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('newCampWeekBtn')}</span>
            </button>
          )}
        </div>

        {campCalendars.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">{t('noCampWeeksMsg')}</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {campCalendars.map((camp) => {
              const targetName =
                camp.targetAthleteId === 'all'
                  ? t('wholeSquad')
                  : athletes.find((a) => a.id === camp.targetAthleteId)?.name || t('colAthlete');
              return (
                <div
                  key={camp.id}
                  onClick={() => onOpenCalendarWeek(camp.id)}
                  className="px-6 py-4 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50 cursor-pointer"
                >
                  <div>
                    <div className="text-sm font-semibold text-slate-900">{camp.title}</div>
                    <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-2">
                      <span>{targetName}</span>
                      <span aria-hidden="true">·</span>
                      <span dir="ltr" className="font-mono tabular-nums">
                        {formatDate(camp.startDate)} – {formatDate(camp.endDate)}
                      </span>
                    </div>
                  </div>
                  <div className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>{t('tabWeeklyCalendar')}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 2. Season Milestones & Periodization */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-6 border-b border-slate-200 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              {t('seasonSectionTitle')}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">{t('seasonSectionDesc')}</p>
          </div>
          {isCoach && (
            <button
              type="button"
              onClick={() => setMilestoneFormOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('addMilestoneBtn')}</span>
            </button>
          )}
        </div>

        {milestoneFormOpen && isCoach && (
          <form
            onSubmit={handleSaveMilestone}
            className="p-6 bg-slate-50/70 border-b border-slate-200 space-y-4"
          >
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('milestoneTitleLabel')}
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={msTitle}
                  onChange={(e) => setMsTitle(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('milestoneDateLabel')}
                </label>
                <input
                  type="date"
                  required
                  value={msDate}
                  onChange={(e) => setMsDate(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-mono text-xs text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('milestonePhaseLabel')}
                </label>
                <select
                  value={msPhase}
                  onChange={(e) => setMsPhase(e.target.value as SeasonPhaseTag)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-900"
                >
                  {SEASON_PHASES.map((p) => (
                    <option key={p} value={p}>
                      {tSeasonPhase(p)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('milestoneCategoryLabel')}
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={msCategory}
                  onChange={(e) => setMsCategory(e.target.value)}
                  placeholder="WC / Youth / Lead"
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-900"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t('milestoneNotesLabel')}
              </label>
              <input
                type="text"
                maxLength={800}
                value={msNotes}
                onChange={(e) => setMsNotes(e.target.value)}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-900"
              />
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setMilestoneFormOpen(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-600 cursor-pointer"
              >
                <X className="w-3.5 h-3.5 inline me-1" />
                {t('cancel')}
              </button>
              <button
                type="submit"
                disabled={savingMs}
                className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{savingMs ? t('saving') : t('saveMilestoneBtn')}</span>
              </button>
            </div>
          </form>
        )}

        {seasonMilestones.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">{t('noMilestonesMsg')}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-start border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                  <th className="py-2.5 px-4 text-start">{t('colDate')}</th>
                  <th className="py-2.5 px-3 text-start">{t('milestoneTitleLabel')}</th>
                  <th className="py-2.5 px-3 text-start">{t('milestonePhaseLabel')}</th>
                  <th className="py-2.5 px-3 text-start">{t('milestoneCategoryLabel')}</th>
                  <th className="py-2.5 px-4 text-start">{t('colNotes')}</th>
                  {isCoach && <th className="py-2.5 px-3 w-10" />}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {seasonMilestones.map((ms) => (
                  <tr key={ms.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap tabular-nums">
                      {formatDate(ms.date)}
                    </td>
                    <td className="py-3 px-3 font-semibold text-slate-900">
                      <span className="inline-flex items-center gap-1.5">
                        <Flag className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                        <span>{ms.title}</span>
                      </span>
                    </td>
                    <td className="py-3 px-3 font-medium text-blue-700 whitespace-nowrap">
                      {tSeasonPhase(ms.phaseTag)}
                    </td>
                    <td className="py-3 px-3 text-slate-600">{ms.category || '—'}</td>
                    <td className="py-3 px-4 text-slate-600">{ms.notes || '—'}</td>
                    {isCoach && (
                      <td className="py-3 px-3 text-center">
                        <button
                          type="button"
                          onClick={() => team && void deleteSeasonMilestone(team.id, ms.id)}
                          className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                          aria-label="Delete milestone"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 3. Team Support Staff Directory */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-6 border-b border-slate-200 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              {t('staffSectionTitle')}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">{t('staffSectionDesc')}</p>
          </div>
          {isCoach && (
            <button
              type="button"
              onClick={() => setStaffFormOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('addStaffBtn')}</span>
            </button>
          )}
        </div>

        {staffFormOpen && isCoach && (
          <form
            onSubmit={handleSaveStaff}
            className="p-6 bg-slate-50/70 border-b border-slate-200 space-y-4"
          >
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('staffNameLabel')}
                </label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={stName}
                  onChange={(e) => setStName(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('staffRoleCategoryLabel')}
                </label>
                <select
                  value={stCategory}
                  onChange={(e) => setStCategory(e.target.value as StaffRoleCategory)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-900"
                >
                  {STAFF_ROLES.map((rc) => (
                    <option key={rc} value={rc}>
                      {tStaffRole(rc)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('staffRoleTitleLabel')}
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={stRoleLabel}
                  onChange={(e) => setStRoleLabel(e.target.value)}
                  placeholder={tStaffRole(stCategory)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('staffContactLabel')}
                </label>
                <input
                  type="text"
                  maxLength={160}
                  value={stContact}
                  onChange={(e) => setStContact(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-900"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t('staffNotesLabel')}
              </label>
              <input
                type="text"
                maxLength={600}
                value={stNotes}
                onChange={(e) => setStNotes(e.target.value)}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-900"
              />
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setStaffFormOpen(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-600 cursor-pointer"
              >
                {t('cancel')}
              </button>
              <button
                type="submit"
                disabled={savingSt}
                className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{savingSt ? t('saving') : t('saveStaffBtn')}</span>
              </button>
            </div>
          </form>
        )}

        {staffContacts.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">{t('noStaffMsg')}</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {staffContacts.map((st) => (
              <div
                key={st.id}
                className="px-6 py-4 flex flex-wrap items-start justify-between gap-4 hover:bg-slate-50/70"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0" />
                    <span className="text-sm font-semibold text-slate-900">{st.name}</span>
                    <span className="text-xs text-slate-400">·</span>
                    <span className="text-xs font-medium text-slate-700">{st.roleLabel}</span>
                    <span className="text-xs text-slate-400">·</span>
                    <span className="text-xs text-slate-500">{tStaffRole(st.roleCategory)}</span>
                  </div>
                  {(st.contactInfo || st.notes) && (
                    <div className="text-xs text-slate-600 ps-6">
                      {[st.contactInfo, st.notes].filter(Boolean).join(' · ')}
                    </div>
                  )}
                </div>

                {isCoach && (
                  <button
                    type="button"
                    onClick={() => team && void deleteSupportStaffMember(team.id, st.id)}
                    className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                    aria-label="Remove staff contact"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
