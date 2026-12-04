<script lang="ts">
  import { SourceSetup, type Account } from '$lib/sources';
  import { get } from 'svelte/store';
  import { rootFolder } from '$lib/library/root';
  import { go, back } from '$lib/router';
  import Icon from '../components/Icon.svelte';

  function done(_a: Account) {
    go(get(rootFolder) ? [] : ['pick'], undefined, true);
  }
</script>

<div class="screen">
  <header class="topbar">
    <button class="icon" onclick={() => back(['welcome'])} aria-label="Back"><Icon name="back" /></button>
    <h1>Connect Google Drive</h1>
  </header>
  <div class="scroll">
    <div class="content">
      <SourceSetup onDone={done} />
    </div>
  </div>
</div>
