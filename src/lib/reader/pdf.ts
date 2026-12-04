// Basic PDF viewer over PDF.js (pulled into v0.1 so Gate 1 can be real use).
// Two views over one loaded document:
//  - paged: one page per screen, scaled to fit, turned like an EPUB
//    (tap the sides, swipe, keys); neighbours are drawn ahead for fast turns.
//  - scroll: pages in one vertical scroll fitted to the width; only pages
//    near the screen have a canvas, so long PDFs stay light on memory.
// No zoom, text layer, links or saved position yet.
import { getDocument, GlobalWorkerOptions, PasswordException, InvalidPDFException, RenderingCancelledException } from 'pdfjs-dist';
import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = workerUrl;

/** Data files PDF.js fetches on demand (see pdfjsAssets in vite.config.ts). */
const ASSETS = `${import.meta.env.BASE_URL}pdfjs/`;

/** Widest a page gets in scroll mode on a big screen, in CSS pixels. */
const MAX_PAGE_WIDTH = 900;
/** Android Chrome gives up on canvases much past ~16 million pixels. */
const MAX_CANVAS_PIXELS = 16_000_000;
/** How far beyond the screen (in screen heights) scroll mode draws ahead. */
const PRELOAD_SCREENS = 1;
/** A horizontal move this long (px) is a swipe, not a tap. */
const SWIPE_MIN = 40;
/** The Reader sets these on the container to theme PDFs: the colour behind
 * pages, and `invert(1) hue-rotate(180deg)` for "dark pages". */
const BACKDROP = 'var(--pdf-backdrop, #e7e3da)';
const PAGE_FILTER = 'filter:var(--pdf-filter, none)';

export type PdfMode = 'paged' | 'scroll';

export interface PdfReader {
  /** Switch views, staying on the same page. */
  setMode(mode: PdfMode): void;
  /** Go to a page, 1-based. */
  goToPage(page: number): void;
  /** The PDF's own bookmarks, if it has any, flattened with their depth. */
  outline(): Promise<OutlineItem[]>;
  destroy(): void;
}

export interface OutlineItem {
  label: string;
  /** 1-based. */
  page: number;
  depth: number;
}

export interface PdfOptions {
  mode?: PdfMode;
  /** Page to open at, 1-based. */
  startPage?: number;
  /** Tap in the middle third of the screen. */
  onCenterTap?: () => void;
  onPage?: (page: number, total: number) => void;
  onKey?: (e: KeyboardEvent) => void;
}

/** A problem a person can act on, rather than a stack trace. */
export class PdfOpenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PdfOpenError';
  }
}

interface Ctx {
  doc: PDFDocumentProxy;
  total: number;
  container: HTMLElement;
  opts: PdfOptions;
  defaultRatio: number;
}

interface PdfView {
  /** Current page, 1-based. */
  page(): number;
  goTo(page: number): void;
  /** Handle a key; return false to let the reader see it. */
  key(ev: KeyboardEvent): boolean;
  destroy(): void;
}

function load(data: Uint8Array) {
  return getDocument({
    data,
    cMapUrl: `${ASSETS}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${ASSETS}standard_fonts/`,
    iccUrl: `${ASSETS}iccs/`,
    wasmUrl: `${ASSETS}wasm/`,
    enableXfa: false,
    isOffscreenCanvasSupported: true,
  });
}

/** Page 1 as a small JPEG data URL, for the Library's cover. */
export async function firstPageImage(data: Uint8Array, width: number): Promise<string | null> {
  const loading = load(data);
  try {
    const doc = await loading.promise;
    const page = await doc.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: width / base.width });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    await page.render({ canvas, viewport }).promise;
    const url = canvas.toDataURL('image/jpeg', 0.8);
    canvas.width = canvas.height = 0;
    return url;
  } catch {
    return null;
  } finally {
    loading.destroy();
  }
}

