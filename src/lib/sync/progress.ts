// Syncs reading positions through the hidden app folder: one small JSON file
// per book (SPEC.md "Syncing progress across devices"). Last write wins by
// updatedAt. Pull first, so a newer position from another device beats an
// older one waiting here; then push what this device has that's newer.
//
// Sync never asks for a token renewal by itself (that could pop up Google's
// window mid-book). It runs whenever the token is fresh: after the Library's
// renewal on your first tap, at startup within the hour, on coming back
// online and when the app returns to the front. Changes wait on the device
// until then.
import { source, hasFreshToken, tokenExpiresAt, type SourceAdapter } from '$lib/sources';
import { allProgress, getProgress, putProgress, type Progress } from '$lib/library/progress';
import { kvGet, kvSet } from '$lib/storage/kv';
import { log } from '$lib/diagnostics/log';
import { get } from 'svelte/store';

const PREFIX = 'progress-';
const SEEN_KEY = 'sync:progressSeen';
/** Pull everything at most this often; a push happens whenever there's news. */
const PULL_EVERY_MS = 60_000;

const fileFor = (book: string) => `${PREFIX}${book.replace(/[^\w.-]/g, '_')}.json`;

let running: Promise<void> | null = null;
let again = false;
let lastPull = 0;

export function initSync(): void {
  tokenExpiresAt.subscribe(() => syncSoon());
  window.addEventListener('online', () => syncSoon(true));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') syncSoon(true);
  });
}

/** Sync if we can do it without asking for a token renewal. */
export function syncSoon(pull = false): void {
  if (pull) lastPull = 0;
  if (!hasFreshToken() || !navigator.onLine) return;
  if (running) {
    again = true;
    return;
  }
  running = (async () => {
    try {
      do {
        again = false;
        if (Date.now() - lastPull > PULL_EVERY_MS) {
          lastPull = Date.now();
          await pullAll(source);
        }
        await pushDirty(source);
      } while (again && hasFreshToken());
    } catch (e) {
      log('info', `progress sync paused: ${(e as Error)?.message ?? e}`);
    } finally {
      running = null;
    }
  })();
}

/** Resolves when the current sync run (if any) has finished. */
export function syncIdle(): Promise<void> {
  return running ?? Promise.resolve();
}

/** Fetch one book's position now (when it opens), if that needs no renewal. */
export async function pullBook(book: string): Promise<void> {
  if (!hasFreshToken() || !navigator.onLine) return;
  try {
    const body = await source.appData.read(fileFor(book));
    if (body) await merge(parse(body));
  } catch (e) {
    log('info', `couldn’t fetch the synced position: ${(e as Error)?.message ?? e}`);
  }
}

function parse(body: string): Progress | null {
  try {
    const p = JSON.parse(body) as Progress;
    return typeof p?.book === 'string' && typeof p.position === 'string' && typeof p.updatedAt === 'string' ? p : null;
  } catch {
    return null;
  }
}

/** Keep whichever record is newer. */
async function merge(remote: Progress | null): Promise<void> {
  if (!remote) return;
  const local = await getProgress(remote.book);
  if (local && local.updatedAt >= remote.updatedAt) return;
  await putProgress({ ...remote, dirty: false });
}

async function pullAll(src: SourceAdapter): Promise<void> {
  const files = await src.appData.list(PREFIX);
  const seen = (await kvGet<Record<string, string>>(SEEN_KEY)) ?? {};
  for (const f of files) {
    if (seen[f.name] && seen[f.name] >= f.modified) continue;
    const body = await src.appData.read(f.name);
    if (body) await merge(parse(body));
    seen[f.name] = f.modified;
  }
  await kvSet(SEEN_KEY, seen);
}

async function pushDirty(src: SourceAdapter): Promise<void> {
  const dirty = [...get(allProgress).values()].filter((p) => p.dirty);
  for (const p of dirty) {
    const { dirty: _, ...record } = p;
    await src.appData.write(fileFor(p.book), JSON.stringify(record));
    // Clear the flag unless a newer position arrived while uploading.
    const now = await getProgress(p.book);
    if (now && now.updatedAt === p.updatedAt) await putProgress({ ...now, dirty: false });
  }
  if (dirty.length) log('info', `synced ${dirty.length} reading position${dirty.length === 1 ? '' : 's'}`);
}
