<script lang="ts">
  import { route, go } from '$lib/router';
  import { authState, getClientId } from '$lib/sources';
  import { rootFolder } from '$lib/library/root';
  import ReconnectChip from './components/ReconnectChip.svelte';
  import UpdateChip from './components/UpdateChip.svelte';
  import Welcome from './screens/Welcome.svelte';
  import Setup from './screens/Setup.svelte';
  import PickRoot from './screens/PickRoot.svelte';
  import Library from './screens/Library.svelte';
  import Reader from './screens/Reader.svelte';
  import Settings from './screens/Settings.svelte';
  import Diagnostics from './screens/Diagnostics.svelte';

  // First-run gating: Welcome → Setup → Pick folder → Library.
  const screen = $derived.by(() => {
    const first = $route.parts[0] ?? '';
    if ($authState === 'loading') return 'loading';
    if ($authState === 'signed-out') {
      if (first === 'setup') return 'setup';
      return getClientId() ? 'setup' : 'welcome';
    }
    if (first === 'setup') return 'setup';
    if (first === 'diagnostics') return 'diagnostics';
    if (first === 'settings') return 'settings';
    if (first === 'pick' || !$rootFolder) return 'pick';
    if (first === 'read' && $route.parts[1]) return 'read';
    return 'library';
  });

  // Keep the address in step with first-run redirects.
  $effect(() => {
    const first = $route.parts[0] ?? '';
    if (screen === 'welcome' && first !== 'welcome' && first !== '') go(['welcome'], undefined, true);
  });
</script>

{#if screen === 'loading'}
  <div class="screen"></div>
{:else if screen === 'welcome'}
  <Welcome />
{:else if screen === 'setup'}
  <Setup />
{:else if screen === 'pick'}
  <PickRoot />
{:else if screen === 'settings'}
  <Settings />
{:else if screen === 'diagnostics'}
  <Diagnostics />
{:else if screen === 'read'}
  {#key $route.parts[1]}
    <Reader
      fileId={$route.parts[1]}
      name={$route.query.get('name') ?? 'Book'}
      size={Number($route.query.get('size')) || undefined}
      version={$route.query.get('v') ?? undefined}
    />
  {/key}
{:else if $rootFolder}
  <Library root={$rootFolder} folderId={$route.parts[0] === 'shelf' ? $route.parts[1] : undefined} />
{/if}

<ReconnectChip />
<!-- Not over a book: updating reloads the app, and v0.1 can't keep your place. -->
{#if screen !== 'read'}<UpdateChip />{/if}
