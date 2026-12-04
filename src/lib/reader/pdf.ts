// Basic PDF viewer over PDF.js (pulled into v0.1 so Gate 1 can be real use).
// Pages sit in one vertical scroll, fitted to the screen width; only pages
// near the screen have a canvas, so long PDFs stay light on memory.
// No zoom, text layer, links or saved position yet.
import { getDocument, GlobalWorkerOptions, PasswordException, InvalidPDFException, RenderingCancelledException } from 'pdfjs-dist';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = workerUrl;

/** Data files PDF.js fetches on demand (see pdfjsAssets in vite.config.ts). */
const ASSETS = `${import.meta.env.BASE_URL}pdfjs/`;

/** Widest a page gets on a big screen, in CSS pixels. */
const MAX_PAGE_WIDTH = 900;
/** Android Chrome gives up on canvases much past ~16 million pixels. */
const MAX_CANVAS_PIXELS = 16_000_000;
/** How far beyond the screen (in screen heights) pages are drawn ahead. */
const PRELOAD_SCREENS = 1;

export interface PdfReader {
  destroy(): void;
}

export interface PdfOptions {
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

export async function openPdf(container: HTMLElement, data: Uint8Array, opts: PdfOptions = {}): Promise<PdfReader> {
  const loading = getDocument({
    data,
    cMapUrl: `${ASSETS}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${ASSETS}standard_fonts/`,
    iccUrl: `${ASSETS}iccs/`,
    wasmUrl: `${ASSETS}wasm/`,
    enableXfa: false,
    isOffscreenCanvasSupported: true,
  });

  let doc: PDFDocumentProxy;
  try {
    doc = await loading.promise;
  } catch (e) {
    loading.destroy();
    if (e instanceof PasswordException) throw new PdfOpenError('This PDF is password-protected. Shelf can’t open protected PDFs yet.');
    if (e instanceof InvalidPDFException) throw new PdfOpenError('This file doesn’t look like a valid PDF. It may be damaged or incomplete.');
    throw e;
  }

  const total = doc.numPages;
  const first = (await doc.getPage(1)).getViewport({ scale: 1 });
  const defaultRatio = first.height / first.width;

  const scroller = document.createElement('div');
  scroller.className = 'pdf-scroller';
  scroller.style.cssText = [
    'position:absolute', 'inset:0', 'overflow-y:auto', 'overflow-x:hidden',
    'overscroll-behavior:contain', 'touch-action:pan-y', 'overflow-anchor:auto',
    'background:#e7e3da', '-webkit-user-select:none', 'user-select:none',
  ].join(';');
  const column = document.createElement('div');
  column.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:8px;padding:8px 0';
  scroller.append(column);
  container.append(scroller);

  const slots: PageSlot[] = [];
  for (let i = 0; i < total; i++) {
    const el = document.createElement('div');
    el.dataset.page = String(i + 1);
    el.style.cssText = 'position:relative;flex:none;background:#fff;box-shadow:0 1px 3px rgb(0 0 0 / 0.18)';
    column.append(el);
    slots.push({ el, ratio: defaultRatio, known: i === 0, canvas: null, task: null, drawnWidth: 0 });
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

  // ----- Drawing pages near the screen -----
  const near = new Set<number>();
  let destroyed = false;

  async function draw(index: number) {
    const s = slots[index];
    if (destroyed || !near.has(index) || (s.canvas && s.drawnWidth === pageWidth) || s.task) return;
    const page = await doc.getPage(index + 1);
    if (destroyed || !near.has(index)) return;
    const base = page.getViewport({ scale: 1 });
    if (!s.known) {
      s.known = true;
      s.ratio = base.height / base.width;
      sizeSlot(s);
    }
    const width = pageWidth;
    let scale = (width * (window.devicePixelRatio || 1)) / base.width;
    const pixels = base.width * base.height * scale * scale;
    if (pixels > MAX_CANVAS_PIXELS) scale *= Math.sqrt(MAX_CANVAS_PIXELS / pixels);
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
    const task = page.render({ canvas, viewport });
    s.task = task;
    try {
      await task.promise;
    } catch (e) {
      if (!(e instanceof RenderingCancelledException)) console.warn(`PDF page ${index + 1} failed to draw`, e);
      return;
    } finally {
      if (s.task === task) s.task = null;
    }
    if (destroyed || !near.has(index)) return;
    s.canvas?.remove();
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
    if (s.canvas) {
      // Free the bitmap now rather than whenever GC gets to it.
      s.canvas.width = s.canvas.height = 0;
      s.canvas.remove();
      s.canvas = null;
    }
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

  // ----- Where we are -----
  /** The page under the upper third of the screen (1-based). */
  function currentPage(): number {
    // Short last pages never reach the upper third, so the bottom counts as the end.
    if (scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2) return total;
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
    scroller.scrollTop = s.el.offsetTop - 8;
  }

  let reported = 0;
  let ticking = false;
  const onScroll = () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      const p = currentPage();
      if (p !== reported) opts.onPage?.((reported = p), total);
    });
  };
  scroller.addEventListener('scroll', onScroll, { passive: true });
  opts.onPage?.((reported = 1), total);

  // ----- Taps, cursor and keys -----
  type Zone = 'prev' | 'next' | 'menu';
  function zoneAt(x: number): Zone {
    const box = scroller.getBoundingClientRect();
    const f = (x - box.left) / (box.width || 1);
    return f < 1 / 3 ? 'prev' : f > 2 / 3 ? 'next' : 'menu';
  }
  /** One screen at a time, keeping a strip of the last screen for context. */
  const screenful = () => Math.max(40, scroller.clientHeight - 48);

  const onClick = (ev: MouseEvent) => {
    const zone = zoneAt(ev.clientX);
    if (zone === 'menu') opts.onCenterTap?.();
    else scroller.scrollBy({ top: zone === 'next' ? screenful() : -screenful() });
  };
  const onMove = (ev: MouseEvent) => {
    scroller.style.cursor = zoneAt(ev.clientX) === 'menu' ? 'default' : 'pointer';
  };
  scroller.addEventListener('click', onClick);
  scroller.addEventListener('mousemove', onMove);

  const onKey = (ev: KeyboardEvent) => {
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    switch (ev.key) {
      case 'PageDown': case 'ArrowRight': scroller.scrollBy({ top: screenful() }); break;
      case 'PageUp': case 'ArrowLeft': scroller.scrollBy({ top: -screenful() }); break;
      case ' ': scroller.scrollBy({ top: ev.shiftKey ? -screenful() : screenful() }); break;
      case 'ArrowDown': scroller.scrollBy({ top: 60 }); break;
      case 'ArrowUp': scroller.scrollBy({ top: -60 }); break;
      case 'Home': scroller.scrollTop = 0; break;
      case 'End': scroller.scrollTop = scroller.scrollHeight; break;
      default: opts.onKey?.(ev); return;
    }
    ev.preventDefault();
  };
  window.addEventListener('keydown', onKey);

  return {
    destroy() {
      destroyed = true;
      window.removeEventListener('keydown', onKey);
      observer.disconnect();
      resizer.disconnect();
      for (let i = 0; i < slots.length; i++) forget(i);
      scroller.remove();
      loading.destroy();
    },
  };
}
