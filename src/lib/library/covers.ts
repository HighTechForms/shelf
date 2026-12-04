// Book covers: a small JPEG made on the device from the book itself (an
// EPUB's cover image, a PDF's first page) once it has been downloaded. Kept
// in IndexedDB and copied to the hidden app folder, so other devices show it
// without downloading the book. Books never opened anywhere get a title card
// in the Library until v1.0 looks covers up on Open Library.
import { writable, get } from 'svelte/store';
import { keys } from 'idb-keyval';
import { kvGet, kvSet, kvDelPrefix } from '$lib/storage/kv';
import { readBook, localBook } from '$lib/storage/books';
import { log } from '$lib/diagnostics/log';

/** Cover data URLs by book key. */
export const covers = writable<Map<string, string>>(new Map());

const KEY = (book: string) => `cover:${book}`;
const WIDTH = 240;
/** Books whose cover couldn't be made, so we don't keep retrying this session. */
const failed = new Set<string>();

export async function loadCovers(): Promise<void> {
  const all = (await keys()).filter((k): k is string => typeof k === 'string' && k.startsWith('cover:'));
  const entries = await Promise.all(all.map(async (k) => [k.slice(6), await kvGet<string>(k)] as const));
  covers.set(new Map(entries.filter((e): e is readonly [string, string] => !!e[1])));
}

/** Store a cover (made here, or pulled from another device). */
export async function putCover(book: string, dataUrl: string): Promise<void> {
  if (!dataUrl.startsWith('data:image/')) return;
  await kvSet(KEY(book), dataUrl);
  covers.update((m) => new Map(m).set(book, dataUrl));
}

export async function forgetCovers(): Promise<void> {
  await kvDelPrefix('cover:');
  covers.set(new Map());
}

let queue: Promise<unknown> = Promise.resolve();

/** Make a cover for a book on this device, one at a time, if it has none.
 * Resolves to the new cover, or null. */
export function ensureCover(book: string): Promise<string | null> {
  if (get(covers).has(book) || failed.has(book)) return Promise.resolve(null);
  const job = queue.then(async () => {
    if (get(covers).has(book) || failed.has(book)) return null;
    const meta = await localBook(book);
    const file = await readBook(book);
    if (!meta || !file) return null;
    // Text and web pages have no cover; they keep a title card.
    if (meta.format !== 'epub' && meta.format !== 'pdf') {
      failed.add(book);
      return null;
    }
    try {
      const url = meta.format === 'pdf' ? await pdfCover(file) : await epubCover(file);
      if (!url) {
        failed.add(book);
        return null;
      }
      await putCover(book, url);
      return url;
    } catch (e) {
      failed.add(book);
      log('info', `couldn’t make a cover for ${meta.name}: ${(e as Error)?.message ?? e}`);
      return null;
    }
  });
  queue = job.catch(() => {});
  return job;
}

async function epubCover(file: Blob): Promise<string | null> {
  const { makeBook } = await import('$foliate/view.js');
  const book = await makeBook(new File([file], 'book.epub', { type: 'application/epub+zip' }));
  let image: Blob | null = null;
  try {
    image = (await book.getCover?.()) ?? null;
    // Some books name a cover page (XHTML) rather than the image itself.
    if (image && !image.type.startsWith('image/')) image = await imageInPage(book, image);
  } finally {
    book.destroy?.();
  }
  if (!image) return null;
  const bitmap = await createImageBitmap(image);
  try {
    return toJpeg(bitmap.width, bitmap.height, (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h));
  } finally {
    bitmap.close();
  }
}

/** The first picture in a cover page, loaded from the book. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function imageInPage(book: any, page: Blob): Promise<Blob | null> {
  const doc = new DOMParser().parseFromString(await page.text(), 'application/xhtml+xml');
  const el = doc.querySelector('img[src], image');
  const src = el?.getAttribute('src') ?? el?.getAttribute('href') ?? el?.getAttributeNS('http://www.w3.org/1999/xlink', 'href');
  const pageHref: string | undefined = book.resources?.cover?.href;
  if (!src || !pageHref) return null;
  const href = decodeURI(new URL(src, `https://book/${pageHref}`).pathname.slice(1));
  const item = book.resources?.manifest?.find((m: { href: string }) => m.href === href);
  const data = await book.loadBlob(href);
  return data ? new Blob([data], { type: item?.mediaType ?? 'image/jpeg' }) : null;
}

async function pdfCover(file: Blob): Promise<string | null> {
  const { firstPageImage } = await import('$lib/reader/pdf');
  return firstPageImage(new Uint8Array(await file.arrayBuffer()), WIDTH);
}

function toJpeg(w: number, h: number, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void): string {
  const scale = Math.min(1, WIDTH / w);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  draw(ctx, canvas.width, canvas.height);
  const url = canvas.toDataURL('image/jpeg', 0.8);
  canvas.width = canvas.height = 0;
  return url;
}
