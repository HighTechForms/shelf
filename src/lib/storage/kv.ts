// Small typed wrapper over idb-keyval. All of Shelf's IndexedDB data lives in
// one store; keys are namespaced ("config:", "gdrive:", "log:" ...).
import { get, set, del, keys, delMany } from 'idb-keyval';

export async function kvGet<T>(key: string): Promise<T | undefined> {
  return get<T>(key);
}

export async function kvSet<T>(key: string, value: T): Promise<void> {
  await set(key, value);
}

export async function kvDel(key: string): Promise<void> {
  await del(key);
}

/** Delete every key that starts with `prefix`. */
export async function kvDelPrefix(prefix: string): Promise<void> {
  const all = await keys();
  await delMany(all.filter((k) => typeof k === 'string' && k.startsWith(prefix)));
}
