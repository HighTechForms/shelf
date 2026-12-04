// Plain text and single-file HTML, turned into a book foliate-js can show like
// an EPUB (themes, fonts, paging, contents, saved position). Built in memory
// each time the file opens; nothing is written anywhere.
//
// The shape of the returned object follows foliate's own in-memory books
// (see vendor/foliate-js/fb2.js): sections that load from blob URLs, a toc,
// and href helpers.

export type TextFormat = 'txt' | 'html';

// ----- Decoding -----

/** Bytes to text: a byte-order mark wins, then strict UTF-8, then Windows-1252
 * (what most old .txt files that aren't UTF-8 turn out to be). */
export function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return new TextDecoder('utf-8').decode(bytes.subarray(3));
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

// ----- Plain text -----

export interface TextChapter {
  title?: string;
  /** Paragraphs; a paragraph keeps its line breaks ('\n') when it's verse-like. */
  paras: string[];
}

const HEADING = /^(chapter|book|part|section|prologue|epilogue|preface|foreword|introduction|afterword|appendix|interlude|letter)\b/i;
const ROMAN = /^(?=[IVXLCDM])M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})\.?$/;
/** A section without headings is split at about this many characters. */
const CHUNK = 60_000;

function isHeading(p: string): boolean {
  if (p.includes('\n') || p.length > 70) return false;
  const t = p.trim();
  return HEADING.test(t) || ROMAN.test(t);
}

/** Split text into chapters of paragraphs. */
export function parseText(raw: string): TextChapter[] {
  const text = raw.replace(/\r\n?/g, '\n').replace(/\t/g, '    ');
  const lines = text.split('\n');
  const blocks = text.split(/\n[ \t]*\n+/).map((b) => b.replace(/^\n+|\n+$/g, '')).filter((b) => b.trim());

  let paras: string[];
  const nonEmpty = lines.filter((l) => l.trim()).length;
  if (blocks.length < Math.max(3, nonEmpty / 40)) {
    // No blank lines between paragraphs: each line is one.
    paras = lines.map((l) => l.trim()).filter(Boolean);
  } else {
    paras = blocks.map((b) => {
      const ls = b.split('\n').map((l) => l.trim());
      const avg = ls.reduce((n, l) => n + l.length, 0) / ls.length;
      // Short lines (verse, addresses, lists) keep their breaks; hard-wrapped prose is joined.
      return ls.length > 1 && avg < 45 ? ls.join('\n') : ls.join(' ').replace(/\s+/g, ' ');
    });
  }

  const chapters: TextChapter[] = [{ paras: [] }];
  for (const p of paras) {
    if (isHeading(p)) {
      const last = chapters[chapters.length - 1];
      // A heading right after another (a contents list) is just text: both
      // go back into the chapter before.
      if (last.title && !last.paras.length && chapters.length > 1) {
        chapters.pop();
        chapters[chapters.length - 1].paras.push(last.title, p.trim());
      } else chapters.push({ title: p.trim(), paras: [] });
    } else chapters[chapters.length - 1].paras.push(p);
  }
  if (!chapters[0].paras.length && chapters.length > 1) chapters.shift();

  // Very long chapters (or a file with no headings) are split, for speed.
  const out: TextChapter[] = [];
  for (const c of chapters) {
    let part: TextChapter = { title: c.title, paras: [] };
    let size = 0;
    for (const p of c.paras) {
      if (size > CHUNK && part.paras.length) {
        out.push(part);
        part = { paras: [] };
        size = 0;
      }
      part.paras.push(p);
      size += p.length;
    }
    out.push(part);
  }
  return out;
}

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const PAGE_CSS = `
  body { margin: 0; }
  p { margin: 0 0 0.75em; }
  h2.shelf-chapter { margin: 1.5em 0 1em; text-align: center; font-size: 1.3em; }
`;

function page(title: string, body: string, lang = '', extraCss = ''): string {
  return `<!DOCTYPE html><html${lang ? ` lang="${escape(lang)}"` : ''}><head><meta charset="utf-8"><title>${escape(title)}</title><style>${PAGE_CSS}${extraCss}</style></head><body>${body}</body></html>`;
}

interface Built {
  title: string;
  lang?: string;
  dir?: string;
  /** HTML document per section, with its contents entries. */
  sections: { html: string; toc: { label: string; id?: string }[] }[];
}

function buildText(text: string, title: string): Built {
  const sections = parseText(text).map((c, i) => {
    const head = c.title ? `<h2 class="shelf-chapter" id="ch${i}">${escape(c.title)}</h2>` : '';
    const body = c.paras.map((p) => `<p>${escape(p).replace(/\n/g, '<br>')}</p>`).join('\n');
    return { html: page(c.title ?? title, head + body), toc: c.title ? [{ label: c.title }] : [] };
  });
  return { title, sections };
}

// ----- HTML -----

const DROP = 'script, noscript, style, link, meta, base, iframe, frame, frameset, object, embed, applet, form, input, button, select, textarea, template, canvas, audio, video, portal';

/** Make a web page safe and theme-able: no scripts, styles, forms or frames,
 * and no pictures that would have to load from elsewhere. */
