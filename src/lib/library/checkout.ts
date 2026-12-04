// Opening a book checks it out: the first open downloads it and keeps a copy
// on the device; later opens use that copy, offline too. When online and the
// cloud file has changed (its version differs), the new one is downloaded.
import { source } from '$lib/sources';
import { bookKey, localBook, readBook, saveBook, touchBook } from '$lib/storage/books';
import { log } from '$lib/diagnostics/log';
import { ensureCover } from './covers';
import { syncSoon } from '$lib/sync/progress';

export interface BookRef {
  id: string;
  name: string;
  format: string;
  size?: number;
  /** Version from the latest listing, if we have one. */
  version?: string;
}

export interface CheckoutOptions {
  signal?: AbortSignal;
  /** Called when a download starts (not when the copy on the device is used). */
  onDownload?: () => void;
  onProgress?: (loaded: number, total?: number) => void;
}

/** Thrown when the book isn't on the device and there's no connection. */
export class NotOnDeviceError extends Error {
  constructor() {
    super('This book isn’t on this device yet, and there’s no connection.');
    this.name = 'NotOnDeviceError';
  }
}

export async function checkOut(book: BookRef, opts: CheckoutOptions = {}): Promise<Blob> {
  const key = bookKey(source.kind, book.id);
  const local = await localBook(key);
  const changed = !!(local && book.version && local.version && book.version !== local.version);
  const localFile = local ? await readBook(key) : null;

  if (localFile && (!changed || !navigator.onLine)) {
    touchBook(key);
    return localFile;
  }
  if (!navigator.onLine) throw new NotOnDeviceError();

  if (changed) log('info', `book changed in the cloud; downloading again: ${book.name}`);
  opts.onDownload?.();
  let blob: Blob;
  try {
    blob = await source.download(
      { id: book.id, name: book.name, size: book.size },
      { signal: opts.signal, onProgress: opts.onProgress },
    );
  } catch (e) {
    // An older copy beats nothing when the new one can't be fetched.
    if (localFile && (e as Error)?.name !== 'AbortError') return localFile;
    throw e;
  }
  // Keep the copy in the background; reading can start right away.
  saveBook(
    { key, fileId: book.id, name: book.name, format: book.format, size: blob.size, version: book.version ?? local?.version ?? '' },
    blob,
  )
    .then(() => ensureCover(key))
    .then((made) => made && syncSoon(true))
    .catch((e) => log('info', `couldn’t keep a copy of ${book.name}: ${(e as Error)?.message ?? e}`));
  return blob;
}
