<script lang="ts">
  import { account, signOut, getClientId } from '$lib/sources';
  import { rootFolder, clearRoot } from '$lib/library/root';
  import { forgetLibrary } from '$lib/library/forget';
  import { onDevice, listBooks, removeAllBooks, type LocalBook } from '$lib/storage/books';
  import { formatSize } from '$lib/library/listing.svelte';
  import { prefs, setPrefs, type Theme } from '$lib/reader/prefs';
  const themes: { id: Theme; label: string }[] = [
    { id: 'system', label: 'Auto' },
    { id: 'light', label: 'Light' },
    { id: 'sepia', label: 'Sepia' },
    { id: 'dark', label: 'Dark' },
    { id: 'black', label: 'Black' },
  ];
  import { href, go, back } from '$lib/router';
  import Icon from '../components/Icon.svelte';
  import { updateReady, checkForUpdate, installUpdate, type CheckResult } from '$lib/update';

  const clientId = getClientId() ?? '';
  const shortId = clientId ? `${clientId.slice(0, 8)}…${clientId.slice(clientId.indexOf('.apps'))}` : 'not set';
  let confirming = $state(false);
  let copied = $state('');

  async function copyClientId() {
    try {
      await navigator.clipboard.writeText(clientId);
      copied = 'Copied';
    } catch {
      copied = 'Couldn’t copy';
    }
    setTimeout(() => (copied = ''), 2000);
  }

  // Books on this device. Return to Shelf for single books comes in v1.0;
  // until then, one button clears them all.
  let books = $state<LocalBook[]>([]);
  let confirmRemove = $state(false);
  const used = $derived(books.reduce((n, b) => n + (b.size || 0), 0));
  $effect(() => {
    void $onDevice;
    listBooks().then((b) => (books = b));
  });
  async function removeAll() {
    await removeAllBooks();
    confirmRemove = false;
  }

  let checking = $state(false);
  let checked = $state<CheckResult | null>(null);
  let updating = $state(false);

  async function check() {
    checking = true;
    checked = await checkForUpdate();
    checking = false;
  }

  async function update() {
    updating = true;
    await installUpdate();
  }

  const checkMessage: Record<CheckResult, string> = {
    ready: '',
    current: 'You have the latest version.',
    offline: 'Couldn’t check: you seem to be offline.',
    unavailable: 'Updates can’t be checked in this browser window.',
  };

  async function doSignOut() {
    await signOut();
    await clearRoot();
    await forgetLibrary();
    go(['setup'], undefined, true);
  }
</script>

