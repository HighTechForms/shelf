// Sign out = clean slate on this device (SPEC.md "Privacy and security"):
// saved listings and the folder trail go with the sign-in.
import { kvDelPrefix } from '$lib/storage/kv';

export async function forgetLibrary(): Promise<void> {
  await kvDelPrefix('listing:');
  localStorage.removeItem('shelf:trail');
  sessionStorage.removeItem('shelf:trail');
}
