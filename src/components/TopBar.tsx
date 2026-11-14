import React from 'react';
import { Menu, Plus, UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';

interface TopBarProps {
  breadcrumbs: string[];
  onOpenMobileMenu: () => void;
  onOpenLogSession: () => void;
  onOpenAddAthlete?: () => void;
}

export function TopBar({
  breadcrumbs,
  onOpenMobileMenu,
  onOpenLogSession,
  onOpenAddAthlete,
}: TopBarProps) {
  const { userAccount } = useAuth();
  const { t } = useLanguage();
  const isCoach = userAccount?.role === 'coach';

  return (
    <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-6 shrink-0">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="lg:hidden p-2 -ms-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
          aria-label="Open navigation"
        >
          <Menu className="w-5 h-5" />
        </button>

        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm min-w-0">
          {breadcrumbs.map((crumb, idx) => {
            const isLast = idx === breadcrumbs.length - 1;
            return (
              <React.Fragment key={`${crumb}-${idx}`}>
                {idx > 0 && (
                  <span className="text-slate-300 select-none" aria-hidden="true">
                    /
                  </span>
                )}
                <span
                  className={`truncate ${
                    isLast ? 'font-semibold text-slate-900' : 'text-slate-500'
                  }`}
                >
                  {crumb}
                </span>
              </React.Fragment>
            );
          })}
        </nav>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        {isCoach && onOpenAddAthlete && (
          <button
            type="button"
            onClick={onOpenAddAthlete}
            className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>{t('addAthlete')}</span>
          </button>
        )}
        <button
          type="button"
          onClick={onOpenLogSession}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{t('logSession')}</span>
        </button>
      </div>
    </header>
  );
}
