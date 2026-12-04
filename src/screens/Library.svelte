<script lang="ts">
  // v0.5 Library: folders as rows, books as a grid of covers, and the books
  // you're partway through in a Continue reading strip at the top. Search,
  // grouping and filters come in v1.0.
  import { onDestroy } from 'svelte';
  import { source, formatFromName, type Entry, type FolderRef } from '$lib/sources';
  import { onDevice, bookKey, localBook } from '$lib/storage/books';
  import { allProgress, type Progress } from '$lib/library/progress';
  import { covers, ensureCover } from '$lib/library/covers';
  import { syncSoon } from '$lib/sync/progress';
  import { online } from '$lib/net';
  import { Listing, formatSize } from '$lib/library/listing.svelte';
  import { folderName, trailTo } from '$lib/library/trail';
  import { href, go } from '$lib/router';
  import Icon from '../components/Icon.svelte';
  import ProblemView from '../components/ProblemView.svelte';
  import BookCover from '../components/BookCover.svelte';

  let { root, folderId }: { root: FolderRef; folderId?: string } = $props();

  const listing = new Listing();
  onDestroy(() => listing.destroy());

  const folder = $derived<FolderRef>(
    !folderId || folderId === root.id ? root : { id: folderId, name: folderName(folderId) ?? 'Folder' },
  );
  const trail = $derived(trailTo(folder.id, root));

  $effect(() => {
    listing.load(folder);
  });

  function savedWhen(at: number): string {
    const mins = Math.round((Date.now() - at) / 60000);
    if (mins < 1) return 'just now';
    if (mins < 60) return `${mins} min ago`;
    const d = new Date(at);
    return d.toDateString() === new Date().toDateString()
      ? `at ${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
      : `on ${d.toLocaleDateString([], { month: 'short', day: 'numeric' })}`;
  }

  function folderHref(id: string) {
    return id === root.id ? href([]) : href(['shelf', id]);
  }

  const keyOf = (e: Entry) => bookKey(source.kind, e.id);
  const here = (e: Entry) => $onDevice.has(keyOf(e));
  /** Offline, only books on the device can open. */
  const unavailable = (e: Entry) => (!$online || listing.offline) && !here(e);

  function openBook(e: Entry) {
    go(['read', e.id], { name: e.name, size: String(e.size ?? ''), v: e.version });
  }

  // List or Covers, remembered per device.
  type View = 'covers' | 'list';
  let view = $state<View>(localStorage.getItem('library:view') === 'list' ? 'list' : 'covers');
  function toggleView() {
    view = view === 'covers' ? 'list' : 'covers';
    localStorage.setItem('library:view', view);
  }

  const stem = (name: string) => name.replace(/\.(epub|pdf)$/i, '');
  const folders = $derived(listing.entries.filter((e) => e.kind === 'folder'));
  const books = $derived(listing.entries.filter((e) => e.kind !== 'folder'));

  // Continue reading: unfinished books from this source, latest first.
  const prefix = `${source.kind}:`;
  /** File names of the device's own copies, for records made before they carried a format. */
  let localNames = $state<Record<string, string>>({});
  const reading = $derived(
    folder.id === root.id
      ? [...$allProgress.values()]
          .filter((p) => p.book.startsWith(prefix) && !p.finished && p.percent > 0)
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
          .slice(0, 12)
      : [],
  );
  $effect(() => {
    for (const p of reading) {
      if (p.format || localNames[p.book]) continue;
      localBook(p.book).then((b) => b && (localNames = { ...localNames, [p.book]: b.name }));
    }
  });
  const fileName = (p: Progress) => localNames[p.book] ?? `${p.title}.${p.format ?? 'epub'}`;
  const readingUnavailable = (p: Progress) => !$online && !$onDevice.has(p.book);

  function openProgress(p: Progress) {
    go(['read', p.book.slice(prefix.length)], { name: fileName(p) });
  }

  // Make covers for books on this device that don't have one yet.
  $effect(() => {
    const missing = [...books.map(keyOf), ...reading.map((p) => p.book)].filter(
      (k) => $onDevice.has(k) && !$covers.has(k),
    );
    if (!missing.length) return;
    Promise.all(missing.map(ensureCover)).then((made) => made.some(Boolean) && syncSoon(true));
  });
</script>

<div class="screen">
  <header class="topbar">
    {#if folder.id !== root.id}
      <a class="button icon" href={folderHref(trail[trail.length - 2]?.id ?? root.id)} aria-label="Up one folder"><Icon name="back" /></a>
    {/if}
    <h1>{folder.name}</h1>
    <button class="icon" onclick={toggleView} aria-label={view === 'covers' ? 'Show as a list' : 'Show covers'} title={view === 'covers' ? 'List' : 'Covers'}>
      <Icon name={view === 'covers' ? 'list' : 'grid'} />
    </button>
    <button class="icon" onclick={() => listing.refresh()} aria-label="Refresh" disabled={listing.loading}><Icon name="refresh" /></button>
    <a class="button icon" href={href(['settings'])} aria-label="Settings"><Icon name="gear" /></a>
  </header>

  {#if trail.length > 1}
    <nav class="crumbs small">
      {#each trail as f, i (f.id)}
        {#if i > 0}<span class="muted">›</span>{/if}
        {#if i === trail.length - 1}
          <span class="here">{f.name}</span>
        {:else}
          <a href={folderHref(f.id)}>{f.name}</a>
        {/if}
      {/each}
    </nav>
  {/if}

  {#if listing.loading}
    <div class="progress loading"><div></div></div>
  {/if}

  <div class="scroll">
    {#if listing.problem && !listing.entries.length}
      <div class="content"><ProblemView problem={listing.problem} /></div>
    {:else if listing.waitingForReconnect && !listing.entries.length}
      <div class="content muted">Reconnect to Google Drive to see this folder.</div>
    {:else if !listing.loading && !listing.entries.length}
      <div class="content muted">No folders, EPUBs or PDFs in here.</div>
    {:else}
      {#if listing.offline}
        <p class="note small muted">Offline · showing this folder as it was {savedWhen(listing.savedAt)}</p>
      {:else if listing.problem}
        <p class="note small muted">Couldn’t refresh: {listing.problem.title}. Showing the saved list.</p>
      {/if}
      {#if reading.length}
        <section class="continue">
          <h2 class="small muted">Continue reading</h2>
          <ul class="strip">
            {#each reading as p (p.book)}
              <li>
                <button class="tile" class:dim={readingUnavailable(p)} onclick={() => openProgress(p)}>
                  <BookCover title={p.title} cover={$covers.get(p.book)} percent={p.percent} here={$onDevice.has(p.book)} />
                  <span class="title">{p.title}</span>
                  <span class="meta small muted">{Math.round(p.percent * 100)}%</span>
                </button>
              </li>
            {/each}
          </ul>
        </section>
      {/if}
      {#if folders.length}
        <ul class="rows">
          {#each folders as e (e.id)}
            <li>
              <a class="row" href={href(['shelf', e.id])}>
                <span class="glyph"><Icon name="folder" /></span>
                <span class="name">{e.name}</span>
                <Icon name="chevron" size={18} />
              </a>
            </li>
          {/each}
        </ul>
      {/if}
      {#if books.length && view === 'list'}
        <ul class="rows" class:after={folders.length}>
          {#each books as e (e.id)}
            {@const p = $allProgress.get(keyOf(e))}
            <li>
              <button class="row" class:dim={unavailable(e)} onclick={() => openBook(e)}>
                <span class="glyph"><Icon name={e.format === 'pdf' ? 'pdf' : 'book'} /></span>
                <span class="name">{stem(e.name)}</span>
                <span class="meta">
                  {#if here(e)}<span class="here-badge" title="On this device: opens offline"><Icon name="check" size={14} /></span>{/if}
                  {#if p?.finished}Finished · {:else if p && p.percent > 0}{Math.round(p.percent * 100)}% · {/if}{(e.format ?? formatFromName(e.name))?.toUpperCase()} · {formatSize(e.size)}
                </span>
              </button>
            </li>
          {/each}
        </ul>
      {:else if books.length}
        <ul class="grid">
          {#each books as e (e.id)}
            {@const p = $allProgress.get(keyOf(e))}
            <li>
              <button class="tile" class:dim={unavailable(e)} onclick={() => openBook(e)}>
                <BookCover
                  title={stem(e.name)}
                  cover={$covers.get(keyOf(e))}
                  percent={p?.percent}
                  finished={p?.finished}
                  here={here(e)}
                />
                <span class="title">{stem(e.name)}</span>
                <span class="meta small muted">{(e.format ?? formatFromName(e.name))?.toUpperCase()} · {formatSize(e.size)}</span>
              </button>
            </li>
          {/each}
        </ul>
      {/if}
    {/if}
  </div>

</div>

<style>
  .crumbs {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    padding: 0.5rem max(1rem, calc((100% - var(--col)) / 2));
    border-bottom: 1px solid var(--line);
  }
  .crumbs a { text-decoration: none; }
  .here { font-weight: 600; }
  .dim { opacity: 0.45; }
  .grid {
    list-style: none;
    margin: 0 auto;
    padding: 1rem;
    max-width: var(--col);
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
    gap: 1.1rem 0.9rem;
  }
  .rows + .grid, .rows.after { border-top: 1px solid var(--line); }
  .here-badge { display: inline-flex; vertical-align: -2px; color: var(--accent); margin-right: 0.2rem; }
  .tile {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 0.3rem;
    width: 100%;
    padding: 0;
    background: none;
    border-radius: 6px;
    color: var(--text);
    text-align: left;
  }
  .tile:active { opacity: 0.7; }
  .tile .title {
    font-size: 0.85rem;
    line-height: 1.25;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    overflow-wrap: anywhere;
  }
  .tile .meta { font-size: 0.75rem; }
  .continue { max-width: var(--col); margin: 0 auto; border-bottom: 1px solid var(--line); }
  .continue h2 { margin: 0; padding: 0.9rem 1rem 0; font-weight: 600; }
  .strip {
    list-style: none;
    margin: 0;
    padding: 0.6rem 1rem 1rem;
    display: flex;
    gap: 0.9rem;
    overflow-x: auto;
    scroll-snap-type: x proximity;
    scrollbar-width: none;
  }
  .strip li { flex: none; width: 96px; scroll-snap-align: start; }
  .note { max-width: var(--col); margin: 0.6rem auto 0; padding: 0 1rem; }
  .loading { border-radius: 0; height: 3px; }
  .loading > div { width: 40%; animation: slide 1s ease-in-out infinite; }
  @keyframes slide { from { transform: translateX(-100%); } to { transform: translateX(250%); } }
</style>
