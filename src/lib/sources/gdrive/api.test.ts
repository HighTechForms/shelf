import { describe, it, expect, vi, beforeEach } from 'vitest';

// api.ts pulls in auth (IndexedDB, GIS) and the log; stub them for these tests.
const getToken = vi.fn(async () => 'tok');
const invalidateToken = vi.fn(async () => {});
vi.mock('./auth', () => ({ getToken, invalidateToken }));
vi.mock('$lib/diagnostics/log', () => ({ log: vi.fn() }));

const { toEntries, sortEntries, listFolder, backoffMs } = await import('./api');

const FOLDER = 'application/vnd.google-apps.folder';

describe('toEntries', () => {
  it('keeps folders and EPUB, PDF, TXT and HTML files, drops everything else', () => {
    const entries = toEntries([
      { id: '1', name: 'History', mimeType: FOLDER },
      { id: '2', name: 'Dune.epub', mimeType: 'application/epub+zip', size: '1234', md5Checksum: 'abc', modifiedTime: 't' },
      { id: '3', name: 'Manual.PDF', mimeType: 'application/pdf', size: '99', version: '7' },
      { id: '4', name: 'notes.txt', mimeType: 'text/plain' },
      { id: '5', name: 'Shortcut to Books', mimeType: 'application/vnd.google-apps.shortcut' },
      { id: '6', name: 'Old.mobi', mimeType: 'application/octet-stream' },
      { id: '7', name: 'A doc', mimeType: 'application/vnd.google-apps.document' },
      { id: '8', name: 'Article.htm', mimeType: 'text/html' },
      { id: '9', name: 'page.XHTML', mimeType: 'application/xhtml+xml' },
    ]);
    expect(entries.map((e) => e.id)).toEqual(['1', '2', '3', '4', '8', '9']);
    expect(entries.slice(3).map((e) => e.format)).toEqual(['txt', 'html', 'html']);
    expect(entries[1]).toMatchObject({ kind: 'book', format: 'epub', size: 1234, version: 'abc' });
    expect(entries[2]).toMatchObject({ kind: 'book', format: 'pdf', version: '7' });
  });
});

describe('sortEntries', () => {
  it('puts folders first and sorts names naturally', () => {
    const e = (id: string, name: string, kind: 'folder' | 'book') => ({ id, name, kind, modified: '', version: '' });
    const sorted = sortEntries([e('a', 'Book 10.epub', 'book'), e('b', 'Zed', 'folder'), e('c', 'Book 2.epub', 'book'), e('d', 'alpha', 'folder')]);
    expect(sorted.map((x) => x.name)).toEqual(['alpha', 'Zed', 'Book 2.epub', 'Book 10.epub']);
  });
});

describe('backoffMs', () => {
  it('doubles each attempt, with jitter around the base', () => {
    expect(backoffMs(0, () => 0.5)).toBe(500);
    expect(backoffMs(3, () => 0.5)).toBe(4000);
    expect(backoffMs(1, () => 0)).toBe(750);
    expect(backoffMs(1, () => 1)).toBe(1250);
  });
});

describe('listFolder', () => {
  beforeEach(() => {
    getToken.mockClear();
    invalidateToken.mockClear();
  });

  it('follows nextPageToken and queries only non-trashed children', async () => {
    const urls: string[] = [];
    const pages = [
      { files: [{ id: '1', name: 'b.epub', mimeType: 'application/epub+zip' }], nextPageToken: 'p2' },
      { files: [{ id: '2', name: 'a.epub', mimeType: 'application/epub+zip' }] },
    ];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      urls.push(url);
      expect(new Headers(init.headers).get('Authorization')).toBe('Bearer tok');
      return new Response(JSON.stringify(pages.shift()), { status: 200 });
    }));
    const entries = await listFolder("Fol'der");
    expect(entries.map((e) => e.name)).toEqual(['a.epub', 'b.epub']);
    expect(urls).toHaveLength(2);
    const q = new URL(urls[0]).searchParams.get('q');
    expect(q).toBe("'Fol\\'der' in parents and trashed = false");
    expect(new URL(urls[1]).searchParams.get('pageToken')).toBe('p2');
  });

  it('renews once after a 401 and retries', async () => {
    const responses = [
      new Response(JSON.stringify({ error: { code: 401, message: 'Invalid Credentials' } }), { status: 401 }),
      new Response(JSON.stringify({ files: [] }), { status: 200 }),
    ];
    vi.stubGlobal('fetch', vi.fn(async () => responses.shift()!));
    await expect(listFolder('root')).resolves.toEqual([]);
    expect(invalidateToken).toHaveBeenCalledTimes(1);
    expect(getToken).toHaveBeenCalledTimes(2);
  });

  it('throws a DriveError for a disabled API without retrying', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      error: { code: 403, message: 'Drive API has not been used in project 1 before', errors: [{ reason: 'accessNotConfigured' }] },
    }), { status: 403 }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(listFolder('root')).rejects.toMatchObject({ name: 'DriveError', status: 403, reason: 'accessNotConfigured' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
