// Thin wrapper over foliate-js, so the rest of Shelf never touches it directly.
// Book pages render in foliate's iframes; Shelf's CSP stops any script in the book.
import '$foliate/view.js';
import type { View } from '$foliate/view.js';

export interface EpubReader {
  next(): Promise<void>;
  prev(): Promise<void>;
  destroy(): void;
}

export interface EpubOptions {
  /** Tap in the middle third of the page. */
  onCenterTap?: () => void;
  onRelocate?: (fraction: number) => void;
  onKey?: (e: KeyboardEvent) => void;
}

// v0.1 has no themes; this just gives a calm, readable default.
const BOOK_CSS = `
  @namespace epub "http://www.idpf.org/2007/ops";
  html { color-scheme: light; }
  /* No text selection until v1.0 adds long-press Define; then this becomes
     user-select: text (SPEC.md "Native feel"). */
  html, html * { -webkit-user-select: none !important; user-select: none !important; -webkit-touch-callout: none !important; }
  /* Arrow over the page, hand over the page-turn zones; links keep theirs. */
  html, html * { cursor: default; }
  html.shelf-turn, html.shelf-turn * { cursor: pointer; }
  a[href], a[href] * { cursor: pointer; }
  p, li, blockquote, dd { line-height: 1.5; hyphens: auto; -webkit-hyphens: auto; }
`;

export async function openEpub(container: HTMLElement, file: File, opts: EpubOptions = {}): Promise<EpubReader> {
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

  view.addEventListener('load', ((e: CustomEvent<{ doc: Document }>) => {
    const doc = e.detail.doc;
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
    doc.addEventListener('mousemove', (ev: MouseEvent) => {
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

  view.addEventListener('relocate', ((e: CustomEvent<{ fraction?: number }>) => {
    opts.onRelocate?.(e.detail.fraction ?? 0);
  }) as EventListener);

  function handleKey(ev: KeyboardEvent) {
    switch (ev.key) {
      case 'ArrowLeft': case 'PageUp': view.goLeft(); ev.preventDefault(); break;
      case 'ArrowRight': case 'PageDown': case ' ': view.goRight(); ev.preventDefault(); break;
      default: opts.onKey?.(ev);
    }
  }
  const onWindowKey = (ev: KeyboardEvent) => handleKey(ev);
  window.addEventListener('keydown', onWindowKey);

  await view.open(file);
  view.renderer.setAttribute('flow', 'paginated');
  view.renderer.setAttribute('margin', '48px');
  view.renderer.setAttribute('gap', '6%');
  view.renderer.setAttribute('max-inline-size', '720px');
  view.renderer.setStyles(BOOK_CSS);
  await view.init({ showTextStart: true });

  return {
    next: () => view.goRight(),
    prev: () => view.goLeft(),
    destroy() {
      window.removeEventListener('keydown', onWindowKey);
      container.removeEventListener('click', onMarginClick);
      container.removeEventListener('mousemove', onMarginMove);
      view.close();
      view.remove();
    },
  };
}
