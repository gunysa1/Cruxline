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
      hasGrantedAllScopes?(r: TokenResponse, ...scopes: string[]): boolean;
      revoke?(token: string, done?: () => void): void;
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
let loadedGis: GisGlobal | null = null;

/**
 * Load the GIS script ahead of time (call on mount). Once it resolves, interactive
 * getAccessToken calls issue their popup request synchronously inside the click handler.
 */
export function preloadGis(): Promise<void> {
  return loadGis().then(
    (g) => {
      loadedGis = g;
    },
    () => undefined,
  );
}

/** Test seam: replace the browser script loader. */
export function setGisLoader(fn: () => Promise<GisGlobal>): void {
  loadGis = fn;
}

let cached: { token: string; expiresAt: number } | null = null;
let inflightSilent: Promise<string> | null = null;
let inflightInteractive: Promise<string> | null = null;

const SILENT_TIMEOUT_MS = 15_000;
const INTERACTIVE_TIMEOUT_MS = 60_000;

export function resetTokenCache(): void {
  cached = null;
  inflightSilent = null;
  inflightInteractive = null;
  loadedGis = null;
}

/** Drop the cached token (call after a 401). */
export function invalidateToken(): void {
  cached = null;
}

function request(gis: GisGlobal, prompt: string, timeoutMs: number): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Google sign-in timed out')), timeoutMs);
    const done = <T>(fn: (v: T) => void) => (v: T) => {
      clearTimeout(timer);
      fn(v);
    };
    const client = gis.accounts.oauth2.initTokenClient({
      client_id: clientId(),
      scope: CALENDAR_SCOPE,
      callback: done((r: TokenResponse) => {
        if (r.error || !r.access_token) {
          reject(new Error(r.error_description || r.error || 'Google sign-in failed'));
          return;
        }
        const has = gis.accounts.oauth2.hasGrantedAllScopes;
        if (has && !has.call(gis.accounts.oauth2, r, CALENDAR_SCOPE)) {
          reject(new Error('Google Calendar permission not granted'));
          return;
        }
        const ttl = Number(r.expires_in) || 3600;
        cached = { token: r.access_token, expiresAt: Date.now() + ttl * 1000 - EXPIRY_MARGIN_MS };
        resolve(r.access_token);
      }),
      error_callback: done((e: { type?: string; message?: string }) =>
        reject(new Error(e?.message || e?.type || 'Google sign-in failed')),
      ),
    });
    client.requestAccessToken({ prompt });
  });
}

function track(p: Promise<string>, slot: 'silent' | 'interactive'): Promise<string> {
  const clear = () => {
    if (slot === 'silent' && inflightSilent === p) inflightSilent = null;
    if (slot === 'interactive' && inflightInteractive === p) inflightInteractive = null;
  };
  p.then(clear, clear);
  if (slot === 'silent') inflightSilent = p;
  else inflightInteractive = p;
  return p;
}

/**
 * Cached until ~1 min before expiry.
 * - interactive: ONE requestAccessToken({prompt: ''}) issued synchronously (no await before it) so
 *   the popup stays inside the user gesture. Call preloadGis() on mount; if the GIS script is not
 *   ready yet this rejects instead of awaiting. '' only prompts when needed.
 * - non-interactive: prompt 'none' (no consent UI). Outside a user gesture GIS may still fail with
 *   popup_failed_to_open; callers should treat any rejection as "needs reconnect".
 * Pending silent requests never capture an interactive call.
 */
export function getAccessToken(opts: { interactive: boolean }): Promise<string> {
  if (!isCalendarConfigured()) {
    return Promise.reject(new Error('Google Calendar is not configured'));
  }
  if (cached && Date.now() < cached.expiresAt) return Promise.resolve(cached.token);
  if (opts.interactive) {
    if (inflightInteractive) return inflightInteractive;
    if (!loadedGis) {
      void preloadGis();
      return Promise.reject(new Error('Google sign-in is still loading, try again in a moment'));
    }
    return track(request(loadedGis, '', INTERACTIVE_TIMEOUT_MS), 'interactive');
  }
  if (inflightSilent) return inflightSilent;
  return track(
    loadGis().then((gis) => {
      loadedGis = gis;
      return request(gis, 'none', SILENT_TIMEOUT_MS);
    }),
    'silent',
  );
}

/**
 * "Disconnect": revoke Cruxline's Google access (best effort) and drop the cached token.
 * Without a live cached token a silent one is requested first; if that fails there is nothing
 * to revoke from here (the user can still remove access at myaccount.google.com/connections).
 */
export async function revokeAccess(): Promise<void> {
  let token = cached && Date.now() < cached.expiresAt ? cached.token : '';
  if (!token) {
    try {
      token = await getAccessToken({ interactive: false });
    } catch {
      token = '';
    }
  }
  cached = null;
  inflightSilent = null;
  inflightInteractive = null;
  if (!token) return;
  const gis = loadedGis ?? (await loadGis().catch(() => null));
  const revoke = gis?.accounts.oauth2.revoke;
  if (!gis || !revoke) return;
  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, 10_000);
    revoke.call(gis.accounts.oauth2, token, () => {
      clearTimeout(timer);
      resolve();
    });
  });
}
