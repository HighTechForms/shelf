<script lang="ts">
  // Reader: checks the book out (device copy, or download and keep one), then
  // opens EPUBs in foliate-js and PDFs in PDF.js.
  import { onDestroy, onMount } from 'svelte';
  import { source, describeError, authState, formatFromName, type Problem } from '$lib/sources';
  import { bookKey } from '$lib/storage/books';
  import { getProgress, pdfPage, pdfPosition, ProgressRecorder } from '$lib/library/progress';
  import { checkOut, NotOnDeviceError } from '$lib/library/checkout';
  import { openEpub } from '$lib/reader/epub';
  import type { PdfMode, PdfReader } from '$lib/reader/pdf';
  import { kvGet, kvSet } from '$lib/storage/kv';
  import { formatSize } from '$lib/library/listing.svelte';
  import { back } from '$lib/router';
  import Icon from '../components/Icon.svelte';
  import ProblemView from '../components/ProblemView.svelte';

  let { fileId, name, size, version }: { fileId: string; name: string; size?: number; version?: string } = $props();

  let host: HTMLDivElement;
  let reader: { destroy(): void } | null = null;
  let pdf: PdfReader | null = null;
  /** Pages or scroll for PDFs; remembered on this device. */
  let pdfMode = $state<PdfMode>('paged');
  const PDF_MODE_KEY = 'reader:pdfMode';
  const format = $derived(formatFromName(name) ?? 'epub');
  let controller: AbortController | null = null;
  let recorder: ProgressRecorder | null = null;

  let phase = $state<'downloading' | 'opening' | 'reading' | 'error' | 'reconnect'>('opening');
  let loaded = $state(0);
  let total = $state<number | undefined>(undefined);
  let problem = $state<Problem | null>(null);
  let chrome = $state(true);
  let percent = $state(0);
  let page = $state(1);
  let pages = $state(0);
  let chromeTimer: ReturnType<typeof setTimeout> | undefined;

  const title = $derived(name.replace(/\.(epub|pdf)$/i, ''));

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
      recorder = new ProgressRecorder(key, title);
      const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') back([]); };
      if (format === 'pdf') {
        // PDF.js is big, so it loads only when a PDF is opened.
        const { openPdf } = await import('$lib/reader/pdf');
        pdfMode = (await kvGet<PdfMode>(PDF_MODE_KEY)) ?? 'paged';
        reader = pdf = await openPdf(host, new Uint8Array(await blob.arrayBuffer()), {
          mode: pdfMode,
          startPage: pdfPage(saved?.position),
          onCenterTap: () => toggleChrome(),
          onPage: (p, t) => {
            page = p;
            pages = t;
            recorder?.at(pdfPosition(p), t > 1 ? (p - 1) / (t - 1) : 1);
          },
          onKey,
        });
      } else {
        const file = new File([blob], name, { type: 'application/epub+zip' });
        reader = await openEpub(host, file, {
          startAt: saved?.position?.startsWith('epubcfi(') ? saved.position : undefined,
          onCenterTap: () => toggleChrome(),
          onRelocate: (f, cfi) => {
            percent = Math.round(f * 100);
            recorder?.at(cfi, f);
          },
          onKey,
        });
      }
      phase = 'reading';
      hideChromeSoon();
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

  function switchPdfMode() {
    pdfMode = pdfMode === 'paged' ? 'scroll' : 'paged';
    pdf?.setMode(pdfMode);
    kvSet(PDF_MODE_KEY, pdfMode);
  }

  function toggleChrome() {
    chrome = !chrome;
    clearTimeout(chromeTimer);
  }

  function hideChromeSoon() {
    clearTimeout(chromeTimer);
    chromeTimer = setTimeout(() => (chrome = false), 2500);
  }

  function cancel() {
    controller?.abort();
    back([]);
  }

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
    recorder?.close();
    reader?.destroy();
  });

  const pct = $derived(total ? Math.min(100, Math.round((loaded / total) * 100)) : 0);
</script>

<div class="reader">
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

  {#if phase === 'reading' && chrome}
    <header class="chrome top">
      <button class="icon" onclick={() => back([])} aria-label="Back to library"><Icon name="back" /></button>
      <h1>{title}</h1>
      {#if format === 'pdf'}
        <button class="mode" onclick={switchPdfMode} aria-label={pdfMode === 'paged' ? 'Switch to scrolling' : 'Switch to pages'}>
          {pdfMode === 'paged' ? 'Scroll' : 'Pages'}
        </button>
      {/if}
    </header>
    <footer class="chrome bottom small">
      {#if format === 'pdf'}
        <span>Page {page} of {pages}</span>
        <span class="muted">{pdfMode === 'paged' ? 'Tap the sides or swipe to turn pages' : 'Scroll, or tap the sides to move a screen'}</span>
      {:else}
        <span>{percent}%</span>
        <span class="muted">Tap the sides or swipe to turn pages</span>
      {/if}
    </footer>
  {/if}
</div>

<style>
  .reader {
    position: fixed;
    inset: 0;
    background: #fffdf8;
    color: #1f2a30;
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
    background: rgb(255 253 248 / 0.96);
    color: #1f2a30;
    box-shadow: 0 0 12px rgb(0 0 0 / 0.12);
    z-index: 10;
  }
  .chrome.top { top: 0; padding: calc(var(--safe-top) + 0.25rem) 0.5rem 0.25rem; }
  .chrome.top h1 { font-size: 1rem; margin: 0; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .chrome.top button { color: inherit; }
  .chrome.top .mode {
    background: transparent;
    border: 1px solid currentColor;
    padding: 0.3rem 0.8rem;
    min-height: 36px;
    font-size: 0.9rem;
  }
  .chrome.bottom {
    bottom: 0;
    justify-content: space-between;
    padding: 0.6rem 1rem calc(var(--safe-bottom) + 0.6rem);
  }
  .chrome .muted { color: #5d6b73; }
</style>
