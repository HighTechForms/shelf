// Google sign-in session: token storage, silent renewal and the Reconnect state.
//
// GIS's browser token flow gives 1-hour tokens. Renewing one opens Google's
// popup, which closes by itself when you're still signed in to Google, but
// browsers only allow popups during a user gesture. So Shelf renews:
//   - immediately, when a token is needed while the user has just tapped
//     something (opening a folder or a book), and
//   - otherwise shows a Reconnect chip, and renews when it's tapped.
// Every attempt is written to the sign-in log for Gate 1.
import { writable, get } from 'svelte/store';
import { kvGet, kvSet, kvDel } from '$lib/storage/kv';
import { log } from '$lib/diagnostics/log';
import { ReconnectNeededError, type Account } from '../types';
import { requestToken, revokeToken, GisError, TokenError } from './gis';
import { SCOPES, tokenFromResponse, isTokenValid, hasAllScopes, type StoredToken } from './token';
import { MISSING_SCOPES, problemFromGisError, problemFromTokenError, type Problem } from './errors';

const K_CLIENT_ID = 'gdrive:clientId';
const K_TOKEN = 'gdrive:token';
const K_ACCOUNT = 'gdrive:account';

export type AuthState = 'loading' | 'signed-out' | 'signed-in' | 'reconnect';

export const authState = writable<AuthState>('loading');
export const account = writable<Account | null>(null);
export const tokenExpiresAt = writable<number | null>(null);

/** A sign-in failure with a user-facing explanation. */
export class SignInProblem extends Error {
  constructor(readonly problem: Problem) {
    super(problem.message);
    this.name = 'SignInProblem';
  }
}

let clientId: string | null = null;
let token: StoredToken | null = null;
let renewing: Promise<string> | null = null;
let expiryTimer: ReturnType<typeof setTimeout> | undefined;

export async function initAuth(): Promise<void> {
  clientId = (await kvGet<string>(K_CLIENT_ID)) ?? null;
  token = (await kvGet<StoredToken>(K_TOKEN)) ?? null;
  const acct = (await kvGet<Account>(K_ACCOUNT)) ?? null;
  account.set(acct);
  tokenExpiresAt.set(token?.expiresAt ?? null);
  if (!acct) authState.set('signed-out');
  else authState.set('signed-in');
  scheduleExpiryNote();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') noteIfExpired();
  });
}

export function getClientId(): string | null {
  return clientId;
}

export async function setClientId(id: string): Promise<void> {
  clientId = id;
  await kvSet(K_CLIENT_ID, id);
}

export async function forgetClientId(): Promise<void> {
  clientId = null;
  await kvDel(K_CLIENT_ID);
}

function requireClientId(): string {
  if (!clientId) throw new SignInProblem({ code: 'no_client_id', title: 'Setup needed', message: 'Paste your client ID in the setup wizard first.' });
  return clientId;
}

async function storeToken(resp: google.accounts.oauth2.TokenResponse): Promise<void> {
  const t = tokenFromResponse(resp, Date.now());
  // With include_granted_scopes, scope lists everything granted so far.
  if (!hasAllScopes(t.scopes)) throw new SignInProblem(MISSING_SCOPES);
  token = t;
  tokenExpiresAt.set(t.expiresAt);
  await kvSet(K_TOKEN, t);
  scheduleExpiryNote();
}

function toProblem(e: unknown): SignInProblem {
  if (e instanceof SignInProblem) return e;
  if (e instanceof GisError) return new SignInProblem(problemFromGisError(e.type, location.origin));
  if (e instanceof TokenError) return new SignInProblem(problemFromTokenError(e.error, e.description));
  return new SignInProblem({ code: 'unknown', title: 'Sign-in failed', message: String((e as Error)?.message ?? e) });
}

/**
 * Interactive sign-in. Call from a tap or click handler, before any await,
 * so the browser lets Google's window open.
 * `fetchAccount` reads the account name once a token exists.
 */
