// Loads one folder level with error handling. If a token renewal needs a tap,
// it waits for Reconnect and then retries by itself.
import { authState, describeError, source, type Entry, type FolderRef, type Problem } from '$lib/sources';
import { recordChildren } from './trail';

export class Listing {
  entries = $state<Entry[]>([]);
  loading = $state(false);
  problem = $state<Problem | null>(null);
  waitingForReconnect = $state(false);

  #folder: FolderRef | null = null;
  #seq = 0;
  #unsub: (() => void) | null = null;

  constructor() {
    this.#unsub = authState.subscribe((s) => {
      if (s === 'signed-in' && this.waitingForReconnect && this.#folder) this.load(this.#folder);
    });
  }

  async load(folder: FolderRef): Promise<void> {
    this.#folder = folder;
    const seq = ++this.#seq;
    this.loading = true;
    this.problem = null;
    this.waitingForReconnect = false;
    try {
      const entries = await source.list(folder);
      if (seq !== this.#seq) return;
      recordChildren(folder.id, entries);
      this.entries = entries;
    } catch (e) {
      if (seq !== this.#seq) return;
      const p = describeError(e);
      if (p === 'reconnect') this.waitingForReconnect = true;
      else this.problem = p;
    } finally {
      if (seq === this.#seq) this.loading = false;
    }
  }

  destroy(): void {
    this.#unsub?.();
  }
}

export function formatSize(bytes?: number): string {
  if (bytes === undefined) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`;
}
