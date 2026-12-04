<script lang="ts">
  // Root-folder picker: an in-app folder browser built on source.list().
  import { onDestroy } from 'svelte';
  import { get } from 'svelte/store';
  import { source, type FolderRef } from '$lib/sources';
  import { Listing } from '$lib/library/listing.svelte';
  import { rootFolder, setRoot } from '$lib/library/root';
  import { recordFolder } from '$lib/library/trail';
  import { go, back } from '$lib/router';
  import Icon from '../components/Icon.svelte';
  import ProblemView from '../components/ProblemView.svelte';

  const top = source.topFolder();
  let stack = $state<FolderRef[]>([top]);
  const current = $derived(stack[stack.length - 1]);
  const listing = new Listing();
  onDestroy(() => listing.destroy());

  const folders = $derived(listing.entries.filter((e) => e.kind === 'folder'));
  const bookCount = $derived(listing.entries.filter((e) => e.kind === 'book').length);
  const hadRoot = !!get(rootFolder);

  $effect(() => {
    listing.load(current);
  });

  function open(f: FolderRef) {
    stack = [...stack, { id: f.id, name: f.name }];
  }

  function up() {
    if (stack.length > 1) stack = stack.slice(0, -1);
    else back([]);
  }

  async function choose() {
    recordFolder(current, null);
    await setRoot({ id: current.id, name: current.name });
    go([], undefined, true);
  }
</script>

<div class="screen">
  <header class="topbar">
    {#if stack.length > 1 || hadRoot}
      <button class="icon" onclick={up} aria-label="Back"><Icon name="back" /></button>
    {/if}
    <h1>Pick your books folder</h1>
  </header>

  <nav class="crumbs small">
    {#each stack as f, i (f.id)}
      {#if i > 0}<span class="muted">›</span>{/if}
      <button class="crumb" onclick={() => (stack = stack.slice(0, i + 1))} disabled={i === stack.length - 1}>{f.name}</button>
    {/each}
  </nav>

  <div class="scroll">
    {#if listing.problem}
      <div class="content"><ProblemView problem={listing.problem} /></div>
    {:else if listing.waitingForReconnect}
      <div class="content muted">Reconnect to Google Drive to see your folders.</div>
    {:else if listing.loading && !listing.entries.length}
      <div class="content muted">Loading…</div>
    {:else}
      {#if !folders.length}
        <div class="content muted">No folders in here.</div>
      {/if}
      <ul class="rows">
        {#each folders as f (f.id)}
          <li>
            <button class="row" onclick={() => open(f)}>
              <span class="glyph"><Icon name="folder" /></span>
              <span class="name">{f.name}</span>
              <Icon name="chevron" size={18} />
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  </div>

  <footer class="bar">
    <span class="small muted">
      {bookCount ? `${bookCount} book${bookCount === 1 ? '' : 's'} directly in “${current.name}”` : `“${current.name}”`}
    </span>
    <button onclick={choose} disabled={listing.loading}>Use this folder</button>
  </footer>
</div>

<style>
  .crumbs {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.15rem;
    padding: 0.4rem max(0.75rem, calc((100% - var(--col)) / 2));
    border-bottom: 1px solid var(--line);
  }
  .crumb {
    background: none;
    color: var(--accent);
    padding: 0.3rem 0.4rem;
    min-height: 32px;
    border-radius: 6px;
  }
  .crumb:disabled { color: var(--text); opacity: 1; font-weight: 600; }
  .bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: 0.75rem max(1rem, calc((100% - var(--col)) / 2)) calc(var(--safe-bottom) + 0.75rem);
    border-top: 1px solid var(--line);
    background: var(--surface);
  }
</style>
