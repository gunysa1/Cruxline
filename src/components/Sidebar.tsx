import React from 'react';
import {
  Activity,
  BarChart3,
  CalendarDays,
  CalendarRange,
  ClipboardList,
  Dumbbell,
  LogOut,
  Users,
  X,
} from 'lucide-react';
import { Logo } from './Logo';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { updateTeamSettings } from '../firebase/firestoreService';
import type { GradeScale } from '../types/climbing';

export type NavSection =
  | 'overview'
  | 'progress'
  | 'athletes'
  | 'sessions'
  | 'benchmarks'
  | 'plans'
  | 'planner';

interface SidebarProps {
  activeSection: NavSection;
  onNavigate: (section: NavSection) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  activeSection,
  onNavigate,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const { userAccount, team, displayScale, setDisplayScale, signOut } = useAuth();
  const { lang, setLang, t } = useLanguage();
  const isCoach = userAccount?.role === 'coach';

  const navItems: Array<{ id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }> =
    isCoach
      ? [
          { id: 'overview', label: t('navOverview'), icon: Activity },
          { id: 'progress', label: t('navProgressCoach'), icon: BarChart3 },
          { id: 'athletes', label: t('navAthletes'), icon: Users },
          { id: 'sessions', label: t('navSessions'), icon: ClipboardList },
          { id: 'benchmarks', label: t('navBenchmarks'), icon: Dumbbell },
          { id: 'planner', label: t('navPlanner'), icon: CalendarDays },
          { id: 'plans', label: t('navPlansCoach'), icon: CalendarRange },
        ]
      : [
          { id: 'planner', label: t('athWeekTitle'), icon: CalendarDays },
          { id: 'plans', label: t('navPlansAthlete'), icon: CalendarRange },
          { id: 'progress', label: t('navProgressAthlete'), icon: BarChart3 },
          { id: 'sessions', label: t('navSessions'), icon: ClipboardList },
          { id: 'benchmarks', label: t('navBenchmarks'), icon: Dumbbell },
        ];

  const handleScaleChange = async (nextScale: GradeScale) => {
    setDisplayScale(nextScale);
    if (isCoach && team) {
      try {
        await updateTeamSettings(team.id, { defaultGradeScale: nextScale });
      } catch (err) {
        console.error(err);
      }
    }
  };

  const content = (
    <div className="flex flex-col h-full bg-white border-e border-slate-200 w-64">
      <div className="h-16 px-6 flex items-center justify-between border-b border-slate-200 shrink-0">
        <div className="flex items-center gap-2.5">
          <Logo className="w-7 h-7 shrink-0" />
          <span className="font-display text-lg font-semibold tracking-tight text-slate-900 whitespace-nowrap">
            {t('brand')}
          </span>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="px-4 py-4 border-b border-slate-100">
        <div className="text-xs font-medium text-slate-500 truncate">
          {team?.name || t('defaultSquadName')}
        </div>
        <div className="text-xs text-slate-400 mt-0.5 truncate">
          {isCoach ? t('headCoachPortal') : t('athleteTrainingPortal')}
        </div>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onNavigate(item.id);
                onCloseMobile();
              }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-blue-400' : 'text-slate-400'}`} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-200 space-y-3 shrink-0">
        <div>
          <div className="text-xs font-medium text-slate-500 mb-1.5">{t('languageLabel')}</div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setLang('en')}
              className={`flex-1 py-1.5 px-2 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                lang === 'en'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => setLang('he')}
              className={`flex-1 py-1.5 px-2 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                lang === 'he'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              עברית
            </button>
          </div>
        </div>

        <div>
          <div className="text-xs font-medium text-slate-500 mb-1.5">{t('gradeScale')}</div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => void handleScaleChange('v_scale')}
              className={`flex-1 py-1.5 px-2 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                displayScale === 'v_scale'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              V-Scale
            </button>
            <button
              type="button"
              onClick={() => void handleScaleChange('font')}
              className={`flex-1 py-1.5 px-2 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                displayScale === 'font'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Font
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900 truncate">
              {userAccount?.displayName || 'User'}
            </div>
            <div className="text-xs text-slate-500">
              {isCoach ? t('headCoachPortal') : t('athleteTrainingPortal')}
            </div>
          </div>
          <button
            type="button"
            onClick={signOut}
            title={t('signOut')}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
            aria-label={t('signOut')}
          >
            <LogOut className="w-4 h-4 rtl:rotate-180" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0">{content}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-50 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
