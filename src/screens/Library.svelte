<script lang="ts">
  // v0.1 Library: the root folder's tree as plain rows. Covers, search,
  // grouping and filters come in later phases.
  import { onDestroy } from 'svelte';
  import type { Entry, FolderRef } from '$lib/sources';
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

  let notice = $state('');
  let noticeTimer: ReturnType<typeof setTimeout> | undefined;

  $effect(() => {
    listing.load(folder);
  });

  function folderHref(id: string) {
    return id === root.id ? href([]) : href(['shelf', id]);
  }

  function openBook(e: Entry) {
    if (e.format !== 'epub') {
      notice = 'PDFs open in a later version (v0.5). v0.1 opens EPUBs only.';
      clearTimeout(noticeTimer);
      noticeTimer = setTimeout(() => (notice = ''), 3500);
      return;
    }
    go(['read', e.id], { name: e.name, size: String(e.size ?? '') });
  }
</script>

<div class="screen">
  <header class="topbar">
    {#if folder.id !== root.id}
      <a class="button icon" href={folderHref(trail[trail.length - 2]?.id ?? root.id)} aria-label="Up one folder"><Icon name="back" /></a>
    {/if}
    <h1>{folder.name}</h1>
    <button class="icon" onclick={() => listing.load(folder)} aria-label="Refresh" disabled={listing.loading}><Icon name="refresh" /></button>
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
    {#if listing.problem}
      <div class="content"><ProblemView problem={listing.problem} /></div>
    {:else if listing.waitingForReconnect}
      <div class="content muted">Reconnect to Google Drive to see this folder.</div>
    {:else if !listing.loading && !listing.entries.length}
      <div class="content muted">No folders, EPUBs or PDFs in here.</div>
    {:else}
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
              <button class="row" class:dim={e.format !== 'epub'} onclick={() => openBook(e)}>
                <span class="glyph"><Icon name={e.format === 'pdf' ? 'pdf' : 'book'} /></span>
                <span class="name">{e.name.replace(/\.(epub|pdf)$/i, '')}</span>
                <span class="meta">{e.format?.toUpperCase()} · {formatSize(e.size)}</span>
              </button>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
  </div>

  {#if notice}
    <div class="toast" role="status">{notice}</div>
  {/if}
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
  .loading { border-radius: 0; height: 3px; }
  .loading > div { width: 40%; animation: slide 1s ease-in-out infinite; }
  @keyframes slide { from { transform: translateX(-100%); } to { transform: translateX(250%); } }
  .dim { opacity: 0.6; }
  .toast {
    position: fixed;
    left: 50%;
    transform: translateX(-50%);
    bottom: calc(var(--safe-bottom) + 1.25rem);
    background: var(--text);
    color: var(--bg);
    padding: 0.7rem 1rem;
    border-radius: var(--radius);
    max-width: calc(100% - 2rem);
    z-index: 40;
  }
</style>
