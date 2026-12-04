// Thin wrapper over foliate-js, so the rest of Shelf never touches it directly.
// Book pages render in foliate's iframes; Shelf's CSP stops any script in the book.
import '$foliate/view.js';
import type { View } from '$foliate/view.js';
import { fontFaces, fontStack, MARGINS, PAGE, type FontChoice, type Layout, type Look, type Margin } from './prefs';

/** How the book looks; applied on open and live from the Aa panel. */
export interface EpubStyle {
  look: Look;
  font: FontChoice;
  size: number;
  lineHeight: number;
  margin: Margin;
  layout: Layout;
  /** Turn past pages with nothing on them (paged layout only). */
  skipBlank: boolean;
}

export interface TocItem {
  label: string;
  href: string;
  subitems?: TocItem[];
}

export interface EpubReader {
  /** Go to a CFI or a table-of-contents href. */
  goTo(target: string): Promise<void>;
  setStyle(style: EpubStyle): void;
  toc(): TocItem[];
  next(): Promise<void>;
  prev(): Promise<void>;
  destroy(): void;
}

export interface EpubOptions {
  /** Tap in the middle third of the page. */
  onCenterTap?: () => void;
  /** Where to open: a CFI saved earlier. */
  startAt?: string;
  style: EpubStyle;
  /** `tocHref` is the current chapter's entry in the table of contents. */
  onRelocate?: (fraction: number, cfi: string, tocHref?: string) => void;
  onKey?: (e: KeyboardEvent) => void;
}

/** Styles injected into every chapter. Colours are forced so themes work on
 * books that set their own; fonts, size and spacing only when chosen. */
function bookCss(s: EpubStyle): string {
  const page = PAGE[s.look];
  const family = fontStack(s.font);
  return `
  @namespace epub "http://www.idpf.org/2007/ops";
  ${fontFaces()}
  html { color-scheme: ${page.dark ? 'dark' : 'light'}; background: ${page.bg} !important; color: ${page.text} !important; }
  body { background: transparent !important; color: inherit !important; font-size: ${s.size}% !important; }
  body *:not(a):not(svg):not(svg *) { color: inherit !important; background-color: transparent !important; border-color: currentColor; }
  a[href], a[href] * { color: ${page.link} !important; }
  ${family ? `body, body *:not(code):not(pre):not(kbd):not(samp):not(tt) { font-family: ${family} !important; }` : ''}
  ${page.dark ? 'img, svg { filter: brightness(0.85); }' : ''}
  /* No text selection until v1.0 adds long-press Define; then this becomes
     user-select: text (SPEC.md "Native feel"). */
  html, html * { -webkit-user-select: none !important; user-select: none !important; -webkit-touch-callout: none !important; }
  /* No blue tap flash on Android: the app sets this, but the book is its own document. */
  html, html * { -webkit-tap-highlight-color: transparent !important; }
  /* Arrow over the page, hand over the page-turn zones; links keep theirs. */
  html, html * { cursor: default; }
  html.shelf-turn, html.shelf-turn * { cursor: pointer; }
  a[href], a[href] * { cursor: pointer; }
  body, p, li, blockquote, dd { line-height: ${s.lineHeight} !important; }
  p, li, blockquote, dd { hyphens: auto; -webkit-hyphens: auto; }
`;
}

const FORCED = new Set(['page', 'always', 'left', 'right', 'recto', 'verso', 'column']);
const MEDIA = 'img, svg, image, video, canvas, table, hr, math, iframe, object';

/** Books often force a page break on an empty element at the very start or
 * end of a chapter (Calibre starts each chapter with an empty line and an
 * empty "page break after" div), which leaves a blank page. Cancel such a
 * break when nothing comes before it, or nothing after it, in the chapter.
 * Breaks between real content (say, two chapters in one file) are kept. */
export function cancelEmptyBreaks(doc: Document) {
  const win = doc.defaultView;
  const body = doc.body;
  if (!win || !body) return;
  const hasContent = (r: Range) => !!r.toString().trim() || !!r.cloneContents().querySelector(MEDIA);
  for (const el of body.querySelectorAll<HTMLElement>('*')) {
    if (el.textContent?.trim() || el.matches(MEDIA) || el.querySelector(MEDIA)) continue;
    const cs = win.getComputedStyle(el);
    const before = FORCED.has(cs.breakBefore);
    const after = FORCED.has(cs.breakAfter);
    if (!before && !after) continue;
    const head = doc.createRange();
    head.setStart(body, 0);
    head.setEndBefore(el);
    const tail = doc.createRange();
    tail.setStartAfter(el);
    tail.setEnd(body, body.childNodes.length);
    if (!hasContent(head) || !hasContent(tail)) {
      el.style.setProperty('break-before', 'auto', 'important');
      el.style.setProperty('break-after', 'auto', 'important');
    }
  }
}

