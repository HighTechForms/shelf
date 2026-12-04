// Tiny hash router. Hash routes keep GitHub Pages happy (no server rewrites)
// and let Android's Back button and edge swipe step back through history.
import { readable } from 'svelte/store';

export interface Route {
  path: string;          // e.g. "/shelf"
  parts: string[];       // e.g. ["shelf", "<folderId>"]
  query: URLSearchParams;
}

function parse(): Route {
  const raw = location.hash.replace(/^#/, '') || '/';
  const [path, qs = ''] = raw.split('?');
  return { path, parts: path.split('/').filter(Boolean).map(decodeURIComponent), query: new URLSearchParams(qs) };
}

export const route = readable<Route>(parse(), (set) => {
  const update = () => {
    // A new screen starts with nothing focused. Otherwise a button pressed on
    // the last screen keeps focus (the Library stays mounted between folders),
    // and a keyboard or mouse Back makes Chrome draw its focus ring on it.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    set(parse());
  };
  window.addEventListener('hashchange', update);
  return () => window.removeEventListener('hashchange', update);
});

export function href(parts: string[], query?: Record<string, string>): string {
  const qs = query ? `?${new URLSearchParams(query)}` : '';
  return `#/${parts.map(encodeURIComponent).join('/')}${qs}`;
}

export function go(parts: string[], query?: Record<string, string>, replace = false): void {
  const target = href(parts, query);
  if (replace) location.replace(target);
  else location.hash = target.slice(1);
}

/** One step back, or to `fallback` if there's no in-app history. */
export function back(fallback: string[] = []): void {
  if (history.length > 1) history.back();
  else go(fallback, undefined, true);
}
