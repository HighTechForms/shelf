// Reading position per book, kept on the device (and synced through the
// hidden app folder by sync/progress.ts). The record matches SPEC.md
// "Syncing progress across devices".
import { writable } from 'svelte/store';
import { kvGet, kvSet, kvDelPrefix } from '$lib/storage/kv';
import { keys } from 'idb-keyval';

export interface Progress {
  /** Book key: `${sourceKind}:${fileId}` */
  book: string;
  title: string;
  /** 'epub' or 'pdf', so Continue reading can open it from any device. */
  format?: string;
  /** EPUB: a CFI. PDF: `page:12`. */
  position: string;
  /** 0–1 through the book. */
  percent: number;
  finished: boolean;
  /** ISO time; last write wins between devices. */
  updatedAt: string;
  /** Which device wrote it, for "You're further along on your phone". */
  device: string;
  /** Random id of the device that wrote it, to tell this device's own records apart. */
  deviceId?: string;
  /** Pending upload to the app folder (local only; never synced). */
  dirty?: boolean;
}

const KEY = (book: string) => `progress:${book}`;

/** Every book's progress, for the Library (progress rings, Continue reading). */
export const allProgress = writable<Map<string, Progress>>(new Map());

export async function loadProgress(): Promise<void> {
  const all = (await keys()).filter((k): k is string => typeof k === 'string' && k.startsWith('progress:'));
  const items = await Promise.all(all.map((k) => kvGet<Progress>(k)));
  allProgress.set(new Map(items.filter((p): p is Progress => !!p).map((p) => [p.book, p])));
}

export async function getProgress(book: string): Promise<Progress | undefined> {
  return kvGet<Progress>(KEY(book));
}

/** Store a record (from this device, or one pulled from another device). */
export async function putProgress(p: Progress): Promise<void> {
  await kvSet(KEY(p.book), p);
  allProgress.update((m) => new Map(m).set(p.book, p));
}

export async function forgetProgress(): Promise<void> {
  await kvDelPrefix('progress:');
  allProgress.set(new Map());
}

export function pdfPosition(page: number): string {
  return `page:${page}`;
}

export function pdfPage(position: string | undefined): number | undefined {
  const n = position?.startsWith('page:') ? Number(position.slice(5)) : NaN;
  return Number.isInteger(n) && n > 0 ? n : undefined;
}

/** This device's random id (kept in localStorage). */
export const deviceId: string = (() => {
  let id = localStorage.getItem('shelf:deviceId');
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem('shelf:deviceId', id);
  }
  return id;
})();

/** A short, human name for this device: "Android phone", "Windows PC"… */
export function deviceName(): string {
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return /Mobile/i.test(ua) ? 'Android phone' : 'Android tablet';
  if (/Windows/i.test(ua)) return 'Windows PC';
  if (/Mac OS X/i.test(ua)) return 'Mac';
  if (/CrOS/i.test(ua)) return 'Chromebook';
  if (/Linux/i.test(ua)) return 'Linux PC';
  return 'another device';
}

/**
 * Saves a book's position a moment after you stop turning pages, and at once
 * when the reader closes or the app goes to the background. Opening a book
 * isn't progress: nothing is saved until the position moves away from where
 * it opened, so a device that's behind never overwrites one that's ahead.
 */
export class ProgressRecorder {
  #book: string;
  #title: string;
  #format: string;
  #start: string | null = null;
  #pending: { position: string; percent: number } | null = null;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #onSaved?: (p: Progress) => void;

  constructor(book: string, title: string, format: string, onSaved?: (p: Progress) => void) {
    this.#book = book;
    this.#title = title;
    this.#format = format;
    this.#onSaved = onSaved;
    document.addEventListener('visibilitychange', this.#onHide);
    window.addEventListener('pagehide', this.#onHide);
  }

  #onHide = () => {
    if (document.visibilityState === 'hidden') this.flush();
  };

  /** Report where the reader is now. */
  at(position: string, percent: number): void {
    if (this.#start === null) {
      this.#start = position; // where the book opened
      return;
    }
    if (position === this.#start && !this.#pending) return;
    this.#pending = { position, percent };
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.flush(), 2000);
  }

  async flush(): Promise<void> {
    clearTimeout(this.#timer);
    const next = this.#pending;
    if (!next) return;
    this.#pending = null;
    const p: Progress = {
      book: this.#book,
      title: this.#title,
      format: this.#format,
      position: next.position,
      percent: Math.max(0, Math.min(1, next.percent)),
      finished: false,
      updatedAt: new Date().toISOString(),
      device: deviceName(),
      deviceId,
      dirty: true,
    };
    const old = await getProgress(this.#book);
    if (old?.finished) p.finished = true;
    await putProgress(p);
    this.#onSaved?.(p);
  }

  async close(): Promise<void> {
    document.removeEventListener('visibilitychange', this.#onHide);
    window.removeEventListener('pagehide', this.#onHide);
    await this.flush();
  }
}
