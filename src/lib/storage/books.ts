// Checked-out books: the files live in the Origin Private File System (OPFS),
// their details in IndexedDB. A book's identity is source kind + file id, so
// renaming or moving it in the cloud keeps the local copy (SPEC.md "Sources").
import { writable, get } from 'svelte/store';
import { kvGet, kvSet, kvDel, kvDelPrefix } from './kv';
import { log } from '$lib/diagnostics/log';

export interface LocalBook {
  /** `${sourceKind}:${fileId}` */
  key: string;
  fileId: string;
  name: string;
  format: string;
  size: number;
  /** Cloud version (checksum or revision) of the copy we hold. */
  version: string;
  savedAt: number;
  openedAt: number;
}

const DIR = 'books';
const META = (key: string) => `book:${key}`;
const INDEX = 'books:index';

/** Keys of every book on this device, for badges and offline greying. */
export const onDevice = writable<Set<string>>(new Set());

export const bookKey = (sourceKind: string, fileId: string) => `${sourceKind}:${fileId}`;
/** OPFS names can't hold ':' on every platform. */
const fileName = (key: string) => key.replace(/[^\w.-]/g, '_');

async function dir(): Promise<FileSystemDirectoryHandle> {
  const root = await navigator.storage.getDirectory();
  return root.getDirectoryHandle(DIR, { create: true });
}

export async function loadBooks(): Promise<void> {
  onDevice.set(new Set((await kvGet<string[]>(INDEX)) ?? []));
}

async function saveIndex(keys: Set<string>) {
  onDevice.set(new Set(keys));
  await kvSet(INDEX, [...keys]);
}

export async function localBook(key: string): Promise<LocalBook | undefined> {
  return kvGet<LocalBook>(META(key));
}

/** The stored file, or null if it's gone (say, the browser cleared storage). */
export async function readBook(key: string): Promise<File | null> {
  try {
    const handle = await (await dir()).getFileHandle(fileName(key));
    return await handle.getFile();
  } catch (e) {
    // The file is gone but the record says it's here: drop the record, so the
    // Library stops showing it as on this device.
    if ((e as Error)?.name === 'NotFoundError' && get(onDevice).has(key)) {
      await kvDel(META(key));
      const keys = get(onDevice);
      keys.delete(key);
      await saveIndex(keys);
    }
    return null;
  }
}

export async function saveBook(meta: Omit<LocalBook, 'savedAt' | 'openedAt'>, data: Blob): Promise<void> {
  await askForPersistentStorage();
  const handle = await (await dir()).getFileHandle(fileName(meta.key), { create: true });
  const out = await handle.createWritable();
  try {
    await out.write(data);
    await out.close();
  } catch (e) {
    await out.abort().catch(() => {});
    throw e;
  }
  const now = Date.now();
  await kvSet<LocalBook>(META(meta.key), { ...meta, savedAt: now, openedAt: now });
  const keys = get(onDevice);
  keys.add(meta.key);
  await saveIndex(keys);
}

export async function touchBook(key: string): Promise<void> {
  const meta = await localBook(key);
  if (meta) await kvSet<LocalBook>(META(key), { ...meta, openedAt: Date.now() });
}

export async function removeBook(key: string): Promise<void> {
  await (await dir()).removeEntry(fileName(key)).catch(() => {});
  await kvDel(META(key));
  const keys = get(onDevice);
  keys.delete(key);
  await saveIndex(keys);
}

/** Every book on the device, with its details. */
export async function listBooks(): Promise<LocalBook[]> {
  const metas = await Promise.all([...get(onDevice)].map((k) => localBook(k)));
  return metas.filter((m): m is LocalBook => !!m);
}

export async function removeAllBooks(): Promise<void> {
  const root = await navigator.storage.getDirectory();
  await root.removeEntry(DIR, { recursive: true }).catch(() => {});
  await kvDelPrefix('book:');
  await saveIndex(new Set());
  log('info', 'removed all downloaded books');
}

let asked = false;
/** So the system doesn't clear books under storage pressure (SPEC.md "Durability"). */
async function askForPersistentStorage(): Promise<void> {
  if (asked || !navigator.storage?.persist) return;
  asked = true;
  try {
    if (await navigator.storage.persisted()) return;
    const granted = await navigator.storage.persist();
    log('info', `persistent storage ${granted ? 'granted' : 'not granted'}`);
  } catch {
    /* the app works either way; a cleared book just downloads again */
  }
}
