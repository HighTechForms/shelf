// Reading settings, per device: theme (which the whole app follows), EPUB
// font, size, spacing, margins and layout, and PDF layout and dark pages.
import { writable, readable, get } from 'svelte/store';
import { kvGet, kvSet } from '$lib/storage/kv';
import literataUrl from '@fontsource-variable/literata/files/literata-latin-wght-normal.woff2?url';
import literataItalicUrl from '@fontsource-variable/literata/files/literata-latin-wght-italic.woff2?url';
import atkinson400Url from '@fontsource/atkinson-hyperlegible/files/atkinson-hyperlegible-latin-400-normal.woff2?url';
import atkinson400ItalicUrl from '@fontsource/atkinson-hyperlegible/files/atkinson-hyperlegible-latin-400-italic.woff2?url';
import atkinson700Url from '@fontsource/atkinson-hyperlegible/files/atkinson-hyperlegible-latin-700-normal.woff2?url';
import atkinson700ItalicUrl from '@fontsource/atkinson-hyperlegible/files/atkinson-hyperlegible-latin-700-italic.woff2?url';

export type Theme = 'system' | 'light' | 'sepia' | 'dark' | 'black';
export type Look = Exclude<Theme, 'system'>;
export type FontChoice = 'book' | 'literata' | 'atkinson' | 'serif' | 'sans';
export type Margin = 'narrow' | 'normal' | 'wide';
export type Layout = 'paged' | 'scroll';

export interface ReaderPrefs {
  theme: Theme;
  font: FontChoice;
  /** Percent of the book's own size. */
  size: number;
  lineHeight: number;
  margin: Margin;
  epubLayout: Layout;
  pdfLayout: Layout;
  /** Invert PDF pages in the dark and black themes. */
  pdfDark: boolean;
  /** Stop on EPUB pages with nothing on them, instead of turning past. */
  showBlankPages: boolean;
}

export const DEFAULT_PREFS: ReaderPrefs = {
  theme: 'system',
  font: 'book',
  size: 100,
  lineHeight: 1.5,
  margin: 'normal',
  epubLayout: 'paged',
  pdfLayout: 'paged',
  pdfDark: false,
  showBlankPages: false,
};

export const SIZE = { min: 70, max: 200, step: 10 };
export const LINE = { min: 1.2, max: 2.2, step: 0.1 };

const KEY = 'reader:prefs';
export const prefs = writable<ReaderPrefs>(DEFAULT_PREFS);

export async function loadPrefs(): Promise<void> {
  const saved = await kvGet<Partial<ReaderPrefs>>(KEY);
  // v0.1 kept only the PDF layout, under its own key.
  const oldPdf = await kvGet<Layout>('reader:pdfMode');
  prefs.set({ ...DEFAULT_PREFS, ...(oldPdf ? { pdfLayout: oldPdf } : {}), ...saved });
}

export function setPrefs(change: Partial<ReaderPrefs>): void {
  prefs.update((p) => ({ ...p, ...change }));
  kvSet(KEY, get(prefs));
}

/** Whether the system is in dark mode. */
export const systemDark = readable(matchMedia('(prefers-color-scheme: dark)').matches, (set) => {
  const mq = matchMedia('(prefers-color-scheme: dark)');
  const update = () => set(mq.matches);
  mq.addEventListener('change', update);
  return () => mq.removeEventListener('change', update);
});

export function lookFor(theme: Theme, dark: boolean): Look {
  return theme === 'system' ? (dark ? 'dark' : 'light') : theme;
}

/** Page colours per look: the book's background, text and links. */
export const PAGE: Record<Look, { bg: string; text: string; link: string; dark: boolean }> = {
  light: { bg: '#fffdf8', text: '#1f2a30', link: '#2f5d78', dark: false },
  sepia: { bg: '#f4ecd8', text: '#3b2f20', link: '#7a4a12', dark: false },
  dark: { bg: '#1a1f22', text: '#d9d4ca', link: '#8fb3c7', dark: true },
  black: { bg: '#000000', text: '#c9c4ba', link: '#8fb3c7', dark: true },
};

/** Colour behind PDF pages and around EPUB pages' chrome. */
export const BACKDROP: Record<Look, string> = {
  light: '#e7e3da',
  sepia: '#e4d8bd',
  dark: '#101416',
  black: '#000000',
};

export const MARGINS: Record<Margin, { gap: string; maxInline: string }> = {
  narrow: { gap: '3%', maxInline: '900px' },
  normal: { gap: '6%', maxInline: '720px' },
  wide: { gap: '10%', maxInline: '600px' },
};

export const FONT_LABEL: Record<FontChoice, string> = {
  book: 'Book’s own',
  literata: 'Literata',
  atkinson: 'Atkinson Hyperlegible',
  serif: 'Serif',
  sans: 'Sans-serif',
};

const abs = (u: string) => new URL(u, location.href).href;

/** @font-face rules for the bundled fonts, with absolute URLs so they load
 * inside the book's blob: iframe too. */
export function fontFaces(): string {
  return `
    @font-face { font-family: 'Shelf Literata'; src: url('${abs(literataUrl)}') format('woff2'); font-weight: 200 900; font-style: normal; font-display: swap; }
    @font-face { font-family: 'Shelf Literata'; src: url('${abs(literataItalicUrl)}') format('woff2'); font-weight: 200 900; font-style: italic; font-display: swap; }
    @font-face { font-family: 'Shelf Atkinson'; src: url('${abs(atkinson400Url)}') format('woff2'); font-weight: 400; font-style: normal; font-display: swap; }
    @font-face { font-family: 'Shelf Atkinson'; src: url('${abs(atkinson400ItalicUrl)}') format('woff2'); font-weight: 400; font-style: italic; font-display: swap; }
    @font-face { font-family: 'Shelf Atkinson'; src: url('${abs(atkinson700Url)}') format('woff2'); font-weight: 700; font-style: normal; font-display: swap; }
    @font-face { font-family: 'Shelf Atkinson'; src: url('${abs(atkinson700ItalicUrl)}') format('woff2'); font-weight: 700; font-style: italic; font-display: swap; }
  `;
}

export function fontStack(font: FontChoice): string | null {
  switch (font) {
    case 'literata': return "'Shelf Literata', Georgia, serif";
    case 'atkinson': return "'Shelf Atkinson', system-ui, sans-serif";
    case 'serif': return "Georgia, 'Times New Roman', serif";
    case 'sans': return "system-ui, 'Segoe UI', Roboto, sans-serif";
    default: return null;
  }
}