export async function signInInteractive(fetchAccount: () => Promise<Account>): Promise<Account> {
  const id = requireClientId();
  const hint = get(account)?.email;
  try {
    const resp = await requestToken({ clientId: id, scopes: SCOPES, hint, prompt: hint ? '' : undefined });
    await storeToken(resp);
  } catch (e) {
    const p = toProblem(e);
    log('renew-failed', `interactive sign-in: ${p.problem.code}`);
    throw p;
  }
  const acct = await fetchAccount();
  account.set(acct);
  await kvSet(K_ACCOUNT, acct);
  authState.set('signed-in');
  log('sign-in', 'interactive');
  return acct;
}

/** Called when the user taps Reconnect (a user gesture). */
export async function reconnect(): Promise<void> {
  log('reconnect', 'tapped Reconnect');
  await renew('reconnect tap', true);
}

function hasUserGesture(): boolean {
  const ua = (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation;
  // Browsers without the API: try anyway; GIS reports a blocked popup.
  return ua ? ua.isActive : true;
}

async function renew(why: string, interactive: boolean): Promise<string> {
  if (renewing) return renewing;
  const id = requireClientId();
  renewing = (async () => {
    if (!interactive && !hasUserGesture()) {
      log('renew-blocked', `${why}: no recent tap, so the browser would block Google's window`);
      authState.set('reconnect');
      throw new ReconnectNeededError();
    }
    const started = Date.now();
    try {
      const resp = await requestToken({ clientId: id, scopes: SCOPES, prompt: '', hint: get(account)?.email });
      await storeToken(resp);
      authState.set('signed-in');
      log('renew-ok', `${why} (${Math.round((Date.now() - started) / 100) / 10}s)`);
      return token!.accessToken;
    } catch (e) {
      const p = toProblem(e);
      if (e instanceof GisError && e.type === 'popup_failed_to_open') {
        log('renew-blocked', `${why}: popup blocked`);
        authState.set('reconnect');
        throw new ReconnectNeededError();
      }
      log('renew-failed', `${why}: ${p.problem.code}`);
      authState.set('reconnect');
      throw p;
    }
  })();
  try {
    return await renewing;
  } finally {
    renewing = null;
  }
}

/** True when Drive can be called now without renewing the token. */
export function hasFreshToken(): boolean {
  return isTokenValid(token, Date.now());
}

/** A valid access token, renewing it if needed (see the note at the top). */
export async function getToken(why = 'token needed'): Promise<string> {
  if (isTokenValid(token, Date.now())) return token.accessToken;
  if (!get(account)) throw new SignInProblem({ code: 'signed_out', title: 'Signed out', message: 'Sign in to Google Drive first.' });
  return renew(why, false);
}

/** The token Google just rejected (401): forget it so the next call renews. */
export async function invalidateToken(): Promise<void> {
  if (token) log('info', 'Google rejected the token (401); renewing');
  token = null;
  tokenExpiresAt.set(null);
  await kvDel(K_TOKEN);
}

let expiryNoted = false;

function noteIfExpired(): void {
  const t: StoredToken | null = token;
  if (t && !expiryNoted && t.expiresAt <= Date.now()) {
    expiryNoted = true;
    log('token-expired', `expired ${new Date(t.expiresAt).toLocaleTimeString()}`);
  }
}

function scheduleExpiryNote(): void {
  clearTimeout(expiryTimer);
  expiryNoted = false;
  if (!token) return;
  const ms = token.expiresAt - Date.now();
  if (ms <= 0) return noteIfExpired();
  expiryTimer = setTimeout(noteIfExpired, Math.min(ms + 1000, 2 ** 31 - 1));
}

export async function signOut(): Promise<void> {
  const t = token;
  token = null;
  clearTimeout(expiryTimer);
  await kvDel(K_TOKEN);
  await kvDel(K_ACCOUNT);
  account.set(null);
  tokenExpiresAt.set(null);
  authState.set('signed-out');
  log('sign-out', '');
  if (t) await revokeToken(t.accessToken);
}
