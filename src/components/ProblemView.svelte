<script lang="ts">
  import type { Problem } from '$lib/sources';
  import Icon from './Icon.svelte';

  let { problem }: { problem: Problem } = $props();
</script>

<div class="notice error" role="alert">
  <h3>{problem.title}</h3>
  <p>{problem.message}</p>
  {#if problem.googleErrors}
    <dl>
      {#each problem.googleErrors as g (g.seen)}
        <dt>{g.seen}</dt>
        <dd>{g.meaning}</dd>
      {/each}
    </dl>
  {/if}
  {#if problem.fix}
    <p>
      <a class="button secondary" href={problem.fix.url} target="_blank" rel="noopener">
        {problem.fix.label} <Icon name="external" size={16} />
      </a>
    </p>
  {/if}
</div>

<style>
  dl { margin: 0.5rem 0 0; }
  dt { font-weight: 600; margin-top: 0.6rem; }
  dd { margin: 0.15rem 0 0; }
  .button { color: inherit; border-color: currentColor; }
</style>
