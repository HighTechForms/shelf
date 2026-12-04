// Sign out = clean slate on this device (SPEC.md "Privacy and security"):
// saved listings, the folder trail and downloaded books go with the sign-in.
import { kvDelPrefix } from '$lib/storage/kv';
import { removeAllBooks } from '$lib/storage/books';
import { forgetCovers } from './covers';

export async function forgetLibrary(): Promise<void> {
  await kvDelPrefix('listing:');
  localStorage.removeItem('shelf:trail');
  sessionStorage.removeItem('shelf:trail');
  await removeAllBooks();
  await forgetCovers();
}
