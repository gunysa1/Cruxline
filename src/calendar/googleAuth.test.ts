import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CALENDAR_SCOPE,
  getAccessToken,
  isCalendarConfigured,
  resetTokenCache,
  setGisLoader,
} from './googleAuth';

type Cfg = { prompt: string; callback: (r: any) => void; error_callback: (e: any) => void };

let requests: string[];
let mode: 'ok' | 'fail';
let n: number;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-11-15T10:00:00Z'));
  requests = [];
  mode = 'ok';
  n = 0;
  resetTokenCache();
  vi.stubEnv('VITE_GOOGLE_OAUTH_CLIENT_ID', 'client-id');
  setGisLoader(async () => ({
    accounts: {
      oauth2: {
        initTokenClient: (cfg: { scope: string; client_id: string; callback: any; error_callback: any }) => ({
          requestAccessToken: (o: { prompt: string }) => {
            requests.push(o.prompt);
            if (mode === 'ok' || o.prompt === 'consent') {
              cfg.callback({ access_token: `tok${++n}`, expires_in: 3600 });
            } else {
              cfg.error_callback({ type: 'popup_closed' });
            }
          },
        }),
      },
    },
  }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('googleAuth', () => {
  it('uses the app-created calendar scope', () => {
    expect(CALENDAR_SCOPE).toBe('https://www.googleapis.com/auth/calendar.app.created');
  });
  it('reports configuration from the env var', () => {
    expect(isCalendarConfigured()).toBe(true);
    vi.stubEnv('VITE_GOOGLE_OAUTH_CLIENT_ID', '');
    expect(isCalendarConfigured()).toBe(false);
  });
  it('reuses the token within expiry', async () => {
    expect(await getAccessToken({ interactive: false })).toBe('tok1');
    vi.advanceTimersByTime(3000 * 1000);
    expect(await getAccessToken({ interactive: false })).toBe('tok1');
    expect(requests).toHaveLength(1);
  });
  it('refreshes about a minute before expiry', async () => {
    await getAccessToken({ interactive: false });
    vi.advanceTimersByTime((3600 - 59) * 1000);
    expect(await getAccessToken({ interactive: false })).toBe('tok2');
  });
  it('silent failure rejects and never prompts', async () => {
    mode = 'fail';
    await expect(getAccessToken({ interactive: false })).rejects.toThrow();
    expect(requests).toEqual(['none']);
  });
  it('interactive falls back to consent after silent failure', async () => {
    mode = 'fail';
    expect(await getAccessToken({ interactive: true })).toBe('tok1');
    expect(requests).toEqual(['none', 'consent']);
  });
  it('rejects when not configured', async () => {
    vi.stubEnv('VITE_GOOGLE_OAUTH_CLIENT_ID', '');
    await expect(getAccessToken({ interactive: true })).rejects.toThrow(/not configured/);
  });
  it('shares one in-flight request', async () => {
    const [a, b] = await Promise.all([
      getAccessToken({ interactive: false }),
      getAccessToken({ interactive: false }),
    ]);
    expect(a).toBe(b);
    expect(requests).toHaveLength(1);
  });
});
