<script lang="ts">
  // v0.1 Library: the root folder's tree as plain rows. Covers, search,
  // grouping and filters come in later phases.
  import { onDestroy } from 'svelte';
  import { source, type Entry, type FolderRef } from '$lib/sources';
  import { onDevice, bookKey } from '$lib/storage/books';
  import { online } from '$lib/net';
  import { Listing, formatSize } from '$lib/library/listing.svelte';
  import { folderName, trailTo } from '$lib/library/trail';
  import { href, go } from '$lib/router';
  import Icon from '../components/Icon.svelte';
  import ProblemView from '../components/ProblemView.svelte';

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

  const here = (e: Entry) => $onDevice.has(bookKey(source.kind, e.id));
  /** Offline, only books on the device can open. */
  const unavailable = (e: Entry) => (!$online || listing.offline) && !here(e);

  function openBook(e: Entry) {
    go(['read', e.id], { name: e.name, size: String(e.size ?? ''), v: e.version });
  }
</script>

<div class="screen">
  <header class="topbar">
    {#if folder.id !== root.id}
      <a class="button icon" href={folderHref(trail[trail.length - 2]?.id ?? root.id)} aria-label="Up one folder"><Icon name="back" /></a>
    {/if}
    <h1>{folder.name}</h1>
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
      <ul class="rows">
        {#each listing.entries as e (e.id)}
          <li>
            {#if e.kind === 'folder'}
              <a class="row" href={href(['shelf', e.id])}>
                <span class="glyph"><Icon name="folder" /></span>
                <span class="name">{e.name}</span>
                <Icon name="chevron" size={18} />
              </a>
            {:else}
              <button class="row" class:dim={unavailable(e)} onclick={() => openBook(e)}>
                <span class="glyph"><Icon name={e.format === 'pdf' ? 'pdf' : 'book'} /></span>
                <span class="name">{e.name.replace(/\.(epub|pdf)$/i, '')}</span>
                <span class="meta">
                  {#if here(e)}<span class="here-badge" title="On this device: opens offline"><Icon name="check" size={14} /></span>{/if}
                  {e.format?.toUpperCase()} · {formatSize(e.size)}
                </span>
              </button>
            {/if}
          </li>
        {/each}
      </ul>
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
  .dim { opacity: 0.5; }
  .here-badge { display: inline-flex; vertical-align: -2px; color: var(--accent); margin-right: 0.2rem; }
  .note { max-width: var(--col); margin: 0.6rem auto 0; padding: 0 1rem; }
  .loading { border-radius: 0; height: 3px; }
  .loading > div { width: 40%; animation: slide 1s ease-in-out infinite; }
  @keyframes slide { from { transform: translateX(-100%); } to { transform: translateX(250%); } }
</style>
