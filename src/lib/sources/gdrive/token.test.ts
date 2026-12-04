import { describe, it, expect } from 'vitest';
import { tokenFromResponse, isTokenValid, hasAllScopes, minutesLeft, SCOPES, EXPIRY_MARGIN_MS } from './token';

const NOW = 1_800_000_000_000;

describe('token bookkeeping', () => {
  it('computes expiry from expires_in seconds', () => {
    const t = tokenFromResponse({ access_token: 'x', expires_in: 3599, scope: SCOPES.join(' ') }, NOW);
    expect(t.expiresAt).toBe(NOW + 3_599_000);
    expect(t.scopes).toEqual([...SCOPES]);
  });

  it('accepts expires_in as a string and defaults to an hour', () => {
    expect(tokenFromResponse({ access_token: 'x', expires_in: '120' }, NOW).expiresAt).toBe(NOW + 120_000);
    expect(tokenFromResponse({ access_token: 'x', expires_in: 'junk' }, NOW).expiresAt).toBe(NOW + 3_600_000);
  });

  it('treats a token as expired a minute early', () => {
    const t = { accessToken: 'x', expiresAt: NOW + EXPIRY_MARGIN_MS + 1, scopes: [] };
    expect(isTokenValid(t, NOW)).toBe(true);
    expect(isTokenValid({ ...t, expiresAt: NOW + EXPIRY_MARGIN_MS }, NOW)).toBe(false);
    expect(isTokenValid(null, NOW)).toBe(false);
    expect(isTokenValid({ ...t, accessToken: '' }, NOW)).toBe(false);
  });

  it('requires both Drive scopes', () => {
    expect(hasAllScopes([...SCOPES, 'openid'])).toBe(true);
    expect(hasAllScopes([SCOPES[0]])).toBe(false);
    expect(hasAllScopes([])).toBe(false);
  });

  it('reports minutes left, never negative', () => {
    expect(minutesLeft({ accessToken: 'x', expiresAt: NOW + 30 * 60_000, scopes: [] }, NOW)).toBe(30);
    expect(minutesLeft({ accessToken: 'x', expiresAt: NOW - 60_000, scopes: [] }, NOW)).toBe(0);
  });
});