export async function openPdf(container: HTMLElement, data: Uint8Array, opts: PdfOptions = {}): Promise<PdfReader> {
  const loading = load(data);

  let doc: PDFDocumentProxy;
  try {
    doc = await loading.promise;
  } catch (e) {
    loading.destroy();
    if (e instanceof PasswordException) throw new PdfOpenError('This PDF is password-protected. Shelf can’t open protected PDFs yet.');
    if (e instanceof InvalidPDFException) throw new PdfOpenError('This file doesn’t look like a valid PDF. It may be damaged or incomplete.');
    throw e;
  }

  const first = (await doc.getPage(1)).getViewport({ scale: 1 });
  const ctx: Ctx = { doc, total: doc.numPages, container, opts, defaultRatio: first.height / first.width };

  let mode: PdfMode = opts.mode ?? 'paged';
  const start = Math.max(1, Math.min(ctx.total, opts.startPage ?? 1));
  let view: PdfView = mode === 'paged' ? pagedView(ctx, start) : scrollView(ctx, start);

  const onKey = (ev: KeyboardEvent) => {
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (view.key(ev)) ev.preventDefault();
    else opts.onKey?.(ev);
  };
  window.addEventListener('keydown', onKey);

  return {
    setMode(next) {
      if (next === mode) return;
      mode = next;
      const page = view.page();
      view.destroy();
      view = next === 'paged' ? pagedView(ctx, page) : scrollView(ctx, page);
    },
    goToPage(page) {
      view.goTo(Math.max(1, Math.min(ctx.total, page)));
    },
    async outline() {
      const out: OutlineItem[] = [];
      try {
        await walkOutline(doc, (await doc.getOutline()) ?? [], 0, out);
      } catch {
        /* a broken outline just means no bookmarks */
      }
      return out;
    },
    destroy() {
      window.removeEventListener('keydown', onKey);
      view.destroy();
      loading.destroy();
    },
  };
}

type OutlineNode = { title: string; dest: string | unknown[] | null; items?: OutlineNode[] };

async function walkOutline(doc: PDFDocumentProxy, nodes: OutlineNode[], depth: number, out: OutlineItem[]) {
  for (const n of nodes) {
    const page = await destPage(doc, n.dest);
    if (page) out.push({ label: n.title?.trim() || 'Untitled', page, depth });
    if (n.items?.length) await walkOutline(doc, n.items, page ? depth + 1 : depth, out);
  }
}

/** The 1-based page a bookmark points at, or null (say, a link to a website). */
async function destPage(doc: PDFDocumentProxy, dest: string | unknown[] | null): Promise<number | null> {
  try {
    const explicit = typeof dest === 'string' ? await doc.getDestination(dest) : dest;
    const target = explicit?.[0];
    if (typeof target === 'number') return target + 1;
    if (target && typeof target === 'object') return (await doc.getPageIndex(target as never)) + 1;
  } catch {
    /* fall through */
  }
  return null;
}

// ----- Shared drawing -----

/** Draw a page into a new canvas at `cssWidth` CSS pixels wide. */
function drawPage(page: PDFPageProxy, cssWidth: number): { canvas: HTMLCanvasElement; task: RenderTask } {
  const base = page.getViewport({ scale: 1 });
  let scale = (cssWidth * (window.devicePixelRatio || 1)) / base.width;
  const pixels = base.width * base.height * scale * scale;
  if (pixels > MAX_CANVAS_PIXELS) scale *= Math.sqrt(MAX_CANVAS_PIXELS / pixels);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
  return { canvas, task: page.render({ canvas, viewport }) };
}

/** Free a canvas's bitmap now rather than whenever GC gets to it. */
function freeCanvas(canvas: HTMLCanvasElement | null | undefined) {
  if (!canvas) return;
  canvas.width = canvas.height = 0;
  canvas.remove();
}

function isCancel(e: unknown) {
  return e instanceof RenderingCancelledException;
}

type Zone = 'prev' | 'next' | 'menu';
function zoneIn(el: HTMLElement, x: number): Zone {
  const box = el.getBoundingClientRect();
  const f = (x - box.left) / (box.width || 1);
  return f < 1 / 3 ? 'prev' : f > 2 / 3 ? 'next' : 'menu';
}

function makeSurface(ctx: Ctx, extra: string): HTMLDivElement {
  const el = document.createElement('div');
  el.style.cssText = [
    'position:absolute', 'inset:0', `background:${BACKDROP}`,
    '-webkit-user-select:none', 'user-select:none', extra,
  ].join(';');
  ctx.container.append(el);
  return el;
}

// ----- Paged view: one page per screen, fitted -----

