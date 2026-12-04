// Local sign-in log. Gate 1 asks whether sign-in holds up for a week of real
// use; this log is the evidence. It stays on the device and is never sent
// anywhere. Tokens are never written here.
import { writable } from 'svelte/store';
import { kvGet, kvSet } from '$lib/storage/kv';

export type LogKind =
  | 'sign-in'          // interactive sign-in finished
  | 'renew-ok'         // token renewed without the user doing anything visible
  | 'renew-blocked'    // the browser blocked a silent renewal (no user gesture)
  | 'renew-failed'     // Google refused or the popup was closed
  | 'reconnect'        // user tapped Reconnect
  | 'token-expired'    // a token reached its expiry without being renewed
  | 'api-error'        // a Drive call failed
  | 'app-folder'       // app-data folder check
  | 'sign-out'
  | 'app-start'
  | 'info';

export interface LogEntry {
  at: string;          // ISO time
  kind: LogKind;
  detail: string;
  ctx: string;         // "standalone|browser, visible|hidden"
}

const KEY = 'log:entries';
const MAX = 1000;

export const logEntries = writable<LogEntry[]>([]);

let cache: LogEntry[] | null = null;
let queue: Promise<void> = Promise.resolve();

function context(): string {
  if (typeof window === 'undefined') return '';
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches ? 'installed' : 'browser';
  return `${standalone}, ${document.visibilityState}`;
}

async function load(): Promise<LogEntry[]> {
  if (!cache) {
    cache = (await kvGet<LogEntry[]>(KEY)) ?? [];
    logEntries.set(cache);
  }
  return cache;
}

export function log(kind: LogKind, detail = ''): void {
  const entry: LogEntry = { at: new Date().toISOString(), kind, detail, ctx: context() };
  queue = queue.then(async () => {
    const entries = await load();
    entries.push(entry);
    if (entries.length > MAX) entries.splice(0, entries.length - MAX);
    await kvSet(KEY, entries);
    logEntries.set([...entries]);
  }).catch(() => {});
}

export async function loadLog(): Promise<void> {
  await load();
}

export async function clearLog(): Promise<void> {
  cache = [];
  await kvSet(KEY, cache);
  logEntries.set([]);
}

export function formatLog(entries: LogEntry[]): string {
  return entries.map((e) => `${e.at}\t${e.kind}\t${e.ctx}\t${e.detail}`).join('\n');
}
