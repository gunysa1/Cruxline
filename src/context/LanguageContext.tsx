import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  BENCHMARK_I18N,
  CALENDAR_DAY_NAME_I18N,
  DAY_NAME_I18N,
  DISCIPLINE_I18N,
  PHASE_I18N,
  READINESS_I18N,
  RPE_I18N,
  SEASON_PHASE_I18N,
  SESSION_TYPE_I18N,
  STAFF_ROLE_I18N,
  UI_TEXT,
  type Language,
  type UiKey,
} from '../i18n/translations';
import type {
  BenchmarkType,
  Discipline,
  MesocyclePhase,
  SeasonPhaseTag,
  SessionType,
  StaffRoleCategory,
} from '../types/climbing';
import type { ReadinessStatus } from '../utils/climbing';

interface LanguageContextValue {
  lang: Language;
  isRtl: boolean;
  setLang: (lang: Language) => void;
  t: (key: UiKey) => string;
  tDiscipline: (d: Discipline) => string;
  tSessionType: (s: SessionType) => string;
  tPhase: (p: MesocyclePhase) => string;
  tReadiness: (r: ReadinessStatus) => string;
  tRpe: (rpe: number) => string;
  tDayName: (dayIndex: number) => string;
  tCalendarDayName: (dayIndex: number) => string;
  tStaffRole: (role: StaffRoleCategory) => string;
  tSeasonPhase: (phase: SeasonPhaseTag) => string;
  tBenchmark: (b: BenchmarkType) => { label: string; shortLabel: string; description: string };
  formatDate: (iso: string) => string;
  formatShort: (iso: string) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

const STORAGE_KEY = 'cruxline_lang';

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Language>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === 'he' || saved === 'en') return saved;
    } catch {
      // ignore storage errors
    }
    return 'en';
  });

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'he' ? 'rtl' : 'ltr';
  }, [lang]);

  const setLang = useCallback((next: Language) => {
    setLangState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  }, []);

  const t = useCallback((key: UiKey) => UI_TEXT[lang][key], [lang]);
  const tDiscipline = useCallback((d: Discipline) => DISCIPLINE_I18N[lang][d] || d, [lang]);
  const tSessionType = useCallback((s: SessionType) => SESSION_TYPE_I18N[lang][s] || s, [lang]);
  const tPhase = useCallback((p: MesocyclePhase) => PHASE_I18N[lang][p] || p, [lang]);
  const tReadiness = useCallback((r: ReadinessStatus) => READINESS_I18N[lang][r] || r, [lang]);
  const tRpe = useCallback((rpe: number) => RPE_I18N[lang][rpe] || '', [lang]);
  const tDayName = useCallback(
    (idx: number) => DAY_NAME_I18N[lang][idx] || DAY_NAME_I18N.en[idx] || '',
    [lang]
  );
  const tCalendarDayName = useCallback(
    (idx: number) => CALENDAR_DAY_NAME_I18N[lang][idx] || CALENDAR_DAY_NAME_I18N.en[idx] || '',
    [lang]
  );
  const tStaffRole = useCallback(
    (role: StaffRoleCategory) => STAFF_ROLE_I18N[lang][role] || role,
    [lang]
  );
  const tSeasonPhase = useCallback(
    (phase: SeasonPhaseTag) => SEASON_PHASE_I18N[lang][phase] || phase,
    [lang]
  );
  const tBenchmark = useCallback((b: BenchmarkType) => BENCHMARK_I18N[lang][b], [lang]);

  const formatDate = useCallback(
    (iso: string) => {
      if (!iso || iso.length !== 10) return iso;
      const [y, m, d] = iso.split('-').map(Number);
      const dt = new Date(y, m - 1, d);
      return dt.toLocaleDateString(lang === 'he' ? 'he-IL' : 'en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
    },
    [lang]
  );

  const formatShort = useCallback(
    (iso: string) => {
      if (!iso || iso.length !== 10) return iso;
      const [y, m, d] = iso.split('-').map(Number);
      const dt = new Date(y, m - 1, d);
      return dt.toLocaleDateString(lang === 'he' ? 'he-IL' : 'en-US', {
        month: 'short',
        day: 'numeric',
      });
    },
    [lang]
  );

  return (
    <LanguageContext.Provider
      value={{
        lang,
        isRtl: lang === 'he',
        setLang,
        t,
        tDiscipline,
        tSessionType,
        tPhase,
        tReadiness,
        tRpe,
        tDayName,
        tCalendarDayName,
        tStaffRole,
        tSeasonPhase,
        tBenchmark,
        formatDate,
        formatShort,
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used inside LanguageProvider');
  return ctx;
}