function pagedView(ctx: Ctx, startPage: number): PdfView {
  const { doc, total, opts } = ctx;
  const stage = makeSurface(ctx, 'display:flex;align-items:center;justify-content:center;overflow:hidden;touch-action:none');
  const frame = document.createElement('div');
  frame.style.cssText = `position:relative;flex:none;background:#fff;box-shadow:0 1px 4px rgb(0 0 0 / 0.2);${PAGE_FILTER}`;
  stage.append(frame);

  interface Drawn { canvas: HTMLCanvasElement; w: number; h: number }
  interface Pending { task: RenderTask | null; promise: Promise<Drawn | null>; cancelled: boolean }
  /** Drawn pages for the current stage size: the current one and its neighbours. */
  const drawn = new Map<number, Drawn>();
  const pending = new Map<number, Pending>();
  let sizeKey = '';
  let index = Math.max(0, Math.min(total, startPage) - 1);
  let shown = -1;
  let seq = 0;
  let destroyed = false;

  function fitBox() {
    const w = stage.clientWidth, h = stage.clientHeight;
    const pad = Math.min(w, h) < 600 ? 4 : 16;
    return { w: Math.max(50, w - pad * 2), h: Math.max(50, h - pad * 2), key: `${w}x${h}` };
  }

  function prepare(i: number): Promise<Drawn | null> {
    const have = drawn.get(i);
    if (have) return Promise.resolve(have);
    const running = pending.get(i);
    if (running) return running.promise;
    const job: Pending = { task: null, cancelled: false, promise: Promise.resolve(null) };
    job.promise = (async () => {
      try {
        const page = await doc.getPage(i + 1);
        if (destroyed || job.cancelled) return null;
        const box = fitBox();
        const base = page.getViewport({ scale: 1 });
        const s = Math.min(box.w / base.width, box.h / base.height);
        const w = Math.floor(base.width * s), h = Math.floor(base.height * s);
        const { canvas, task } = drawPage(page, w);
        job.task = task;
        await task.promise;
        if (destroyed || job.cancelled || box.key !== sizeKey) {
          freeCanvas(canvas);
          return null;
        }
        const d = { canvas, w, h };
        drawn.set(i, d);
        return d;
      } catch (e) {
        if (!isCancel(e)) console.warn(`PDF page ${i + 1} failed to draw`, e);
        return null;
      } finally {
        if (pending.get(i) === job) pending.delete(i);
      }
    })();
    pending.set(i, job);
    return job.promise;
  }

  /** Keep only the current page and its neighbours. */
  function prune() {
    const keep = (i: number) => Math.abs(i - index) <= 1;
    for (const [i, d] of drawn) {
      if (!keep(i) && i !== shown) {
        freeCanvas(d.canvas);
        drawn.delete(i);
      }
    }
    for (const [i, job] of pending) {
      if (!keep(i)) {
        job.cancelled = true;
        job.task?.cancel();
      }
    }
  }

  async function show(i: number) {
    index = Math.max(0, Math.min(total - 1, i));
    opts.onPage?.(index + 1, total);
    const mine = ++seq;
    prune();
    const d = await prepare(index);
    if (destroyed || mine !== seq) return;
    if (d) {
      frame.style.width = `${d.w}px`;
      frame.style.height = `${d.h}px`;
      if (shown !== index) {
        frame.replaceChildren(d.canvas);
        shown = index;
        prune();
      }
    }
    // Draw ahead so the next turn is instant.
    if (index + 1 < total) prepare(index + 1);
    if (index > 0) prepare(index - 1);
  }

  function turn(by: number) {
    const next = Math.max(0, Math.min(total - 1, index + by));
    if (next !== index) show(next);
  }

  function relayout() {
    const box = fitBox();
    if (box.key === sizeKey) return;
    sizeKey = box.key;
    // Everything drawn so far is the wrong size now.
    for (const job of pending.values()) {
      job.cancelled = true;
      job.task?.cancel();
    }
    for (const [i, d] of drawn) if (i !== shown) freeCanvas(d.canvas);
    const current = drawn.get(shown);
    drawn.clear();
    // Keep showing the old drawing (stretched) until the new one is ready.
    if (current) {
      const r = current.h / current.w;
      const w = Math.min(box.w, box.h / r);
      frame.style.width = `${w}px`;
      frame.style.height = `${w * r}px`;
    }
    shown = -1;
    show(index).then(() => {
      if (current && !frame.contains(current.canvas)) freeCanvas(current.canvas);
    });
  }

  // Sizes start from page 1 so the frame isn't empty while the first page draws.
  {
    const box = fitBox();
    sizeKey = box.key;
    const w = Math.min(box.w, box.h / ctx.defaultRatio);
    frame.style.width = `${w}px`;
    frame.style.height = `${w * ctx.defaultRatio}px`;
  }
  show(index);

  const resizer = new ResizeObserver(() => relayout());
  resizer.observe(stage);

  // Taps and swipes. touch-action:none keeps the browser from scrolling or
  // zooming; a tap still produces a click, a swipe doesn't.
  let sx = 0, sy = 0, tracking = false;
  const onTouchStart = (ev: TouchEvent) => {
    tracking = ev.touches.length === 1;
    sx = ev.touches[0]?.clientX ?? 0;
    sy = ev.touches[0]?.clientY ?? 0;
  };
  const onTouchEnd = (ev: TouchEvent) => {
    if (!tracking) return;
    tracking = false;
    const t = ev.changedTouches[0];
    if (!t) return;
    const dx = t.clientX - sx, dy = t.clientY - sy;
    if (Math.abs(dx) >= SWIPE_MIN && Math.abs(dx) > Math.abs(dy)) turn(dx < 0 ? 1 : -1);
  };
  const onClick = (ev: MouseEvent) => {
    const zone = zoneIn(stage, ev.clientX);
    if (zone === 'menu') opts.onCenterTap?.();
    else turn(zone === 'next' ? 1 : -1);
  };
  const onMove = (ev: MouseEvent) => {
    stage.style.cursor = zoneIn(stage, ev.clientX) === 'menu' ? 'default' : 'pointer';
  };
  stage.addEventListener('touchstart', onTouchStart, { passive: true });
  stage.addEventListener('touchend', onTouchEnd);
  stage.addEventListener('click', onClick);
  stage.addEventListener('mousemove', onMove);

  return {
    page: () => index + 1,
    goTo: (page) => show(page - 1),
    key(ev) {
      switch (ev.key) {
        case 'ArrowRight': case 'ArrowDown': case 'PageDown': turn(1); return true;
        case 'ArrowLeft': case 'ArrowUp': case 'PageUp': turn(-1); return true;
        case ' ': turn(ev.shiftKey ? -1 : 1); return true;
        case 'Home': show(0); return true;
        case 'End': show(total - 1); return true;
        default: return false;
      }
    },
    destroy() {
      destroyed = true;
      resizer.disconnect();
      for (const job of pending.values()) job.task?.cancel();
      for (const d of drawn.values()) freeCanvas(d.canvas);
      drawn.clear();
      stage.remove();
    },
  };
}

