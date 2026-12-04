<script lang="ts">
  import { authState, reconnect, describeError, type Problem } from '$lib/sources';
  import ProblemView from './ProblemView.svelte';

  let busy = $state(false);
  let problem = $state<Problem | null>(null);

  async function tap() {
    busy = true;
    problem = null;
    try {
      await reconnect();
    } catch (e) {
      const p = describeError(e);
      if (p !== 'reconnect') problem = p;
    } finally {
      busy = false;
    }
  }
</script>

{#if $authState === 'reconnect'}
  <div class="wrap">
    <button class="chip" onclick={tap} disabled={busy}>
      {busy ? 'Reconnecting…' : 'Reconnect to Google Drive'}
    </button>
    {#if problem}
      <div class="problem"><ProblemView {problem} /></div>
    {/if}
  </div>
{/if}

<style>
  .wrap {
    position: fixed;
    left: 0;
    right: 0;
    bottom: calc(var(--safe-bottom) + 1rem);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.5rem;
    padding: 0 1rem;
    z-index: 50;
    pointer-events: none;
  }
  .chip {
    pointer-events: auto;
    box-shadow: 0 4px 16px rgb(0 0 0 / 0.25);
  }
  .problem { pointer-events: auto; max-width: 560px; }
</style>
