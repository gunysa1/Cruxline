// Google Identity Services (token model), browser-only. No tokens are logged or persisted.

// One-line switch to 'https://www.googleapis.com/auth/calendar' if ACL sharing returns 403.
export const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.app.created';

const GIS_URL = 'https://accounts.google.com/gsi/client';
const EXPIRY_MARGIN_MS = 60_000;

interface TokenResponse {
  access_token?: string;
  expires_in?: number | string;
  error?: string;
  error_description?: string;
}
interface TokenClient {
  requestAccessToken(overrides?: { prompt?: string }): void;
}
export interface GisGlobal {
  accounts: {
    oauth2: {
      initTokenClient(cfg: {
        client_id: string;
        scope: string;
        callback: (r: TokenResponse) => void;
        error_callback?: (e: { type?: string; message?: string }) => void;
      }): TokenClient;
    };
  };
}

function clientId(): string {
  return (import.meta.env.VITE_GOOGLE_OAUTH_CLIENT_ID as string | undefined) ?? '';
}

export function isCalendarConfigured(): boolean {
  return clientId().trim().length > 0;
}

let gisPromise: Promise<GisGlobal> | null = null;

function defaultLoadGis(): Promise<GisGlobal> {
  if (!gisPromise) {
    gisPromise = new Promise<GisGlobal>((resolve, reject) => {
      const existing = (globalThis as { google?: GisGlobal }).google;
      if (existing?.accounts?.oauth2) return resolve(existing);
      const s = document.createElement('script');
      s.src = GIS_URL;
      s.async = true;
      s.onload = () => {
        const g = (globalThis as { google?: GisGlobal }).google;
        if (g?.accounts?.oauth2) resolve(g);
        else reject(new Error('Google sign-in failed to initialise'));
      };
      s.onerror = () => {
        gisPromise = null;
        reject(new Error('Could not load Google sign-in script'));
      };
      document.head.appendChild(s);
    });
  }
  return gisPromise;
}

let loadGis: () => Promise<GisGlobal> = defaultLoadGis;

/** Test seam: replace the browser script loader. */
export function setGisLoader(fn: () => Promise<GisGlobal>): void {
  loadGis = fn;
}

let cached: { token: string; expiresAt: number } | null = null;
let inflight: Promise<string> | null = null;

export function resetTokenCache(): void {
  cached = null;
  inflight = null;
}

function request(gis: GisGlobal, prompt: string): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const client = gis.accounts.oauth2.initTokenClient({
      client_id: clientId(),
      scope: CALENDAR_SCOPE,
      callback: (r) => {
        if (r.error || !r.access_token) {
          reject(new Error(r.error_description || r.error || 'Google sign-in failed'));
          return;
        }
        const ttl = Number(r.expires_in) || 3600;
        cached = { token: r.access_token, expiresAt: Date.now() + ttl * 1000 - EXPIRY_MARGIN_MS };
        resolve(r.access_token);
      },
      error_callback: (e) => reject(new Error(e?.message || e?.type || 'Google sign-in failed')),
    });
    client.requestAccessToken({ prompt });
  });
}

/**
 * Cached until ~1 min before expiry. Silent attempt first (prompt 'none': never shows UI);
 * the interactive consent popup is used only when opts.interactive.
 * Interactive calls should come straight from a user gesture to avoid popup blockers.
 */
export function getAccessToken(opts: { interactive: boolean }): Promise<string> {
  if (!isCalendarConfigured()) {
    return Promise.reject(new Error('Google Calendar is not configured'));
  }
  if (cached && Date.now() < cached.expiresAt) return Promise.resolve(cached.token);
  if (inflight) return inflight;
  const p = (async () => {
    const gis = await loadGis();
    try {
      return await request(gis, 'none');
    } catch (e) {
      if (!opts.interactive) throw e;
      return request(gis, 'consent');
    }
  })();
  inflight = p;
  const clear = () => {
    if (inflight === p) inflight = null;
  };
  p.then(clear, clear);
  return p;
}
