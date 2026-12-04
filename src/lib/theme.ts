// The app's own colours follow the reading theme. Sets data-theme on <html>
// (see app.css) and the browser/title bar colour to match.
import { derived } from 'svelte/store';
import { prefs, systemDark, lookFor } from '$lib/reader/prefs';

const BAR: Record<string, string> = { light: '#2f4858', sepia: '#6b4a1e', dark: '#14191c', black: '#000000' };

export function initTheme(): void {
  derived([prefs, systemDark], ([p, dark]) => ({ theme: p.theme, look: lookFor(p.theme, dark) })).subscribe(({ theme, look }) => {
    const root = document.documentElement;
    if (theme === 'system') delete root.dataset.theme;
    else root.dataset.theme = theme;
    for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
      // Auto keeps the light/dark pair from index.html.
      if (!meta.dataset.original) meta.dataset.original = meta.content;
      meta.content = theme === 'system' ? meta.dataset.original : BAR[look];
    }
  });
}
