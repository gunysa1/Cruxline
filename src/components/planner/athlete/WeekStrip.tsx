import { useLanguage } from '../../../context/LanguageContext';
import type { StripMarker } from '../../../planner/athleteWeek';

interface Props {
  markers: StripMarker[];
  selected: string;
  today: string;
  onSelect: (date: string) => void;
}

/** Sun–Sat strip: day name, date, one dot per confirmed session, rest / 🏆 markers. */
export function WeekStrip({ markers, selected, today, onSelect }: Props) {
  const { t, lang } = useLanguage();
  const dayName = (iso: string) => {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(lang === 'he' ? 'he-IL' : 'en-US', { weekday: lang === 'he' ? 'narrow' : 'short' });
  };
  return (
    <div className="grid grid-cols-7 gap-1" role="tablist" aria-label={t('athWeekTitle')}>
      {markers.map((m) => {
        const isSel = m.date === selected;
        const isToday = m.date === today;
        return (
          <button
            key={m.date}
            type="button"
            role="tab"
            aria-selected={isSel}
            aria-current={isToday ? 'date' : undefined}
            onClick={() => onSelect(m.date)}
            className={`flex flex-col items-center gap-0.5 rounded-lg py-1.5 min-w-0 border text-xs ${
              isSel ? 'bg-blue-600 border-blue-600 text-white' : isToday ? 'border-blue-300 bg-blue-50 text-slate-900' : 'border-slate-200 bg-white text-slate-700'
            }`}
          >
            <span className="font-medium truncate max-w-full">{dayName(m.date)}</span>
            <span className="tabular-nums font-semibold">{Number(m.date.slice(8))}</span>
            <span className="flex items-center justify-center gap-0.5 h-3 text-[10px] leading-none" aria-hidden="true">
              {m.hasCompetition && <span>🏆</span>}
              {Array.from({ length: Math.min(m.sessionCount, 3) }, (_, k) => (
                <span key={k} className={`size-1.5 rounded-full ${isSel ? 'bg-white' : m.allLogged ? 'bg-emerald-500' : 'bg-blue-500'}`} />
              ))}
              {m.isRest && m.sessionCount === 0 && <span className={isSel ? 'text-white' : 'text-slate-400'}>{t('athRest')}</span>}
            </span>
            <span className="sr-only">
              {[m.sessionCount > 0 ? `${m.sessionCount} ${t('athSessions')}` : '', m.isRest ? t('athRest') : '', m.hasCompetition ? t('athCompetition') : '']
                .filter(Boolean)
                .join(', ')}
            </span>
          </button>
        );
      })}
    </div>
  );
}
