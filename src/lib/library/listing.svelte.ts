// Loads one folder level. The last listing is kept on the device, so a folder
// shows at once (and offline) while a fresh copy loads in the background.
//
// Refresh timing matters for sign-in: Google's token lasts an hour, and the
// browser only lets Shelf renew it right after a tap. So when the token has
// run out and a saved listing is on screen, the refresh waits for your first
// tap anywhere and renews then, silently, instead of showing Reconnect.
// With nothing saved to show, it asks straight away (and may need Reconnect),
// then retries by itself once you've reconnected.
import { authState, describeError, hasFreshToken, tokenExpiresAt, source, type Entry, type FolderRef, type Problem } from '$lib/sources';
import { kvGet, kvSet } from '$lib/storage/kv';
import { recordChildren } from './trail';

const KEY = (folderId: string) => `listing:${source.kind}:${folderId}`;

interface Saved {
  entries: Entry[];
  at: number;
}

export async function savedListing(folderId: string): Promise<Saved | undefined> {
  return kvGet<Saved>(KEY(folderId));
}

export class Listing {
  entries = $state<Entry[]>([]);
  /** A request to Drive is running. */
  loading = $state(false);
  /** Showing a saved listing; `savedAt` says from when. */
  fromSaved = $state(false);
  savedAt = $state(0);
  /** The refresh failed for lack of a connection; the saved list is shown. */
  offline = $state(false);
  problem = $state<Problem | null>(null);
  waitingForReconnect = $state(false);

  #folder: FolderRef | null = null;
  #seq = 0;
  #unsub: (() => void) | null = null;
  #cancelDeferred: (() => void) | null = null;

  constructor() {
    this.#unsub = authState.subscribe((s) => {
      if (s === 'signed-in' && this.waitingForReconnect && this.#folder) this.#refresh(this.#folder, this.#seq);
    });
  }

  async load(folder: FolderRef): Promise<void> {
    this.#folder = folder;
    const seq = ++this.#seq;
    this.#cancelDeferred?.();
    this.problem = null;
    this.offline = false;
    this.waitingForReconnect = false;
    this.loading = true; // until we know what to show

    const saved = await savedListing(folder.id);
    if (seq !== this.#seq) return;
    if (saved) {
      this.entries = saved.entries;
      this.fromSaved = true;
      this.savedAt = saved.at;
    } else {
      this.entries = [];
      this.fromSaved = false;
    }

    if (saved && !hasFreshToken()) {
      this.loading = false;
      this.#refreshOnFirstTap(folder, seq);
    } else await this.#refresh(folder, seq);
  }

  /** Reload from Drive now (the Refresh button: a tap, so renewal works). */
  refresh(): Promise<void> {
    if (!this.#folder) return Promise.resolve();
    this.#cancelDeferred?.();
    return this.#refresh(this.#folder, this.#seq);
  }

  #refreshOnFirstTap(folder: FolderRef, seq: number) {
    // pointerup and keydown are when the browser counts a "user activation".
    const go = () => {
      cancel();
      if (seq === this.#seq) this.#refresh(folder, seq);
    };
    // Or as soon as something else renews the token (say, opening a book).
    let unsubToken: (() => void) | null = null;
    const cancel = () => {
      window.removeEventListener('pointerup', go, true);
      window.removeEventListener('keydown', go, true);
      unsubToken?.();
      unsubToken = null;
      if (this.#cancelDeferred === cancel) this.#cancelDeferred = null;
    };
    window.addEventListener('pointerup', go, true);
    window.addEventListener('keydown', go, true);
    unsubToken = tokenExpiresAt.subscribe(() => {
      if (unsubToken && hasFreshToken()) go();
    });
    this.#cancelDeferred = cancel;
  }

  async #refresh(folder: FolderRef, seq: number): Promise<void> {
    this.loading = true;
    this.problem = null;
    this.waitingForReconnect = false;
    try {
      const entries = await source.list(folder);
      if (seq !== this.#seq) return;
      recordChildren(folder.id, entries);
      this.entries = entries;
      this.fromSaved = false;
      this.offline = false;
      await kvSet<Saved>(KEY(folder.id), { entries: $state.snapshot(entries) as Entry[], at: Date.now() });
    } catch (e) {
      if (seq !== this.#seq) return;
      const p = describeError(e);
      if (p === 'reconnect') this.waitingForReconnect = true;
      else if (p.code === 'offline' && this.fromSaved) this.offline = true;
      else this.problem = p;
    } finally {
      if (seq === this.#seq) this.loading = false;
    }
  }

  destroy(): void {
    this.#unsub?.();
    this.#cancelDeferred?.();
  }
}

export function formatSize(bytes?: number): string {
  if (bytes === undefined) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`;
}
