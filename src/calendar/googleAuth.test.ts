import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CALENDAR_SCOPE,
  getAccessToken,
  invalidateToken,
  preloadGis,
  isCalendarConfigured,
  resetTokenCache,
  setGisLoader,
} from './googleAuth';

type Cfg = { prompt: string; callback: (r: any) => void; error_callback: (e: any) => void };

let requests: string[];
let mode: 'ok' | 'fail';
let n: number;
let hang: boolean;
let granted: boolean;
let loads: number;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-11-15T10:00:00Z'));
  requests = [];
  mode = 'ok';
  n = 0;
  hang = false;
  granted = true;
  loads = 0;
  resetTokenCache();
  vi.stubEnv('VITE_GOOGLE_OAUTH_CLIENT_ID', 'client-id');
  setGisLoader(async () => {
    loads++;
    return {
    accounts: {
      oauth2: {
        hasGrantedAllScopes: () => granted,
        initTokenClient: (cfg: { scope: string; client_id: string; callback: any; error_callback: any }) => ({
          requestAccessToken: (o: { prompt: string }) => {
            requests.push(o.prompt);
            if (hang) return;
            if (mode === 'ok') {
              cfg.callback({ access_token: `tok${++n}`, expires_in: 3600 });
            } else {
              cfg.error_callback({ type: 'popup_closed' });
            }
          },
        }),
      },
    },
  };
  });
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
  it('rejects when not configured', async () => {
    vi.stubEnv('VITE_GOOGLE_OAUTH_CLIENT_ID', '');
    await expect(getAccessToken({ interactive: true })).rejects.toThrow(/not configured/);
  });
  it('interactive issues exactly one prompt-empty request, synchronously, after preload', async () => {
    await preloadGis();
    const before = loads;
    const p = getAccessToken({ interactive: true });
    expect(requests).toEqual(['']);
    expect(await p).toBe('tok1');
    expect(loads).toBe(before);
  });
  it('interactive rejects without a request when GIS is not preloaded', async () => {
    await expect(getAccessToken({ interactive: true })).rejects.toThrow(/loading/);
    expect(requests).toEqual([]);
  });
  it('dedupes silent calls', async () => {
    const [a, b] = await Promise.all([
      getAccessToken({ interactive: false }),
      getAccessToken({ interactive: false }),
    ]);
    expect(a).toBe(b);
    expect(requests).toHaveLength(1);
  });
  it('interactive is not captured by a pending silent request', async () => {
    await preloadGis();
    hang = true;
    const silent = getAccessToken({ interactive: false });
    silent.catch(() => undefined);
    await Promise.resolve();
    hang = false;
    const p = getAccessToken({ interactive: true });
    expect(await p).toBe('tok1');
    expect(requests).toEqual(['none', '']);
  });
  it('times out a never-answered request and lets later calls proceed', async () => {
    hang = true;
    const p = getAccessToken({ interactive: false });
    const assertion = expect(p).rejects.toThrow(/timed out/);
    await vi.advanceTimersByTimeAsync(15_001);
    await assertion;
    hang = false;
    expect(await getAccessToken({ interactive: false })).toBe('tok1');
  });
  it('invalidateToken clears the cache', async () => {
    await getAccessToken({ interactive: false });
    invalidateToken();
    expect(await getAccessToken({ interactive: false })).toBe('tok2');
  });
  it('rejects when the calendar scope was not granted', async () => {
    granted = false;
    await expect(getAccessToken({ interactive: false })).rejects.toThrow(/permission not granted/);
  });
});
