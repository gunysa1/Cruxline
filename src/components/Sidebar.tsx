import React from 'react';
import {
  Activity,
  BarChart3,
  CalendarRange,
  ClipboardList,
  Dumbbell,
  LogOut,
  Mountain,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { updateTeamSettings } from '../firebase/firestoreService';
import type { GradeScale } from '../types/climbing';

export type NavSection =
  | 'overview'
  | 'progress'
  | 'athletes'
  | 'sessions'
  | 'benchmarks'
  | 'plans';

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
  const isCoach = userAccount?.role === 'coach';

  const navItems: Array<{ id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }> =
    isCoach
      ? [
          { id: 'overview', label: 'Squad Overview', icon: Activity },
          { id: 'progress', label: 'Progress Dashboard', icon: BarChart3 },
          { id: 'athletes', label: 'Athletes', icon: Users },
          { id: 'sessions', label: 'Session Logs', icon: ClipboardList },
          { id: 'benchmarks', label: 'Benchmarks', icon: Dumbbell },
          { id: 'plans', label: 'Training Plans', icon: CalendarRange },
        ]
      : [
          { id: 'plans', label: 'My Training', icon: CalendarRange },
          { id: 'progress', label: 'My Progress', icon: BarChart3 },
          { id: 'sessions', label: 'Session Logs', icon: ClipboardList },
          { id: 'benchmarks', label: 'Benchmarks', icon: Dumbbell },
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
    <div className="flex flex-col h-full bg-white border-r border-slate-200 w-64">
      <div className="h-16 px-6 flex items-center justify-between border-b border-slate-200 shrink-0">
        <div className="flex items-center gap-2.5">
          <Mountain className="w-5 h-5 text-blue-600 shrink-0" />
          <span className="font-display text-lg font-semibold tracking-tight text-slate-900 whitespace-nowrap">
            Cruxline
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
          {team?.name || 'Climbing Squad'}
        </div>
        <div className="text-xs text-slate-400 mt-0.5 truncate">
          {isCoach ? 'Head Coach Portal' : 'Athlete Training Portal'}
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
          <div className="text-xs font-medium text-slate-500 mb-1.5">Grade Scale</div>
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
            <div className="text-xs text-slate-500 capitalize">
              {userAccount?.role || 'member'}
            </div>
          </div>
          <button
            type="button"
            onClick={signOut}
            title="Sign out"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
            aria-label="Sign out"
          >
            <LogOut className="w-4 h-4" />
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