export function cleanHtml(doc: Document): void {
  doc.querySelectorAll(DROP).forEach((el) => el.remove());
  for (const el of doc.querySelectorAll('*')) {
    for (const attr of [...el.attributes]) {
      const n = attr.name.toLowerCase();
      if (n.startsWith('on') || n === 'style' || n === 'srcset' || n === 'background') el.removeAttribute(attr.name);
      else if ((n === 'href' || n === 'src' || n === 'xlink:href' || n === 'action') && /^\s*(javascript|vbscript|data:text\/html)/i.test(attr.value)) el.removeAttribute(attr.name);
    }
  }
  for (const img of doc.querySelectorAll('img, image')) {
    const src = img.getAttribute('src') ?? img.getAttribute('href') ?? img.getAttribute('xlink:href') ?? '';
    if (/^data:image\//i.test(src)) continue;
    const alt = img.getAttribute('alt')?.trim();
    if (alt && img.localName === 'img') img.replaceWith(doc.createTextNode(`[${alt}]`));
    else img.remove();
  }
}

/** The element that starts a heading's part: the heading itself, or the
 * highest wrapper it's the first thing in (Gutenberg wraps each chapter). */
function blockOf(h: Element, body: HTMLElement): Element {
  let el: Element = h;
  while (el.parentElement && el.parentElement !== body) {
    const parent: Element = el.parentElement;
    const before = h.ownerDocument.createRange();
    before.setStart(parent, 0);
    before.setEndBefore(el);
    if (before.toString().trim()) break;
    el = parent;
  }
  return el;
}

function buildHtml(text: string, fallbackTitle: string): Built {
  const doc = new DOMParser().parseFromString(text, 'text/html');
  const title = doc.title.trim() || fallbackTitle;
  const lang = doc.documentElement.lang || undefined;
  const dir = doc.documentElement.dir || doc.body.dir || undefined;
  cleanHtml(doc);
  const body = doc.body;

  // Give headings ids, for the contents list.
  let n = 0;
  const headings = [...body.querySelectorAll('h1, h2, h3')];
  for (const h of headings) if (!h.id) h.id = `shelf-h${n++}`;
  const label = (h: Element) => h.textContent?.replace(/\s+/g, ' ').trim() || 'Untitled';

  // Split into sections at the main heading level, when those headings (or
  // the wrappers they start) sit side by side; otherwise one section.
  const level = ['h1', 'h2'].find((t) => body.querySelectorAll(t).length >= 2);
  const mains = level ? [...body.querySelectorAll(level)] : [];
  const blocks = mains.map((h) => blockOf(h, body));
  const parent = blocks[0]?.parentElement;
  const splittable = blocks.length >= 2 && blocks.every((b) => b.parentElement === parent);

  const sections: Built['sections'] = [];
  if (splittable && parent) {
    const kids = [...parent.childNodes];
    const starts = new Set<Node>(blocks);
    let current: Node[] = [];
    const flush = () => {
      if (!current.some((k) => k.textContent?.trim() || (k as Element).querySelector?.('img'))) {
        current = [];
        return;
      }
      const wrap = doc.createElement('div');
      wrap.append(...current);
      const hs = [...wrap.querySelectorAll(level!)];
      sections.push({
        html: page(title, wrap.innerHTML, lang),
        toc: hs.map((h) => ({ label: label(h), id: h.id })),
      });
      current = [];
    };
    for (const k of kids) {
      if (starts.has(k)) flush();
      current.push(k);
    }
    flush();
    if (!sections.length) sections.push({ html: page(title, body.innerHTML, lang), toc: [] });
  } else {
    sections.push({ html: page(title, body.innerHTML, lang), toc: headings.map((h) => ({ label: label(h), id: h.id })) });
  }
  return { title, lang, dir, sections };
}

// ----- The book -----

export interface TextBook {
  metadata: { title: string; language?: string };
  dir?: string;
  sections: { id: number; load: () => string; unload: () => void; createDocument: () => Document; size: number; linear: string }[];
  toc: { label: string; href: string }[];
  resolveHref(href: string): { index: number; anchor?: (doc: Document) => Element | null } | undefined;
  splitTOCHref(href: string): [number, string | undefined];
  getTOCFragment(doc: Document, id: string): Element | null;
  isExternal(uri: string): boolean;
  getCover(): Promise<null>;
  destroy(): void;
}

export async function makeTextBook(file: Blob, name: string, format: TextFormat): Promise<TextBook> {
  const text = decodeText(new Uint8Array(await file.arrayBuffer()));
  const title = name.replace(/\.(txt|x?html?)$/i, '');
  const built = format === 'txt' ? buildText(text, title) : buildHtml(text, title);

  const urls: string[] = [];
  const idMap = new Map<string, number>();
  const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html');
  const sections = built.sections.map((s, index) => {
    for (const m of s.html.matchAll(/\sid="([^"]+)"/g)) if (!idMap.has(m[1])) idMap.set(m[1], index);
    let url = '';
    return {
      id: index,
      load: () => {
        if (!url) {
          url = URL.createObjectURL(new Blob([s.html], { type: 'text/html' }));
          urls.push(url);
        }
        return url;
      },
      unload: () => {},
      createDocument: () => parse(s.html),
      size: s.html.length,
      linear: 'yes',
    };
  });
  const toc = built.sections.flatMap((s, index) => s.toc.map((t) => ({ label: t.label, href: t.id ? `${index}#${t.id}` : `${index}` })));
  const byId = (id: string) => (doc: Document) => doc.getElementById(id);

  return {
    metadata: { title: built.title, language: built.lang },
    dir: built.dir,
    sections,
    toc,
    resolveHref(href) {
      const [a, b] = href.split('#');
      if (/^\d+$/.test(a)) return { index: Number(a), anchor: b ? byId(decodeURIComponent(b)) : undefined };
      const id = b ? decodeURIComponent(b) : '';
      const index = idMap.get(id);
      return index === undefined ? undefined : { index, anchor: byId(id) };
    },
    splitTOCHref(href) {
      const [a, b] = (href ?? '').split('#');
      return [Number(a), b];
    },
    getTOCFragment: (doc, id) => doc.getElementById(id),
    isExternal: (uri) => /^\w+:/i.test(uri),
    getCover: async () => null,
    destroy() {
      for (const u of urls) URL.revokeObjectURL(u);
    },
  };
}
