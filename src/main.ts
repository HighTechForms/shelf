import './app.css';
import { mount } from 'svelte';
import App from './App.svelte';
import { initSources, preloadSignIn } from '$lib/sources';
import { loadRoot } from '$lib/library/root';
import { loadLog, log } from '$lib/diagnostics/log';
import { back } from '$lib/router';
import { initUpdates } from '$lib/update';
import { loadBooks } from '$lib/storage/books';
import { loadProgress } from '$lib/library/progress';
import { loadCovers } from '$lib/library/covers';
import { initSync } from '$lib/sync/progress';
import { loadPrefs } from '$lib/reader/prefs';
import { initTheme } from '$lib/theme';

// Native feel: no browser context menu outside text fields.
document.addEventListener('contextmenu', (e) => {
  const t = e.target as HTMLElement | null;
  if (!t?.closest('input, textarea')) e.preventDefault();
});

// Escape goes back one screen on desktop (Android Back works via history).
window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || e.defaultPrevented) return;
  const t = e.target as HTMLElement | null;
  if (t?.closest('input, textarea')) return;
  if (location.hash.startsWith('#/read/')) return; // the reader handles its own Escape
  if (location.hash && location.hash !== '#/') back([]);
});

async function start() {
  await loadLog();
  await Promise.all([initSources(), loadRoot(), loadBooks(), loadProgress(), loadPrefs(), loadCovers()]);
  initTheme();
  log('app-start', __APP_VERSION__);
  mount(App, { target: document.getElementById('app')! });
  initUpdates();
  initSync();
  // Warm up Google sign-in so a later renewal opens its window quickly.
  preloadSignIn().catch(() => {});
}

start();