// ----- Scroll view: all pages in one column, fitted to the width -----

interface PageSlot {
  el: HTMLDivElement;
  /** Height / width, from page 1 until this page's own size is known. */
  ratio: number;
  known: boolean;
  canvas: HTMLCanvasElement | null;
  task: RenderTask | null;
  /** Page width (CSS px) the current canvas was drawn for. */
  drawnWidth: number;
}

function scrollView(ctx: Ctx, startPage: number): PdfView {
  const { doc, total, opts } = ctx;
  const scroller = makeSurface(ctx, 'overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;touch-action:pan-y;overflow-anchor:auto');
  const column = document.createElement('div');
  column.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:8px;padding:8px 0';
  scroller.append(column);

  const slots: PageSlot[] = [];
  for (let i = 0; i < total; i++) {
    const el = document.createElement('div');
    el.dataset.page = String(i + 1);
    el.style.cssText = `position:relative;flex:none;background:#fff;box-shadow:0 1px 3px rgb(0 0 0 / 0.18);${PAGE_FILTER}`;
    column.append(el);
    slots.push({ el, ratio: ctx.defaultRatio, known: false, canvas: null, task: null, drawnWidth: 0 });
  }

  let pageWidth = 0;
  function layout() {
    const w = scroller.clientWidth;
    const pad = w < 600 ? 0 : 16;
    pageWidth = Math.max(100, Math.min(MAX_PAGE_WIDTH, w - pad * 2));
    for (const s of slots) sizeSlot(s);
  }
  function sizeSlot(s: PageSlot) {
    s.el.style.width = `${pageWidth}px`;
    s.el.style.height = `${Math.round(pageWidth * s.ratio)}px`;
  }

  const near = new Set<number>();
  let destroyed = false;

  async function draw(index: number) {
    const s = slots[index];
    if (destroyed || !near.has(index) || (s.canvas && s.drawnWidth === pageWidth) || s.task) return;
    const page = await doc.getPage(index + 1);
    if (destroyed || !near.has(index) || s.task) return;
    if (!s.known) {
      const base = page.getViewport({ scale: 1 });
      s.known = true;
      s.ratio = base.height / base.width;
      sizeSlot(s);
    }
    const width = pageWidth;
    const { canvas, task } = drawPage(page, width);
    s.task = task;
    try {
      await task.promise;
    } catch (e) {
      if (!isCancel(e)) console.warn(`PDF page ${index + 1} failed to draw`, e);
      freeCanvas(canvas);
      return;
    } finally {
      if (s.task === task) s.task = null;
    }
    if (destroyed || !near.has(index)) {
      freeCanvas(canvas);
      return;
    }
    freeCanvas(s.canvas);
    s.canvas = canvas;
    s.drawnWidth = width;
    s.el.append(canvas);
    // The page width changed while drawing: draw again at the new size.
    if (width !== pageWidth) draw(index);
  }

  function forget(index: number) {
    const s = slots[index];
    s.task?.cancel();
    s.task = null;
    freeCanvas(s.canvas);
    s.canvas = null;
    s.drawnWidth = 0;
  }

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const index = Number((entry.target as HTMLElement).dataset.page) - 1;
        if (entry.isIntersecting) {
          near.add(index);
          draw(index);
        } else {
          near.delete(index);
          forget(index);
        }
      }
    },
    { root: scroller, rootMargin: `${PRELOAD_SCREENS * 100}% 0px` },
  );

  layout();
  goToPage(startPage);
  for (const s of slots) observer.observe(s.el);

  let lastWidth = scroller.clientWidth;
  const resizer = new ResizeObserver(() => {
    if (scroller.clientWidth === lastWidth) return;
    lastWidth = scroller.clientWidth;
    const keep = currentPage();
    layout();
    goToPage(keep);
    for (const i of near) draw(i);
  });
  resizer.observe(scroller);

  /** The page under the upper third of the screen (1-based). */
  function currentPage(): number {
    // Short last pages never reach the upper third, so the bottom counts as the end.
    if (scroller.scrollTop > 0 && scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2) return total;
    const y = scroller.scrollTop + scroller.clientHeight / 3;
    let lo = 0, hi = total - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (slots[mid].el.offsetTop <= y) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  }
  function goToPage(n: number) {
    const s = slots[Math.max(0, Math.min(total, n) - 1)];
    scroller.scrollTop = Math.max(0, s.el.offsetTop - 8);
  }

  let reported = 0;
  let ticking = false;
  const onScroll = () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      if (destroyed) return;
      const p = currentPage();
      if (p !== reported) opts.onPage?.((reported = p), total);
    });
  };
  scroller.addEventListener('scroll', onScroll, { passive: true });
  opts.onPage?.((reported = currentPage()), total);

  /** One screen at a time, keeping a strip of the last screen for context. */
  const screenful = () => Math.max(40, scroller.clientHeight - 48);

  const onClick = (ev: MouseEvent) => {
    const zone = zoneIn(scroller, ev.clientX);
    if (zone === 'menu') opts.onCenterTap?.();
    else scroller.scrollBy({ top: zone === 'next' ? screenful() : -screenful() });
  };
  const onMove = (ev: MouseEvent) => {
    scroller.style.cursor = zoneIn(scroller, ev.clientX) === 'menu' ? 'default' : 'pointer';
  };
  scroller.addEventListener('click', onClick);
  scroller.addEventListener('mousemove', onMove);

  return {
    page: currentPage,
    goTo: goToPage,
    key(ev) {
      switch (ev.key) {
        case 'PageDown': case 'ArrowRight': scroller.scrollBy({ top: screenful() }); return true;
        case 'PageUp': case 'ArrowLeft': scroller.scrollBy({ top: -screenful() }); return true;
        case ' ': scroller.scrollBy({ top: ev.shiftKey ? -screenful() : screenful() }); return true;
        case 'ArrowDown': scroller.scrollBy({ top: 60 }); return true;
        case 'ArrowUp': scroller.scrollBy({ top: -60 }); return true;
        case 'Home': scroller.scrollTop = 0; return true;
        case 'End': scroller.scrollTop = scroller.scrollHeight; return true;
        default: return false;
      }
    },
    destroy() {
      destroyed = true;
      observer.disconnect();
      resizer.disconnect();
      for (let i = 0; i < slots.length; i++) forget(i);
      scroller.remove();
    },
  };
}
