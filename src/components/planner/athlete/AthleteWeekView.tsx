import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { useLanguage } from '../../../context/LanguageContext';
import { dayRequests, findPlannedLog, weekStripMarkers, yesterdaySummary } from '../../../planner/athleteWeek';
import { addDays, weekStart } from '../../../planner/dates';
import type { PlannedSession } from '../../../planner/types';
import { usePlannerData } from '../../../planner/usePlannerData';
import { todayIso } from '../../../utils/climbing';
import { RequestChangeDialog } from '../RequestChangeDialog';
import { btn } from '../plannerUi';
import { CalendarOptInCard } from './CalendarOptInCard';
import { DayForm } from './DayForm';
import { DayRequests } from './DayRequests';
import { SessionCard } from './SessionCard';
import { WeekStrip } from './WeekStrip';

/** Phone-first athlete week (layout B): strip of days, then the selected day. */
export function AthleteWeekView() {
  const { user, userAccount, athletes, sessions: logs } = useAuth();
  const { t, isRtl, formatShort, tCalendarDayName } = useLanguage();
  const uid = user?.uid ?? '';
  const teamId = userAccount?.teamId ?? '';
  const athlete =
    athletes.find((a) => a.id === userAccount?.athleteId && a.linkedUid === uid) ?? athletes.find((a) => a.linkedUid === uid) ?? null;

  const today = todayIso();
  const [selected, setSelected] = useState(today);
  const sunday = weekStart(selected);
  const data = usePlannerData(athlete?.id ?? null, sunday);
  const [requesting, setRequesting] = useState<{ date: string; session: PlannedSession | null } | null>(null);

  const myLogs = useMemo(() => logs.filter((l) => l.athleteUid === uid), [logs, uid]);
  const markers = useMemo(() => weekStripMarkers(sunday, data.sessions, data.week, myLogs), [sunday, data.sessions, data.week, myLogs]);

  if (!athlete) {
    return <p className="text-sm text-slate-600">{t('athNoProfile')}</p>;
  }

  const moveWeek = (n: number) => {
    const target = addDays(sunday, n * 7);
    // Land on today when moving into this week, else on the target Sunday.
    setSelected(weekStart(today) === target ? today : target);
  };

  const daySessions = data.sessions
    .filter((s) => s.date === selected && s.status === 'confirmed')
    .sort((a, b) => (a.startTime || '99').localeCompare(b.startTime || '99'));
  const day = data.days.find((d) => d.date === selected) ?? null;
  const yesterday = yesterdaySummary(data.days, selected);
  const marker = markers.find((m) => m.date === selected);
  const context = data.week?.days.find((d) => d.date === selected)?.context ?? [];
  const Prev = isRtl ? ChevronRight : ChevronLeft;
  const Next = isRtl ? ChevronLeft : ChevronRight;

  return (
    <div className="max-w-xl mx-auto space-y-4">
      <header className="flex items-center justify-between gap-2">
        <h2 className="font-display text-lg font-semibold text-slate-900">{t('athWeekTitle')}</h2>
        <div className="flex items-center gap-1">
          <button type="button" className={btn} onClick={() => moveWeek(-1)} aria-label={t('plannerPrevWeek')}>
            <Prev className="size-4" aria-hidden="true" />
          </button>
          <button type="button" className={btn} onClick={() => setSelected(today)} disabled={selected === today}>
            {t('athToday')}
          </button>
          <button type="button" className={btn} onClick={() => moveWeek(1)} aria-label={t('plannerNextWeek')}>
            <Next className="size-4" aria-hidden="true" />
          </button>
        </div>
      </header>

      <WeekStrip markers={markers} selected={selected} today={today} onSelect={setSelected} />

      {data.loading ? (
        <p className="text-xs text-slate-500">{t('plannerLoading')}</p>
      ) : (
        <>
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <h3 className="text-base font-semibold text-slate-900">
              {tCalendarDayName(new Date(`${selected}T12:00:00`).getDay())} · {formatShort(selected)}
            </h3>
            {marker?.isRest && <span className="text-xs font-medium text-slate-600 bg-slate-100 rounded-full px-2 py-0.5">{t('plannerRestDay')}</span>}
            {context.map((c, i) => (
              <span key={i} className={`text-xs rounded-full px-2 py-0.5 ${c.kind === 'competition' ? 'bg-rose-50 text-rose-800' : 'bg-slate-100 text-slate-700'}`}>
                {c.kind === 'competition' && '🏆 '}
                {c.label}
                {c.startTime && <span dir="ltr" className="tabular-nums"> {[c.startTime, c.endTime].filter(Boolean).join('–')}</span>}
              </span>
            ))}
          </div>

          {yesterday && (
            <section className="bg-slate-100 rounded-lg p-3 space-y-1">
              <h3 className="text-xs font-semibold text-slate-600">{t('athYesterday')}</h3>
              <p className="text-sm text-slate-800 whitespace-pre-wrap break-words">{yesterday}</p>
            </section>
          )}

          <section className="space-y-2" aria-label={t('athSessions')}>
            {daySessions.length === 0 ? (
              <p className="text-sm text-slate-500">{t('athNoSessions')}</p>
            ) : (
              daySessions.map((s) => (
                <SessionCard
                  key={s.id}
                  teamId={teamId}
                  uid={uid}
                  athlete={athlete}
                  session={s}
                  day={day}
                  log={findPlannedLog(myLogs, s.id)}
                  onRequestChange={() => setRequesting({ date: s.date, session: s })}
                />
              ))
            )}
          </section>

          <DayRequests teamId={teamId} requests={dayRequests(data.requests, selected)} />
          <button type="button" className={btn} onClick={() => setRequesting({ date: selected, session: null })}>
            {t('athRequestChange')}
          </button>

          <DayForm key={selected} teamId={teamId} uid={uid} athlete={athlete} date={selected} day={day} />

          <CalendarOptInCard
            key={data.optIn?.id ?? 'none'}
            teamId={teamId}
            uid={uid}
            athlete={athlete}
            optIn={data.optIn}
            defaultEmail={user?.email ?? ''}
          />
        </>
      )}

      {requesting && (
        <RequestChangeDialog
          teamId={teamId}
          athlete={athlete}
          date={requesting.date}
          session={requesting.session}
          onClose={() => setRequesting(null)}
        />
      )}
    </div>
  );
}
