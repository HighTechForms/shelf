// Drive API v3 calls. Read-only on the user's files; writes go only to the
// hidden appDataFolder (CLAUDE.md hard rule 3).
import { log } from '$lib/diagnostics/log';
import { formatFromName, type Entry, type Account, type DownloadOptions } from '../types';
import { getToken, invalidateToken } from './auth';
import { DriveError, parseDriveError } from './errors';

const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER_MIME = 'application/vnd.google-apps.folder';
const MAX_RETRIES = 4;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Exponential back-off with jitter: ~0.5s, 1s, 2s, 4s. */
export function backoffMs(attempt: number, random = Math.random): number {
  return Math.round(500 * 2 ** attempt * (0.75 + random() * 0.5));
}

async function driveFetch(url: string, init: RequestInit = {}, why = 'Drive request'): Promise<Response> {
  let renewedAfter401 = false;
  for (let attempt = 0; ; attempt++) {
    const token = await getToken(why);
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${token}`);
    const res = await fetch(url, { ...init, headers });
    if (res.ok) return res;

    const body = await res.json().catch(() => null);
    const err = parseDriveError(res.status, body);
    if (err.isAuth && !renewedAfter401) {
      renewedAfter401 = true;
      await invalidateToken();
      continue;
    }
    if (err.retryable && attempt < MAX_RETRIES) {
      await sleep(backoffMs(attempt));
      continue;
    }
    log('api-error', `${res.status} ${err.reason}: ${err.message.slice(0, 160)}`);
    throw err;
  }
}

export async function about(): Promise<Account> {
  const res = await driveFetch(`${API}/about?fields=user(displayName,emailAddress)`, {}, 'account details');
  const data = (await res.json()) as { user?: { displayName?: string; emailAddress?: string } };
  return { name: data.user?.displayName ?? 'Google account', email: data.user?.emailAddress };
}

interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  md5Checksum?: string;
  version?: string;
}

/** Maps a raw Drive listing to Shelf entries: folders and supported books only.
 * Shortcuts, Google Docs and other files are ignored. */
export function toEntries(files: DriveFile[]): Entry[] {
  const out: Entry[] = [];
  for (const f of files) {
    const base = { id: f.id, name: f.name, modified: f.modifiedTime ?? '', version: f.md5Checksum ?? f.version ?? '' };
    if (f.mimeType === FOLDER_MIME) {
      out.push({ ...base, kind: 'folder' });
      continue;
    }
    const format = formatFromName(f.name);
    if (format) out.push({ ...base, kind: 'book', format, size: f.size ? Number(f.size) : undefined });
  }
  return out;
}

/** Natural sort, folders first. */
export function sortEntries(entries: Entry[]): Entry[] {
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  return [...entries].sort((a, b) =>
    a.kind !== b.kind ? (a.kind === 'folder' ? -1 : 1) : collator.compare(a.name, b.name),
  );
}

const escapeQ = (s: string) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");

export async function listFolder(folderId: string): Promise<Entry[]> {
  const files: DriveFile[] = [];
  let pageToken: string | undefined;
  do {
    const params = new URLSearchParams({
      q: `'${escapeQ(folderId)}' in parents and trashed = false`,
      fields: 'nextPageToken, files(id, name, mimeType, size, modifiedTime, md5Checksum, version)',
      pageSize: '1000',
      spaces: 'drive',
    });
    if (pageToken) params.set('pageToken', pageToken);
    const res = await driveFetch(`${API}/files?${params}`, {}, 'open folder');
    const data = (await res.json()) as { files?: DriveFile[]; nextPageToken?: string };
    files.push(...(data.files ?? []));
    pageToken = data.nextPageToken;
  } while (pageToken);
  return sortEntries(toEntries(files));
}

export async function downloadFile(fileId: string, opts: DownloadOptions = {}): Promise<Blob> {
  const headers: Record<string, string> = {};
  if (opts.range) headers.Range = `bytes=${opts.range[0]}-${opts.range[1]}`;
  const res = await driveFetch(
    `${API}/files/${encodeURIComponent(fileId)}?alt=media`,
    { headers, signal: opts.signal },
    'download book',
  );
  const total = Number(res.headers.get('Content-Length')) || undefined;
  if (!res.body || !opts.onProgress) return res.blob();

  const reader = res.body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let loaded = 0;
  opts.onProgress(0, total);
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.byteLength;
    opts.onProgress(loaded, total);
  }
  return new Blob(chunks, { type: res.headers.get('Content-Type') ?? 'application/octet-stream' });
}

// --- Hidden app-data folder -------------------------------------------------

/** File ids by name, so a write is one call once the file is known. */
const appIds = new Map<string, string>();

/** Files in the app folder whose names start with `prefix`. */
export async function appDataList(prefix: string): Promise<{ name: string; modified: string }[]> {
  const out: { name: string; modified: string }[] = [];
  let pageToken = '';
  do {
    const params = new URLSearchParams({
      q: `name contains '${escapeQ(prefix)}' and trashed = false`,
      spaces: 'appDataFolder',
      fields: 'nextPageToken, files(id, name, modifiedTime)',
      pageSize: '1000',
    });
    if (pageToken) params.set('pageToken', pageToken);
    const res = await driveFetch(`${API}/files?${params}`, {}, 'app folder');
    const data = (await res.json()) as { nextPageToken?: string; files?: { id: string; name: string; modifiedTime?: string }[] };
    for (const f of data.files ?? []) {
      if (!f.name.startsWith(prefix)) continue; // 'contains' matches anywhere
      appIds.set(f.name, f.id);
      out.push({ name: f.name, modified: f.modifiedTime ?? '' });
    }
    pageToken = data.nextPageToken ?? '';
  } while (pageToken);
  return out;
}

async function findAppFile(name: string): Promise<string | null> {
  const known = appIds.get(name);
  if (known) return known;
  const params = new URLSearchParams({
    q: `name = '${escapeQ(name)}' and trashed = false`,
    spaces: 'appDataFolder',
    fields: 'files(id)',
    pageSize: '1',
  });
  const res = await driveFetch(`${API}/files?${params}`, {}, 'app folder');
  const data = (await res.json()) as { files?: { id: string }[] };
  const id = data.files?.[0]?.id ?? null;
  if (id) appIds.set(name, id);
  return id;
}

export async function appDataRead(name: string): Promise<string | null> {
  const id = await findAppFile(name);
  if (!id) return null;
  try {
    const res = await driveFetch(`${API}/files/${id}?alt=media`, {}, 'app folder');
    return await res.text();
  } catch (e) {
    if (e instanceof DriveError && e.status === 404) appIds.delete(name);
    throw e;
  }
}

export async function appDataWrite(name: string, body: string): Promise<void> {
  const id = await findAppFile(name);
  if (id) {
    try {
      await driveFetch(`${UPLOAD}/files/${id}?uploadType=media`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body,
      }, 'app folder');
      return;
    } catch (e) {
      // Deleted elsewhere since we cached its id: create it again below.
      if (!(e instanceof DriveError && e.status === 404)) throw e;
      appIds.delete(name);
    }
  }
  const boundary = `shelf${crypto.randomUUID().replace(/-/g, '')}`;
  const metadata = JSON.stringify({ name, parents: ['appDataFolder'], mimeType: 'application/json' });
  const multipart =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
    `--${boundary}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${boundary}--`;
  const res = await driveFetch(`${UPLOAD}/files?uploadType=multipart&fields=id`, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body: multipart,
  }, 'app folder');
  const created = (await res.json().catch(() => null)) as { id?: string } | null;
  if (created?.id) appIds.set(name, created.id);
}

export { DriveError };
