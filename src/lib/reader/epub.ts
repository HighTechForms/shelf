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
  body { -webkit-user-select: text; user-select: text; }
  p, li, blockquote, dd { line-height: 1.5; hyphens: auto; -webkit-hyphens: auto; }
`;

export async function openEpub(container: HTMLElement, file: File, opts: EpubOptions = {}): Promise<EpubReader> {
  const view = document.createElement('foliate-view') as View;
  view.style.cssText = 'display:block;width:100%;height:100%';
  container.append(view);

  view.addEventListener('load', ((e: CustomEvent<{ doc: Document }>) => {
    const doc = e.detail.doc;
    doc.addEventListener('click', (ev: MouseEvent) => {
      // Don't treat link taps or text selection as page turns.
      if ((ev.target as Element | null)?.closest?.('a[href]')) return;
      if (doc.getSelection()?.toString()) return;
      // The iframe is wider than the screen in paginated mode, so convert the
      // tap to app coordinates and compare with the reader's visible box.
      const frame = doc.defaultView?.frameElement as HTMLElement | null;
      const x = (frame?.getBoundingClientRect().left ?? 0) + ev.clientX;
      const box = container.getBoundingClientRect();
      const third = (x - box.left) / (box.width || 1);
      if (third < 0.33) view.goLeft();
      else if (third > 0.67) view.goRight();
      else opts.onCenterTap?.();
    });
    doc.addEventListener('keydown', (ev: KeyboardEvent) => handleKey(ev));
  }) as EventListener);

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
      view.close();
      view.remove();
    },
  };
}
