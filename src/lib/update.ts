// App updates. A new version downloads in the background, then waits: Shelf
// shows an Update button instead of reloading by itself, because a reload
// mid-book would interrupt reading (the button is hidden in the reader).
// Without this, a waiting version only took over once every Shelf window and
// tab was closed, which on desktop could be never.
import { writable, get } from 'svelte/store';
import { registerSW } from 'virtual:pwa-register';
import { log } from '$lib/diagnostics/log';

/** A new version has downloaded and is ready to switch to. */
export const updateReady = writable(false);

const CHECK_EVERY_MS = 60 * 60 * 1000;

let registration: ServiceWorkerRegistration | undefined;
let lastCheck = 0;
let applyUpdate: (reload?: boolean) => Promise<void> = async () => location.reload();

export function initUpdates(): void {
  if (import.meta.env.DEV || !('serviceWorker' in navigator)) return;
  applyUpdate = registerSW({
    onNeedRefresh() {
      if (!get(updateReady)) log('info', 'update ready');
      updateReady.set(true);
    },
    onRegisteredSW(_url, reg) {
      registration = reg;
      lastCheck = Date.now();
    },
  });
  // Look again when the app comes back to the front, at most hourly; and
  // every hour while it stays open.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - lastCheck > CHECK_EVERY_MS) checkForUpdate();
  });
  setInterval(() => {
    if (document.visibilityState === 'visible') checkForUpdate();
  }, CHECK_EVERY_MS);
}

export type CheckResult = 'ready' | 'current' | 'offline' | 'unavailable';

/** Ask the server for a newer version now. */
export async function checkForUpdate(): Promise<CheckResult> {
  if (!registration) return 'unavailable';
  if (!navigator.onLine) return 'offline';
  lastCheck = Date.now();
  try {
    await registration.update();
  } catch {
    return 'offline';
  }
  // A found update installs before it waits; give it a moment.
  for (let i = 0; i < 40 && registration.installing; i++) await new Promise((r) => setTimeout(r, 250));
  if (registration.waiting) updateReady.set(true);
  return get(updateReady) ? 'ready' : 'current';
}

/** Switch to the waiting version; the page reloads once it takes over. */
export async function installUpdate(): Promise<void> {
  log('info', 'update applied');
  await applyUpdate(true);
  // If nothing was actually waiting, a reload still picks up what's there.
  setTimeout(() => location.reload(), 3000);
}
