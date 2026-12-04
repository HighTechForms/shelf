<script lang="ts">
  import { href } from '$lib/router';
  import Icon from '../components/Icon.svelte';
</script>

<div class="screen">
  <div class="scroll">
    <div class="content welcome">
      <img src="icons/icon.svg" alt="" width="88" height="88" />
      <h1>Shelf</h1>
      <p class="muted">Read the ebooks you already keep in your own cloud. Shelf never changes your files.</p>

      <h2>Where are your books?</h2>
      <a class="option card" href={href(['setup'])}>
        <Icon name="folder" size={28} />
        <span>
          <strong>My Google Drive folder</strong>
          <span class="small muted">A folder such as Books/ in your Drive</span>
        </span>
        <Icon name="chevron" size={20} />
      </a>
      <p class="small muted">OneDrive and other options come later.</p>
    </div>
  </div>
</div>

<style>
  .welcome { text-align: center; padding-top: 3rem; }
  h1 { margin: 0.5rem 0 0.25rem; font-size: 2rem; }
  h2 { margin: 2.5rem 0 1rem; font-size: 1.15rem; }
  .option {
    display: flex;
    align-items: center;
    gap: 1rem;
    text-align: left;
    text-decoration: none;
    color: var(--text);
  }
  .option > span { flex: 1; display: flex; flex-direction: column; }
  .option:active { background: var(--line); }
</style>
