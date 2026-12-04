// Whether the device thinks it has a connection (best effort: "online" can
// still mean a captive portal, so requests keep their own error handling).
import { readable } from 'svelte/store';

export const online = readable(navigator.onLine, (set) => {
  const update = () => set(navigator.onLine);
  window.addEventListener('online', update);
  window.addEventListener('offline', update);
  return () => {
    window.removeEventListener('online', update);
    window.removeEventListener('offline', update);
  };
});
