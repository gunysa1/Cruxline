import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CalendarError,
  createCalendar,
  deleteEvent,
  shareCalendar,
  toEventBody,
  unshareCalendar,
  upsertEvent,
} from './calendarApi';
import type { PlannedSession } from '../planner/types';

const session = (over: Partial<PlannedSession> = {}): PlannedSession =>
  ({
    date: '2026-10-31',
    startTime: '',
    endTime: '',
    place: 'Gym',
    title: 'Boulder',
    prescription: '4x4',
    ...over,
  }) as PlannedSession;

const res = (status: number, body: unknown = {}) =>
  new Response(JSON.stringify(body), { status });

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe('toEventBody', () => {
  it('builds an all-day event with exclusive end date', () => {
    const b = toEventBody(session(), 'Asia/Jerusalem');
    expect(b.start).toEqual({ date: '2026-10-31' });
    expect(b.end).toEqual({ date: '2026-11-01' });
    expect(b.summary).toBe('Boulder');
    expect(b.description).toBe('4x4\nGym');
    expect(b.location).toBe('Gym');
  });
  it('builds a timed event', () => {
    const b = toEventBody(
      session({ date: '2026-11-16', startTime: '08:00', endTime: '09:30' }),
      'Asia/Jerusalem',
    );
    expect(b.start).toEqual({ dateTime: '2026-11-16T08:00:00', timeZone: 'Asia/Jerusalem' });
    expect(b.end).toEqual({ dateTime: '2026-11-16T09:30:00', timeZone: 'Asia/Jerusalem' });
  });
  it('is all-day when only one time is set', () => {
    const b = toEventBody(session({ startTime: '08:00' }), 'UTC');
    expect(b.start).toEqual({ date: '2026-10-31' });
  });
});

describe('upsertEvent', () => {
  const body = toEventBody(session(), 'UTC');
  it('POSTs when eventId is empty', async () => {
    fetchMock.mockResolvedValueOnce(res(200, { id: 'new1' }));
    expect(await upsertEvent('t', 'cal', '', body)).toBe('new1');
    expect(fetchMock.mock.calls[0][1].method).toBe('POST');
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer t');
  });
  it('PUTs an existing event', async () => {
    fetchMock.mockResolvedValueOnce(res(200, { id: 'e1' }));
    expect(await upsertEvent('t', 'cal', 'e1', body)).toBe('e1');
    expect(fetchMock.mock.calls[0][1].method).toBe('PUT');
    expect(fetchMock.mock.calls[0][0]).toContain('/calendars/cal/events/e1');
  });
  it.each([404, 410])('falls back to POST when PUT returns %i', async (status) => {
    fetchMock.mockResolvedValueOnce(res(status)).mockResolvedValueOnce(res(200, { id: 'new2' }));
    expect(await upsertEvent('t', 'cal', 'gone', body)).toBe('new2');
    expect(fetchMock.mock.calls[1][1].method).toBe('POST');
  });
});

describe('deleteEvent', () => {
  it.each([204, 404, 410])('treats %i as success', async (status) => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status }));
    await expect(deleteEvent('t', 'cal', 'e')).resolves.toBeUndefined();
  });
  it('throws on 500', async () => {
    fetchMock.mockResolvedValueOnce(res(500, { error: { message: 'boom' } }));
    await expect(deleteEvent('t', 'cal', 'e')).rejects.toMatchObject({ status: 500, message: 'boom' });
  });
});

describe('errors', () => {
  it('throws CalendarError with status 401', async () => {
    fetchMock.mockResolvedValueOnce(res(401, { error: { message: 'Invalid Credentials' } }));
    const err = await createCalendar('t', 'S', 'UTC').catch((e) => e);
    expect(err).toBeInstanceOf(CalendarError);
    expect(err.status).toBe(401);
  });
});

describe('calendars and sharing', () => {
  it('creates a calendar', async () => {
    fetchMock.mockResolvedValueOnce(res(200, { id: 'cal9' }));
    expect(await createCalendar('t', 'Sum', 'UTC')).toBe('cal9');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ summary: 'Sum', timeZone: 'UTC' });
  });
  it('shares as reader and returns rule id', async () => {
    fetchMock.mockResolvedValueOnce(res(200, { id: 'rule1' }));
    expect(await shareCalendar('t', 'cal', 'a@b.com')).toBe('rule1');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      role: 'reader',
      scope: { type: 'user', value: 'a@b.com' },
    });
  });
  it('unshare treats 404 as success and encodes ids', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 404 }));
    await expect(unshareCalendar('t', 'a@group', 'user:a@b.com')).resolves.toBeUndefined();
    expect(fetchMock.mock.calls[0][0]).toContain('a%40group/acl/user%3Aa%40b.com');
  });
});
