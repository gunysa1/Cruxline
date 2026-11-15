import { addDays } from '../planner/dates';
import type { PlannedSession } from '../planner/types';

const BASE = 'https://www.googleapis.com/calendar/v3';

export class CalendarError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'CalendarError';
    this.status = status;
  }
}

export interface EventTime {
  date?: string;
  dateTime?: string;
  timeZone?: string;
}
export interface EventBody {
  summary: string;
  description: string;
  location: string;
  start: EventTime;
  end: EventTime;
}

async function call(
  token: string,
  method: string,
  path: string,
  body?: unknown,
  okStatuses: number[] = [],
): Promise<{ status: number; json: any }> {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (res.ok || okStatuses.includes(res.status)) {
    const text = res.status === 204 ? '' : await res.text();
    return { status: res.status, json: text ? safeParse(text) : {} };
  }
  let message = res.statusText || `HTTP ${res.status}`;
  try {
    const j = await res.json();
    message = j?.error?.message || message;
  } catch {
    /* non-JSON error body */
  }
  throw new CalendarError(res.status, message);
}

function safeParse(t: string): any {
  try {
    return JSON.parse(t);
  } catch {
    return {};
  }
}

const enc = encodeURIComponent;

export async function createCalendar(token: string, summary: string, timeZone: string): Promise<string> {
  const { json } = await call(token, 'POST', '/calendars', { summary, timeZone });
  return json.id as string;
}

export async function upsertEvent(
  token: string,
  calendarId: string,
  eventId: string,
  body: EventBody,
): Promise<string> {
  const base = `/calendars/${enc(calendarId)}/events`;
  if (eventId) {
    try {
      const { json } = await call(token, 'PUT', `${base}/${enc(eventId)}`, body);
      return (json.id as string) || eventId;
    } catch (e) {
      if (!(e instanceof CalendarError && (e.status === 404 || e.status === 410))) throw e;
    }
  }
  const { json } = await call(token, 'POST', base, body);
  return json.id as string;
}

export async function deleteEvent(token: string, calendarId: string, eventId: string): Promise<void> {
  await call(token, 'DELETE', `/calendars/${enc(calendarId)}/events/${enc(eventId)}`, undefined, [404, 410]);
}

export async function shareCalendar(token: string, calendarId: string, email: string): Promise<string> {
  const { json } = await call(token, 'POST', `/calendars/${enc(calendarId)}/acl`, {
    role: 'reader',
    scope: { type: 'user', value: email },
  });
  return json.id as string;
}

export async function unshareCalendar(token: string, calendarId: string, ruleId: string): Promise<void> {
  await call(token, 'DELETE', `/calendars/${enc(calendarId)}/acl/${enc(ruleId)}`, undefined, [404]);
}

export function toEventBody(s: PlannedSession, timeZone: string): EventBody {
  const base = {
    summary: s.title,
    description: `${s.prescription}\n${s.place}`,
    location: s.place,
  };
  if (s.startTime && s.endTime) {
    return {
      ...base,
      start: { dateTime: `${s.date}T${s.startTime}:00`, timeZone },
      end: { dateTime: `${s.date}T${s.endTime}:00`, timeZone },
    };
  }
  return { ...base, start: { date: s.date }, end: { date: addDays(s.date, 1) } };
}
