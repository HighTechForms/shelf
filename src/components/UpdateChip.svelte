<script lang="ts">
  import { updateReady, installUpdate } from '$lib/update';
  import { authState } from '$lib/sources';

  let busy = $state(false);
  let dismissed = $state(false);

  async function update() {
    busy = true;
    await installUpdate();
  }
</script>

<!-- The Reconnect chip takes the same spot and matters more. -->
{#if $updateReady && !dismissed && $authState !== 'reconnect'}
  <div class="wrap" role="status">
    <div class="bar">
      <span>A new version of Shelf is ready.</span>
      <button onclick={update} disabled={busy}>{busy ? 'Updating…' : 'Update'}</button>
      <button class="secondary" onclick={() => (dismissed = true)} disabled={busy}>Later</button>
    </div>
  </div>
{/if}

<style>
  .wrap {
    position: fixed;
    left: 0;
    right: 0;
    bottom: calc(var(--safe-bottom) + 1rem);
    display: flex;
    justify-content: center;
    padding: 0 1rem;
    z-index: 45;
    pointer-events: none;
  }
  .bar {
    pointer-events: auto;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.5rem 0.75rem;
    padding: 0.6rem 0.75rem 0.6rem 1rem;
    background: var(--surface);
    color: var(--text);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    box-shadow: 0 4px 16px rgb(0 0 0 / 0.2);
    max-width: 560px;
  }
  .bar span { flex: 1 1 12rem; }
</style>
