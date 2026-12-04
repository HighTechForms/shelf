import { describe, it, expect, beforeEach, vi } from 'vitest';
import { writable } from 'svelte/store';

// In-memory stand-ins for IndexedDB, the browser and the app folder.
const db = new Map<string, unknown>();
const remote = new Map<string, { body: string; modified: string }>();
let clock = 0;
const tick = () => new Date(Date.UTC(2026, 11, 4, 12, 0, ++clock)).toISOString();

vi.stubGlobal('localStorage', { getItem: () => 'this-device', setItem: () => {} });
vi.stubGlobal('navigator', { onLine: true, userAgent: 'Windows' });

vi.mock('$lib/storage/kv', () => ({
  kvGet: async (k: string) => structuredClone(db.get(k)),
  kvSet: async (k: string, v: unknown) => void db.set(k, structuredClone(v)),
  kvDel: async (k: string) => void db.delete(k),
  kvDelPrefix: async (p: string) => [...db.keys()].filter((k) => k.startsWith(p)).forEach((k) => db.delete(k)),
}));
vi.mock('idb-keyval', () => ({ keys: async () => [...db.keys()] }));
vi.mock('$lib/diagnostics/log', () => ({ log: () => {} }));
vi.mock('$lib/library/covers', () => ({ covers: writable(new Map()), putCover: async () => {} }));
vi.mock('$lib/sources', () => ({
  hasFreshToken: () => true,
  tokenExpiresAt: writable(null),
  source: {
    appData: {
      read: async (name: string) => remote.get(name)?.body ?? null,
      write: async (name: string, body: string) => void remote.set(name, { body, modified: tick() }),
      list: async (prefix: string) =>
        [...remote].filter(([n]) => n.startsWith(prefix)).map(([name, f]) => ({ name, modified: f.modified })),
    },
  },
}));

const { syncSoon, syncIdle, pullBook } = await import('./progress');
const { putProgress, getProgress, loadProgress } = await import('$lib/library/progress');
type P = import('$lib/library/progress').Progress;

const BOOK = 'gdrive:abc';
const FILE = 'progress-gdrive_abc.json';
const rec = (over: Partial<P>): P => ({
  book: BOOK, title: 'T', position: 'page:1', percent: 0, finished: false,
  updatedAt: tick(), device: 'Windows PC', deviceId: 'this-device', ...over,
});
const putRemote = (p: P) => remote.set(FILE, { body: JSON.stringify(p), modified: tick() });
const sync = async () => {
  syncSoon(true);
  await syncIdle();
};

beforeEach(async () => {
  db.clear();
  remote.clear();
  await loadProgress();
});

describe('progress sync', () => {
  it('uploads a position saved on this device, without the local dirty flag', async () => {
    await putProgress(rec({ position: 'page:5', dirty: true }));
    await sync();
    const up = JSON.parse(remote.get(FILE)!.body);
    expect(up.position).toBe('page:5');
    expect(up).not.toHaveProperty('dirty');
    expect((await getProgress(BOOK))?.dirty).toBe(false);
  });

  it('takes a newer position from another device', async () => {
    await putProgress(rec({ position: 'page:5' }));
    putRemote(rec({ position: 'page:40', percent: 0.5, device: 'Android phone', deviceId: 'phone' }));
    await sync();
    const p = await getProgress(BOOK);
    expect(p?.position).toBe('page:40');
    expect(p?.device).toBe('Android phone');
  });

  it('keeps and uploads a newer local position over an older remote one', async () => {
    putRemote(rec({ position: 'page:40', deviceId: 'phone' }));
    await putProgress(rec({ position: 'page:50', dirty: true }));
    await sync();
    expect((await getProgress(BOOK))?.position).toBe('page:50');
    expect(JSON.parse(remote.get(FILE)!.body).position).toBe('page:50');
  });

  it('lets a newer remote position win over an older unsynced local one', async () => {
    await putProgress(rec({ position: 'page:10', dirty: true }));
    putRemote(rec({ position: 'page:90', deviceId: 'phone' }));
    await sync();
    expect((await getProgress(BOOK))?.position).toBe('page:90');
    expect(JSON.parse(remote.get(FILE)!.body).position).toBe('page:90');
  });

  it('fetches one book when it opens', async () => {
    putRemote(rec({ position: 'page:7', deviceId: 'phone' }));
    await pullBook(BOOK);
    expect((await getProgress(BOOK))?.position).toBe('page:7');
  });

  it('ignores a broken file in the app folder', async () => {
    remote.set(FILE, { body: '{not json', modified: tick() });
    await putProgress(rec({ position: 'page:3' }));
    await sync();
    expect((await getProgress(BOOK))?.position).toBe('page:3');
  });
});
