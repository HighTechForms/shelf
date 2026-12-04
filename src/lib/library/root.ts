// The chosen root folder (e.g. Books/) for the source.
import { writable } from 'svelte/store';
import { kvGet, kvSet, kvDel } from '$lib/storage/kv';
import type { FolderRef } from '$lib/sources';

const KEY = 'library:root';

export const rootFolder = writable<FolderRef | null>(null);

export async function loadRoot(): Promise<void> {
  rootFolder.set((await kvGet<FolderRef>(KEY)) ?? null);
}

export async function setRoot(folder: FolderRef): Promise<void> {
  await kvSet(KEY, folder);
  rootFolder.set(folder);
}

export async function clearRoot(): Promise<void> {
  await kvDel(KEY);
  rootFolder.set(null);
}
