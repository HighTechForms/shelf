// Pure token bookkeeping (no browser APIs), so it can be unit-tested.

export const SCOPES = [
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.appdata',
] as const;

export interface StoredToken {
  accessToken: string;
  /** Epoch milliseconds. */
  expiresAt: number;
  scopes: string[];
}

/** Treat a token as expired this long before Google does. */
export const EXPIRY_MARGIN_MS = 60_000;

export function tokenFromResponse(
  resp: { access_token: string; expires_in: number | string; scope?: string },
  now: number,
): StoredToken {
  const seconds = Number(resp.expires_in) || 3600;
  return {
    accessToken: resp.access_token,
    expiresAt: now + seconds * 1000,
    scopes: (resp.scope ?? '').split(/\s+/).filter(Boolean),
  };
}

export function isTokenValid(t: StoredToken | null | undefined, now: number): t is StoredToken {
  return !!t && !!t.accessToken && t.expiresAt - EXPIRY_MARGIN_MS > now;
}

export function hasAllScopes(granted: string[], required: readonly string[] = SCOPES): boolean {
  return required.every((s) => granted.includes(s));
}

export function minutesLeft(t: StoredToken | null | undefined, now: number): number {
  if (!t) return 0;
  return Math.max(0, Math.round((t.expiresAt - now) / 60_000));
}
