<script lang="ts">
  // Reader: checks the book out (device copy, or download and keep one), then
  // opens EPUBs in foliate-js and PDFs in PDF.js, styled by the reading
  // settings (Aa) and with a table of contents for EPUBs.
  import { onDestroy, onMount } from 'svelte';
  import { source, describeError, authState, formatFromName, titleFromName, type Problem } from '$lib/sources';
  import { bookKey } from '$lib/storage/books';
  import { allProgress, deviceId, getProgress, pdfPage, pdfPosition, ProgressRecorder, type Progress } from '$lib/library/progress';
  import { pullBook, syncSoon } from '$lib/sync/progress';
  import { checkOut, NotOnDeviceError } from '$lib/library/checkout';
  import { openEpub, type EpubReader, type EpubStyle, type TocItem } from '$lib/reader/epub';
  import type { PdfReader } from '$lib/reader/pdf';
  import {
    prefs, setPrefs, systemDark, lookFor, PAGE, BACKDROP, SIZE, LINE, FONT_LABEL,
    type ReaderPrefs, type Look, type Theme, type FontChoice, type Margin,
  } from '$lib/reader/prefs';
  import { formatSize } from '$lib/library/listing.svelte';
  import { back } from '$lib/router';
  import Icon from '../components/Icon.svelte';
  import ProblemView from '../components/ProblemView.svelte';

  let { fileId, name, size, version }: { fileId: string; name: string; size?: number; version?: string } = $props();

  let host: HTMLDivElement;
  let reader: { destroy(): void } | null = null;
  let pdf: PdfReader | null = null;
  let epub: EpubReader | null = null;
  const format = $derived(formatFromName(name) ?? 'epub');
  let controller: AbortController | null = null;
  let recorder: ProgressRecorder | null = null;
  /** Where the reader is now, to compare with other devices. */
  let here = $state.raw({ position: '', percent: 0 });
  /** Another device's newer position, offered as "Jump there?". */
  let elsewhere = $state<Progress | null>(null);
  let unsubProgress: (() => void) | null = null;

  let phase = $state<'downloading' | 'opening' | 'reading' | 'error' | 'reconnect'>('opening');
  let loaded = $state(0);
  let total = $state<number | undefined>(undefined);
  let problem = $state<Problem | null>(null);
  let chrome = $state(true);
  let percent = $state(0);
  let page = $state(1);
  let pages = $state(0);
  let chromeTimer: ReturnType<typeof setTimeout> | undefined;

  /** The open sheet: reading settings or the table of contents. */
  let sheet = $state<'look' | 'toc' | null>(null);
  let toc = $state.raw<{ label: string; href: string; depth: number }[]>([]);
  let tocHref = $state('');

  const title = $derived(titleFromName(name));
  const look: Look = $derived(lookFor($prefs.theme, $systemDark));
  const epubStyle = (p: ReaderPrefs, l: Look): EpubStyle => ({
    look: l, font: p.font, size: p.size, lineHeight: p.lineHeight, margin: p.margin, layout: p.epubLayout,
    skipBlank: !p.showBlankPages,
  });

  // Apply settings live.
  $effect(() => {
    const p = $prefs;
    const l = look;
    if (epub) epub.setStyle(epubStyle(p, l));
    if (pdf) pdf.setMode(p.pdfLayout);
  });

  function flattenToc(items: TocItem[], depth = 0, out: { label: string; href: string; depth: number }[] = []) {
    for (const t of items) {
      out.push({ label: t.label?.trim() || 'Untitled', href: t.href, depth });
      if (t.subitems?.length) flattenToc(t.subitems, depth + 1, out);
    }
    return out;
  }

  async function start() {
    problem = null;
    phase = 'opening';
    loaded = 0;
    total = size;
    controller = new AbortController();
    try {
      const blob = await checkOut(
        { id: fileId, name, size, version, format },
        {
          signal: controller.signal,
          onDownload: () => (phase = 'downloading'),
          onProgress: (n, t) => { loaded = n; total = t ?? size; },
        },
      );
      phase = 'opening';
      const key = bookKey(source.kind, fileId);
      const saved = await getProgress(key);
      recorder?.close();
      recorder = new ProgressRecorder(key, title, format, () => syncSoon());
      const onKey = (e: KeyboardEvent) => {
        if (e.key !== 'Escape') return;
        if (sheet) sheet = null;
        else back([]);
      };
      if (format === 'pdf') {
        // PDF.js is big, so it loads only when a PDF is opened.
        const { openPdf } = await import('$lib/reader/pdf');
        reader = pdf = await openPdf(host, new Uint8Array(await blob.arrayBuffer()), {
          mode: $prefs.pdfLayout,
          startPage: pdfPage(saved?.position),
          onCenterTap: () => toggleChrome(),
          onPage: (p, t) => {
            page = p;
            pages = t;
            here = { position: pdfPosition(p), percent: t > 1 ? (p - 1) / (t - 1) : 1 };
            recorder?.at(here.position, here.percent);
          },
          onKey,
        });
        // Bookmarks, as `page:N` entries in the same Contents list as EPUBs.
        pdf.outline().then((items) => (toc = items.map((i) => ({ label: i.label, href: pdfPosition(i.page), depth: i.depth }))));
      } else {
        let file: File | object;
        if (format === 'txt' || format === 'html') {
          const { makeTextBook } = await import('$lib/reader/textbook');
          file = await makeTextBook(blob, name, format);
        } else file = new File([blob], name, { type: 'application/epub+zip' });
        reader = epub = await openEpub(host, file, {
          style: epubStyle($prefs, look),
          startAt: saved?.position?.startsWith('epubcfi(') ? saved.position : undefined,
          onCenterTap: () => toggleChrome(),
          onRelocate: (f, cfi, href) => {
            percent = Math.round(f * 100);
            here = { position: cfi, percent: f };
            if (href) tocHref = href;
            recorder?.at(cfi, f);
          },
          onKey,
        });
        toc = flattenToc(epub.toc());
      }
      phase = 'reading';
      hideChromeSoon();
      watchOtherDevices(key, saved);
      pullBook(key);
    } catch (e) {
      if (e instanceof NotOnDeviceError) {
        problem = { code: 'offline', title: 'This book isn’t on this device yet', message: 'You’re offline, and this book hasn’t been downloaded here. Open it once while online and Shelf keeps a copy for offline reading.' };
        phase = 'error';
        return;
      }
      const p = describeError(e);
      if (p === 'reconnect') phase = 'reconnect';
      else if (e instanceof Error && e.name === 'PdfOpenError') {
        problem = { code: 'unknown', title: 'Couldn’t open this PDF', message: e.message };
        phase = 'error';
      } else if (p.code !== 'aborted') {
        problem = p.code === 'unknown' ? { ...p, title: 'Couldn’t open this book' } : p;
        phase = 'error';
      }
    }
  }

  /** Offer to jump when another device saves a newer, different position. */
  function watchOtherDevices(key: string, openedWith: Progress | undefined) {
    unsubProgress?.();
    let newest = openedWith?.updatedAt ?? '';
    unsubProgress = allProgress.subscribe((all) => {
      const p = all.get(key);
      if (!p || p.updatedAt <= newest) return;
      newest = p.updatedAt;
      if (p.deviceId === deviceId || p.position === here.position) return;
      if (Math.abs(p.percent - here.percent) < 0.002) return; // the same page, near enough
      elsewhere = p;
    });
  }

  async function jumpElsewhere() {
    const p = elsewhere;
    elsewhere = null;
    if (!p) return;
    if (format === 'pdf') {
      const n = pdfPage(p.position);
      if (n) pdf?.goToPage(n);
    } else if (p.position.startsWith('epubcfi(')) {
      await epub?.goTo(p.position);
    }
  }

  async function openChapter(href: string) {
    sheet = null;
    chrome = false;
    if (format === 'pdf') pdf?.goToPage(pdfPage(href) ?? 1);
    else await epub?.goTo(href);
  }

  /** For PDFs, the bookmark covering the current page. */
  const currentHref = $derived.by(() => {
    if (format !== 'pdf') return tocHref;
    let at = '';
    for (const t of toc) if ((pdfPage(t.href) ?? 0) <= page) at = t.href;
    return at;
  });

  let pageInput = $state('');
  function goToTypedPage(ev: SubmitEvent) {
    ev.preventDefault();
    const n = parseInt(pageInput, 10);
    if (!Number.isFinite(n)) return;
    pageInput = '';
    openChapter(pdfPosition(Math.max(1, Math.min(pages, n))));
  }

  function openSheet(which: 'look' | 'toc') {
    clearTimeout(chromeTimer);
    sheet = sheet === which ? null : which;
    if (which === 'toc') {
      // Bring the current chapter into view.
      requestAnimationFrame(() => document.querySelector('.toc .current')?.scrollIntoView({ block: 'center' }));
    }
  }

  function toggleChrome() {
    if (sheet) {
      sheet = null;
      return;
    }
    chrome = !chrome;
    clearTimeout(chromeTimer);
  }

  function hideChromeSoon() {
    clearTimeout(chromeTimer);
    chromeTimer = setTimeout(() => {
      if (!sheet) chrome = false;
    }, 2500);
  }

  function cancel() {
    controller?.abort();
    back([]);
  }

  const step = (value: number, by: number, { min, max }: { min: number; max: number }) =>
    Math.round(Math.max(min, Math.min(max, value + by)) * 10) / 10;

  onMount(() => {
    start();
    // After a Reconnect tap, carry on downloading.
    return authState.subscribe((s) => {
      if (s === 'signed-in' && phase === 'reconnect') start();
    });
  });

  onDestroy(() => {
    controller?.abort();
    clearTimeout(chromeTimer);
    unsubProgress?.();
    recorder?.close().then(() => syncSoon());
    reader?.destroy();
  });

  const pct = $derived(total ? Math.min(100, Math.round((loaded / total) * 100)) : 0);
  const themes: { id: Theme; label: string }[] = [
    { id: 'system', label: 'Auto' },
    { id: 'light', label: 'Light' },
    { id: 'sepia', label: 'Sepia' },
    { id: 'dark', label: 'Dark' },
    { id: 'black', label: 'Black' },
  ];
  const fonts: FontChoice[] = ['book', 'literata', 'atkinson', 'serif', 'sans'];
  const margins: { id: Margin; label: string }[] = [
    { id: 'narrow', label: 'Narrow' },
    { id: 'normal', label: 'Normal' },
    { id: 'wide', label: 'Wide' },
  ];
