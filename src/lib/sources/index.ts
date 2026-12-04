// The one door to sources for the rest of the app. Screens and library code
// import from here, never from a provider folder.
import { log } from '$lib/diagnostics/log';
import { ReconnectNeededError, type SourceAdapter } from './types';
import { gdrive } from './gdrive/adapter';
import { initAuth, SignInProblem } from './gdrive/auth';
import { DriveError, problemFromDriveError, OFFLINE, type Problem } from './gdrive/errors';

export type { Problem };
export * from './types';
export { authState, account, tokenExpiresAt, reconnect, signOut, getClientId, hasFreshToken } from './gdrive/auth';
export { loadGis as preloadSignIn } from './gdrive/gis';
export { default as SourceSetup } from './gdrive/SetupWizard.svelte';

/** v0.1 has exactly one source. */
export const source: SourceAdapter = gdrive;

export async function initSources(): Promise<void> {
  await initAuth();
}

/** 'reconnect' means: show the Reconnect chip and retry after it's tapped. */
export function describeError(e: unknown): Problem | 'reconnect' {
  if (e instanceof ReconnectNeededError) return 'reconnect';
  if (e instanceof SignInProblem) return e.problem;
  if (e instanceof DriveError) return problemFromDriveError(e);
  if (e instanceof TypeError && !navigator.onLine) return OFFLINE;
  if (e instanceof TypeError) return { ...OFFLINE, message: `${OFFLINE.message} (${e.message})` };
  if ((e as Error)?.name === 'AbortError') return { code: 'aborted', title: 'Cancelled', message: 'Cancelled.' };
  return { code: 'unknown', title: 'Something went wrong', message: String((e as Error)?.message ?? e) };
}

/** Writes a small file to the hidden app folder and reads it back. */
export async function checkAppFolder(): Promise<string> {
  const name = 'shelf-check.json';
  const body = JSON.stringify({ check: crypto.randomUUID(), at: new Date().toISOString(), device: navigator.userAgent.slice(0, 80) });
  try {
    await source.appData.write(name, body);
    const back = await source.appData.read(name);
    const ok = back === body;
    const msg = ok ? 'App folder works: wrote and read back a test file.' : 'App folder answered, but the file read back was different.';
    log('app-folder', msg);
    return msg;
  } catch (e) {
    const p = describeError(e);
    const msg = p === 'reconnect' ? 'Reconnect first, then try again.' : `${p.title}: ${p.message}`;
    log('app-folder', `failed: ${msg}`);
    throw new Error(msg);
  }
}