/** Whether the visible part of a page has no words or pictures. */
function isBlank(range: Range): boolean {
  if (range.toString().trim()) return false;
  return !range.cloneContents().querySelector('img, svg, image, video, canvas, table, hr, math');
}

/** Opens an EPUB file, or a book already built in memory (TXT and HTML; see textbook.ts). */
export async function openEpub(container: HTMLElement, file: File | object, opts: EpubOptions): Promise<EpubReader> {
  const view = document.createElement('foliate-view') as View;
  view.style.cssText = 'display:block;width:100%;height:100%';
  container.append(view);

  type Zone = 'prev' | 'next' | 'menu';

  /** Which tap zone an x position (in app coordinates) falls in. Left and
   * right thirds turn pages, the middle shows the toolbar; this includes the
   * page margins, which sit outside the book's iframe. */
  function zoneAt(x: number): Zone {
    const box = container.getBoundingClientRect();
    const f = (x - box.left) / (box.width || 1);
    return f < 1 / 3 ? 'prev' : f > 2 / 3 ? 'next' : 'menu';
  }

  function act(zone: Zone) {
    if (zone === 'prev') view.goLeft();
    else if (zone === 'next') view.goRight();
    else opts.onCenterTap?.();
  }

  /** foliate "snaps" to the nearest page on every touchend, even after a tap
   * that never moved. That snap races our tap's page turn and undoes it (and
   * on one-page chapters can jump to a neighbouring chapter instead). So
   * until a touch has really moved, keep its touchmove/touchend away from
   * foliate: taps go through our click handler, swipes still reach foliate.
   * Listeners are on the capture phase of an ancestor, so they run first. */
  function guardTaps(target: EventTarget) {
    const SLOP = 10; // px a finger may wander and still count as a tap
    let x = 0, y = 0, dragging = false;
    const onStart = (ev: Event) => {
      const t = (ev as TouchEvent).touches[0];
      x = t?.screenX ?? 0;
      y = t?.screenY ?? 0;
      dragging = (ev as TouchEvent).touches.length > 1;
    };
    const onMove = (ev: Event) => {
      const e = ev as TouchEvent;
      const t = e.touches[0];
      if (!dragging && (e.touches.length > 1 || !t || Math.hypot(t.screenX - x, t.screenY - y) > SLOP)) dragging = true;
      if (!dragging) ev.stopPropagation();
    };
    const onEnd = (ev: Event) => {
      if (!dragging) ev.stopPropagation();
    };
    target.addEventListener('touchstart', onStart, true);
    target.addEventListener('touchmove', onMove, true);
    target.addEventListener('touchend', onEnd, true);
    return () => {
      target.removeEventListener('touchstart', onStart, true);
      target.removeEventListener('touchmove', onMove, true);
      target.removeEventListener('touchend', onEnd, true);
    };
  }
  // Touches in the page margins (outside the book's iframe).
  const unguardContainer = guardTaps(container);

  view.addEventListener('load', ((e: CustomEvent<{ doc: Document }>) => {
    const doc = e.detail.doc;
    // Runs before foliate lays the chapter out, so these blank pages are never drawn.
    if (style.skipBlank) cancelEmptyBreaks(doc);
    // Touches on the page itself; the iframe's window sees them before its document.
    if (doc.defaultView) guardTaps(doc.defaultView);
    // The iframe is wider than the screen in paginated mode, so convert
    // positions inside it to app coordinates.
    const toApp = (ev: MouseEvent) =>
      ((doc.defaultView?.frameElement as HTMLElement | null)?.getBoundingClientRect().left ?? 0) + ev.clientX;
    doc.addEventListener('click', (ev: MouseEvent) => {
      // Don't treat link taps or text selection as page turns.
      if ((ev.target as Element | null)?.closest?.('a[href]')) return;
      if (doc.getSelection()?.toString()) return;
      act(zoneAt(toApp(ev)));
    });
    // Hand cursor over the turn zones, for a real mouse only: on a phone the
    // tap's own mousemove would set it, and Chrome flashes a tap highlight over
    // anything with a hand cursor, here the whole page.
    doc.addEventListener('pointermove', (ev: PointerEvent) => {
      if (ev.pointerType !== 'mouse') return;
      doc.documentElement.classList.toggle('shelf-turn', zoneAt(toApp(ev)) !== 'menu');
    });
    doc.addEventListener('keydown', (ev: KeyboardEvent) => handleKey(ev));
  }) as EventListener);

  // Clicks in the margins around the page land here, not in the iframe.
  const onMarginClick = (ev: MouseEvent) => act(zoneAt(ev.clientX));
  const onMarginMove = (ev: MouseEvent) => {
    container.style.cursor = zoneAt(ev.clientX) === 'menu' ? 'default' : 'pointer';
  };
  container.addEventListener('click', onMarginClick);
  container.addEventListener('mousemove', onMarginMove);

  let style = opts.style;
  // Blank pages: a chapter that ends right at a page's end, or a forced page
  // break, can leave a page with nothing on it. Keep going the way the reader
  // was going (judged by position, so swipes count too). A few in a row at
  // most, so a book of empty pages can't spin forever.
  // foliate reports a new chapter's first page several times while it lays
  // the chapter out, and ignores turns for a moment after a chapter change, so
  // the turn waits for the reports to settle and tries again if it didn't move.
  /** Where the last page with something on it was, to tell which way we're going. */
  let settledFraction = -1;
  let forward = true;
  let skips = 0;
  let skipTimer: ReturnType<typeof setTimeout> | undefined;
  let onBlank = false;
  const skip = () => {
    if (!onBlank || skips >= 6) return;
    skips++;
    if (forward) view.next();
    else view.prev();
    skipTimer = setTimeout(skip, 150);
  };
  view.addEventListener('relocate', ((e: CustomEvent<{ fraction?: number; cfi?: string; tocItem?: { href?: string }; range?: Range }>) => {
    const { fraction = 0, cfi, range } = e.detail;
    clearTimeout(skipTimer);
    const wasBlank = onBlank;
    onBlank = style.skipBlank && style.layout !== 'scroll' && !!range && isBlank(range);
    // Decide the direction once, on reaching the first blank page: the
    // position wobbles while a chapter is laid out.
    if (onBlank && !wasBlank) forward = fraction >= settledFraction;
    if (!onBlank) settledFraction = fraction;
    if (onBlank && skips < 6) {
      skipTimer = setTimeout(skip, 60);
      return;
    }
    skips = 0;
    if (cfi) opts.onRelocate?.(fraction, cfi, e.detail.tocItem?.href);
  }) as EventListener);

  function handleKey(ev: KeyboardEvent) {
    switch (ev.key) {
      case 'ArrowLeft': case 'ArrowUp': case 'PageUp': view.goLeft(); ev.preventDefault(); break;
      case 'ArrowRight': case 'ArrowDown': case 'PageDown': case ' ': view.goRight(); ev.preventDefault(); break;
      default: opts.onKey?.(ev);
    }
  }
  const onWindowKey = (ev: KeyboardEvent) => handleKey(ev);
  window.addEventListener('keydown', onWindowKey);

  function setStyle(s: EpubStyle) {
    style = s;
    const r = view.renderer;
    r.setAttribute('flow', s.layout === 'scroll' ? 'scrolled' : 'paginated');
    r.setAttribute('margin', '48px');
    r.setAttribute('gap', MARGINS[s.margin].gap);
    r.setAttribute('max-inline-size', MARGINS[s.margin].maxInline);
    r.setStyles(bookCss(s));
    // Behind the page: foliate's own background between columns and margins.
    view.style.background = PAGE[s.look].bg;
    container.style.background = PAGE[s.look].bg;
  }

  await view.open(file);
  setStyle(opts.style);
  try {
    await view.init(opts.startAt ? { lastLocation: opts.startAt } : { showTextStart: true });
  } catch {
    // A saved spot that no longer resolves (the book changed): start fresh.
    await view.init({ showTextStart: true });
  }

  return {
    goTo: async (target) => { await view.goTo(target); },
    setStyle,
    toc: () => (view.book as { toc?: TocItem[] }).toc ?? [],
    next: () => view.goRight(),
    prev: () => view.goLeft(),
    destroy() {
      clearTimeout(skipTimer);
      window.removeEventListener('keydown', onWindowKey);
      unguardContainer();
      container.removeEventListener('click', onMarginClick);
      container.removeEventListener('mousemove', onMarginMove);
      const book = view.book as { destroy?: () => void } | undefined;
      view.close();
      view.remove();
      book?.destroy?.();
    },
  };
}