</script>

<div
  class="reader"
  style:--page-bg={format === 'pdf' ? BACKDROP[look] : PAGE[look].bg}
  style:--page-text={PAGE[look].text}
  style:--pdf-backdrop={BACKDROP[look]}
  style:--pdf-filter={$prefs.pdfDark && PAGE[look].dark ? 'invert(1) hue-rotate(180deg)' : 'none'}
>
  <div class="book" bind:this={host}></div>

  {#if phase !== 'reading'}
    <div class="overlay">
      <div class="panel card">
        <h2>{title}</h2>
        {#if phase === 'downloading'}
          <div class="progress"><div style="width: {pct}%"></div></div>
          <p class="small muted">Downloading… {formatSize(loaded)}{total ? ` of ${formatSize(total)}` : ''}</p>
          <button class="secondary" onclick={cancel}>Cancel</button>
        {:else if phase === 'opening'}
          <p class="small muted">Opening…</p>
        {:else if phase === 'reconnect'}
          <p class="small muted">Reconnect to Google Drive to download this book.</p>
          <button class="secondary" onclick={() => back([])}>Back</button>
        {:else if phase === 'error' && problem}
          <ProblemView {problem} />
          <div class="actions">
            <button onclick={start}>Try again</button>
            <button class="secondary" onclick={() => back([])}>Back</button>
          </div>
        {/if}
      </div>
    </div>
  {/if}

  {#if phase === 'reading' && elsewhere}
    <div class="elsewhere" role="status">
      <span>
        {#if elsewhere.percent > here.percent}You’re further along on your {elsewhere.device}{:else}Your {elsewhere.device} was last{/if}
        at {Math.round(elsewhere.percent * 100)}%.
      </span>
      <button onclick={jumpElsewhere}>Jump there</button>
      <button class="secondary" onclick={() => (elsewhere = null)}>Stay here</button>
    </div>
  {/if}

  {#if phase === 'reading' && chrome}
    <header class="chrome top">
      <button class="icon" onclick={() => back([])} aria-label="Back to library"><Icon name="back" /></button>
      <h1>{title}</h1>
      {#if format === 'pdf' || toc.length}
        <button class="tool" class:on={sheet === 'toc'} onclick={() => openSheet('toc')}>Contents</button>
      {/if}
      <button class="tool aa" class:on={sheet === 'look'} onclick={() => openSheet('look')} aria-label="Reading settings">Aa</button>
    </header>
    {#if !sheet}
      <footer class="chrome bottom small">
        {#if format === 'pdf'}
          <span>Page {page} of {pages}</span>
          <span class="muted">{$prefs.pdfLayout === 'paged' ? 'Tap the sides or swipe to turn pages' : 'Scroll, or tap the sides to move a screen'}</span>
        {:else}
          <span>{percent}%</span>
          <span class="muted">Tap the sides or swipe to turn pages</span>
        {/if}
      </footer>
    {/if}
  {/if}

  {#if phase === 'reading' && sheet}
    <button class="scrim" aria-label="Close" onclick={() => (sheet = null)}></button>
    <div class="sheet" role="dialog" aria-label={sheet === 'toc' ? 'Contents' : 'Reading settings'}>
      {#if sheet === 'toc'}
        {#if format === 'pdf'}
          <div class="jump">
            <button class="secondary" onclick={() => openChapter(pdfPosition(1))}>Go to start</button>
            <form onsubmit={goToTypedPage}>
              <label for="page-no">Page</label>
              <input id="page-no" type="number" inputmode="numeric" min="1" max={pages} placeholder={String(page)} bind:value={pageInput} />
              <span class="muted">of {pages}</span>
              <button type="submit" disabled={!pageInput}>Go</button>
            </form>
          </div>
          {#if !toc.length}
            <p class="small muted none">This PDF has no bookmarks for a contents list.</p>
          {/if}
        {/if}
        <ul class="toc">
          {#each toc as item, i (i)}
            <li>
              <button class:current={item.href === currentHref} style:padding-left="{1 + item.depth * 1.1}rem" onclick={() => openChapter(item.href)}>
                {item.label}
              </button>
            </li>
          {/each}
        </ul>
      {:else}
        <div class="settings">
          <div class="field">
            <span class="label">Theme</span>
            <div class="swatches">
              {#each themes as t (t.id)}
                {@const l = t.id === 'system' ? look : t.id}
                <button
                  class="swatch"
                  class:on={$prefs.theme === t.id}
                  style:background={PAGE[l].bg}
                  style:color={PAGE[l].text}
                  onclick={() => setPrefs({ theme: t.id })}
                >{t.label}</button>
              {/each}
            </div>
          </div>

          {#if format === 'epub'}
            <div class="field">
              <span class="label">Font</span>
              <div class="choices">
                {#each fonts as f (f)}
                  <button class="choice" class:on={$prefs.font === f} onclick={() => setPrefs({ font: f })}>{FONT_LABEL[f]}</button>
                {/each}
              </div>
            </div>
            <div class="row2">
              <div class="field">
                <span class="label">Size</span>
                <div class="stepper">
                  <button onclick={() => setPrefs({ size: step($prefs.size, -SIZE.step, SIZE) })} disabled={$prefs.size <= SIZE.min} aria-label="Smaller text">A−</button>
                  <span>{$prefs.size}%</span>
                  <button onclick={() => setPrefs({ size: step($prefs.size, SIZE.step, SIZE) })} disabled={$prefs.size >= SIZE.max} aria-label="Larger text">A+</button>
                </div>
              </div>
              <div class="field">
                <span class="label">Line spacing</span>
                <div class="stepper">
                  <button onclick={() => setPrefs({ lineHeight: step($prefs.lineHeight, -LINE.step, LINE) })} disabled={$prefs.lineHeight <= LINE.min} aria-label="Tighter lines">−</button>
                  <span>{$prefs.lineHeight.toFixed(1)}</span>
                  <button onclick={() => setPrefs({ lineHeight: step($prefs.lineHeight, LINE.step, LINE) })} disabled={$prefs.lineHeight >= LINE.max} aria-label="Looser lines">+</button>
                </div>
              </div>
            </div>
            <div class="field">
              <span class="label">Margins</span>
              <div class="choices">
                {#each margins as m (m.id)}
                  <button class="choice" class:on={$prefs.margin === m.id} onclick={() => setPrefs({ margin: m.id })}>{m.label}</button>
                {/each}
              </div>
            </div>
          {/if}

          <div class="field">
            <span class="label">Layout</span>
            <div class="choices">
              {#each [{ id: 'paged', label: 'Pages' }, { id: 'scroll', label: 'Scroll' }] as const as o (o.id)}
                {@const current = format === 'pdf' ? $prefs.pdfLayout : $prefs.epubLayout}
                <button
                  class="choice"
                  class:on={current === o.id}
                  onclick={() => setPrefs(format === 'pdf' ? { pdfLayout: o.id } : { epubLayout: o.id })}
                >{o.label}</button>
              {/each}
            </div>
          </div>

          {#if format === 'pdf'}
            <label class="toggle">
              <input type="checkbox" checked={$prefs.pdfDark} onchange={(e) => setPrefs({ pdfDark: e.currentTarget.checked })} />
              <span>
                Dark pages
                <span class="small muted">In the dark and black themes, show pages light-on-dark. Photos look inverted.</span>
              </span>
            </label>
          {/if}
        </div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .reader {
    position: fixed;
    inset: 0;
    background: var(--page-bg);
    color: var(--page-text);
    padding: var(--safe-top) var(--safe-right) var(--safe-bottom) var(--safe-left);
  }
  .book { position: relative; width: 100%; height: 100%; }
  .overlay {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    padding: 1rem;
    background: var(--bg);
    color: var(--text);
  }
  .panel { width: min(440px, 100%); display: flex; flex-direction: column; gap: 0.75rem; }
  .panel h2 { margin: 0; font-size: 1.1rem; overflow-wrap: anywhere; }
  .panel p { margin: 0; }
  .actions { display: flex; gap: 0.5rem; }
  .chrome {
    position: absolute;
    left: 0;
    right: 0;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    background: color-mix(in srgb, var(--surface) 96%, transparent);
    color: var(--text);
    box-shadow: 0 0 12px rgb(0 0 0 / 0.15);
    z-index: 10;
  }
  .chrome.top { top: 0; padding: calc(var(--safe-top) + 0.25rem) 0.5rem 0.25rem; }
  .chrome.top h1 { font-size: 1rem; margin: 0; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .chrome.top button { color: inherit; }
  .tool {
    background: transparent;
    border: 1px solid color-mix(in srgb, currentColor 35%, transparent);
    padding: 0.3rem 0.8rem;
    min-height: 36px;
    font-size: 0.9rem;
  }
  .tool.on { background: var(--accent); color: var(--accent-text) !important; border-color: var(--accent); }
  .tool.aa { font-family: Georgia, serif; font-size: 1rem; min-width: 44px; }
  .chrome.bottom {
    bottom: 0;
    justify-content: space-between;
    padding: 0.6rem 1rem calc(var(--safe-bottom) + 0.6rem);
  }
  .chrome .muted { color: var(--muted); }
  .elsewhere {
    position: absolute;
    left: 50%;
    transform: translateX(-50%);
    bottom: calc(var(--safe-bottom) + 4.5rem);
    z-index: 20;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 0.75rem;
    width: max-content;
    max-width: calc(100% - 2rem);
    padding: 0.6rem 0.75rem 0.6rem 1rem;
    background: var(--surface);
    color: var(--text);
    border-radius: var(--radius);
    box-shadow: 0 4px 16px rgb(0 0 0 / 0.25);
  }
  .elsewhere span { flex: 1 1 12rem; }

  .scrim {
    position: absolute;
    inset: 0;
    z-index: 11;
    background: rgb(0 0 0 / 0.25);
    border: 0;
    border-radius: 0;
    padding: 0;
    min-height: 0;
  }
  .sheet {
    position: absolute;
    left: 50%;
    transform: translateX(-50%);
    bottom: 0;
    z-index: 12;
    width: min(560px, 100%);
    max-height: 75%;
    overflow-y: auto;
    overscroll-behavior: contain;
    background: var(--surface);
    color: var(--text);
    border-radius: var(--radius) var(--radius) 0 0;
    box-shadow: 0 -4px 20px rgb(0 0 0 / 0.25);
    padding: 0.5rem 0 calc(var(--safe-bottom) + 0.75rem);
  }
  .toc { list-style: none; margin: 0; padding: 0; }
  .jump { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.6rem; padding: 0.5rem 1rem 0.75rem; border-bottom: 1px solid var(--line); }
  .jump form { display: flex; align-items: center; gap: 0.4rem; }
  .jump input {
    font: inherit;
    width: 4.5rem;
    padding: 0.55rem 0.6rem;
    border-radius: var(--radius);
    border: 1px solid var(--line);
    background: var(--surface);
    color: var(--text);
  }
  .none { padding: 0.75rem 1rem 0; margin: 0; }
  .toc button {
    display: block;
    width: 100%;
    text-align: left;
    background: none;
    color: inherit;
    border-radius: 0;
    padding: 0.7rem 1rem;
    min-height: 44px;
    font-weight: normal;
  }
  .toc button.current { color: var(--accent); font-weight: 600; }
  .settings { display: flex; flex-direction: column; gap: 1rem; padding: 0.5rem 1rem; }
  .field { display: flex; flex-direction: column; gap: 0.4rem; }
  .label { font-size: 0.85rem; color: var(--muted); }
  .swatches, .choices { display: flex; flex-wrap: wrap; gap: 0.4rem; }
  .swatch {
    flex: 1 1 0;
    min-width: 3.6rem;
    border: 2px solid var(--line);
    font-weight: 600;
    padding: 0.5rem 0.3rem;
  }
  .swatch.on { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent); }
  .choice {
    background: var(--bg);
    color: var(--text);
    border: 1px solid var(--line);
    padding: 0.4rem 0.8rem;
    min-height: 38px;
    font-weight: normal;
  }
  .choice.on { background: var(--accent); color: var(--accent-text); border-color: var(--accent); }
  .row2 { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }
  .stepper { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; background: var(--bg); border: 1px solid var(--line); border-radius: var(--radius); padding: 0.2rem; }
  .stepper button { background: none; color: var(--text); min-width: 44px; min-height: 38px; padding: 0 0.5rem; }
  .stepper span { font-variant-numeric: tabular-nums; }
  .toggle { display: flex; gap: 0.75rem; align-items: flex-start; }
  .toggle input { width: 1.2rem; height: 1.2rem; margin-top: 0.15rem; accent-color: var(--accent); }
  .toggle .small { display: block; }
</style>