<div class="screen">
  <header class="topbar">
    <button class="icon" onclick={() => back([])} aria-label="Back"><Icon name="back" /></button>
    <h1>Settings</h1>
  </header>
  <div class="scroll">
    <div class="content stack">
      <section class="card">
        <h2>Google Drive</h2>
        <dl>
          <dt>Account</dt>
          <dd>{$account?.name ?? 'Signed out'}{#if $account?.email}<br /><span class="muted small">{$account.email}</span>{/if}</dd>
          <dt>Books folder</dt>
          <dd>{$rootFolder?.name ?? 'Not chosen'} · <a href={href(['pick'])}>Change</a></dd>
          <dt>Client ID</dt>
          <dd>
            <code>{shortId}</code> ·
            {#if clientId}<button class="inline" onclick={copyClientId}>{copied || 'Copy'}</button> ·{/if}
            <a href={href(['setup'])}>Change</a>
          </dd>
        </dl>
        {#if confirming}
          <div class="notice warn">
            <p>Sign out of Google Drive on this device? Shelf forgets the sign-in, your books folder choice and the books downloaded to this device. Your client ID stays, so signing in again is quick. Nothing in your Drive changes.</p>
            <div class="actions">
              <button onclick={doSignOut}>Sign out</button>
              <button class="secondary" onclick={() => (confirming = false)}>Cancel</button>
            </div>
          </div>
        {:else}
          <button class="secondary" onclick={() => (confirming = true)}>Sign out</button>
        {/if}
      </section>

      <a class="card link" href={href(['diagnostics'])}>
        <span>
          <strong>Diagnostics</strong><br />
          <span class="small muted">Sign-in log and checks for Gate 1</span>
        </span>
        <Icon name="chevron" size={18} />
      </a>

      <section class="card">
        <h2>Theme</h2>
        <div class="themes">
          {#each themes as t (t.id)}
            <button class="choice" class:on={$prefs.theme === t.id} onclick={() => setPrefs({ theme: t.id })}>{t.label}</button>
          {/each}
        </div>
        <p class="small muted">For Shelf and your books. Auto follows your device. Fonts and sizes are in the reader’s Aa.</p>
      </section>

      <section class="card">
        <h2>Reading</h2>
        <label class="toggle">
          <input type="checkbox" checked={$prefs.showBlankPages} onchange={(e) => setPrefs({ showBlankPages: e.currentTarget.checked })} />
          <span>
            Show blank pages
            <span class="small muted">Off: EPUB pages with nothing on them are turned past.</span>
          </span>
        </label>
      </section>

      <section class="card">
        <h2>Books on this device</h2>
        {#if books.length}
          <p class="version">{books.length} book{books.length === 1 ? '' : 's'} · {formatSize(used)}. They open offline.</p>
          {#if confirmRemove}
            <div class="notice warn">
              <p>Remove all {books.length} downloaded book{books.length === 1 ? '' : 's'} from this device? They stay in your Drive and download again when you open them.</p>
              <div class="actions">
                <button onclick={removeAll}>Remove all</button>
                <button class="secondary" onclick={() => (confirmRemove = false)}>Cancel</button>
              </div>
            </div>
          {:else}
            <button class="secondary" onclick={() => (confirmRemove = true)}>Remove all downloaded books</button>
          {/if}
        {:else}
          <p class="small muted">None yet. Books you open are kept here so they open instantly, even offline.</p>
        {/if}
      </section>

      <section class="card">
        <h2>App</h2>
        <p class="version">Shelf {__APP_VERSION__} · v0.1 preview</p>
        {#if $updateReady}
          <p class="small">A new version is ready. Updating reloads Shelf.</p>
          <button onclick={update} disabled={updating}>{updating ? 'Updating…' : 'Update now'}</button>
        {:else}
          <button class="secondary" onclick={check} disabled={checking}>{checking ? 'Checking…' : 'Check for updates'}</button>
          {#if checked && checkMessage[checked]}<p class="small muted">{checkMessage[checked]}</p>{/if}
        {/if}
      </section>
    </div>
  </div>
</div>

<style>
  .toggle { display: flex; gap: 0.75rem; align-items: flex-start; }
  .toggle input { width: 1.2rem; height: 1.2rem; margin-top: 0.15rem; accent-color: var(--accent); }
  .toggle .small { display: block; }
  .stack { display: flex; flex-direction: column; gap: 1rem; }
  h2 { margin: 0 0 0.5rem; font-size: 1.05rem; }
  .version { margin: 0 0 0.75rem; }
  .themes { display: flex; flex-wrap: wrap; gap: 0.4rem; }
  .choice { background: var(--bg); color: var(--text); border: 1px solid var(--line); padding: 0.4rem 0.9rem; min-height: 38px; font-weight: normal; }
  .choice.on { background: var(--accent); color: var(--accent-text); border-color: var(--accent); }
  .card p.small { margin: 0.5rem 0; }
  dl { margin: 0 0 1rem; display: grid; grid-template-columns: max-content 1fr; gap: 0.5rem 1rem; }
  dt { color: var(--muted); }
  dd { margin: 0; overflow-wrap: anywhere; }
  .actions { display: flex; gap: 0.5rem; margin-top: 0.5rem; }
  .link { display: flex; align-items: center; justify-content: space-between; text-decoration: none; color: var(--text); }
  .inline { background: none; color: var(--accent); padding: 0; min-height: 0; font: inherit; text-decoration: underline; }
</style>
