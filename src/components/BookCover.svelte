<script lang="ts">
  // A book's cover (made on a device that downloaded it), or a title card in
  // a colour taken from the title. A ring shows how far through it you are;
  // a check shows it's on this device.
  import Icon from './Icon.svelte';

  let {
    title,
    cover,
    percent = 0,
    finished = false,
    here = false,
  }: { title: string; cover?: string; percent?: number; finished?: boolean; here?: boolean } = $props();

  const hue = $derived([...title].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 360);
  const R = 8;
  const C = 2 * Math.PI * R;
</script>

<span class="cover" style:--hue={hue}>
  {#if cover}
    <img src={cover} alt="" draggable="false" />
  {:else}
    <span class="card"><span>{title}</span></span>
  {/if}
  {#if here}
    <span class="badge here" title="On this device: opens offline"><Icon name="check" size={13} /></span>
  {/if}
  {#if finished}
    <span class="badge ring" title="Finished"><Icon name="check" size={13} /></span>
  {:else if percent > 0}
    <span class="badge ring" title="{Math.round(percent * 100)}% read">
      <svg viewBox="0 0 22 22" width="22" height="22" aria-hidden="true">
        <circle cx="11" cy="11" r={R} class="track" />
        <circle cx="11" cy="11" r={R} class="fill" stroke-dasharray={C} stroke-dashoffset={C * (1 - Math.max(0.03, percent))} />
      </svg>
    </span>
  {/if}
</span>

<style>
  .cover {
    position: relative;
    display: block;
    aspect-ratio: 2 / 3;
    border-radius: 6px;
    overflow: hidden;
    background: var(--line);
    box-shadow: 0 1px 3px rgb(0 0 0 / 0.25);
  }
  img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .card {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0.6rem;
    text-align: center;
    background: linear-gradient(160deg, hsl(var(--hue) 38% 42%), hsl(var(--hue) 42% 28%));
    color: #fff;
    font-family: Georgia, serif;
    font-size: 0.85rem;
    line-height: 1.25;
  }
  .card span {
    display: -webkit-box;
    -webkit-line-clamp: 6;
    line-clamp: 6;
    -webkit-box-orient: vertical;
    overflow: hidden;
    overflow-wrap: anywhere;
  }
  .badge {
    position: absolute;
    bottom: 5px;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgb(0 0 0 / 0.6);
    color: #fff;
  }
  .here { left: 5px; }
  .ring { right: 5px; }
  svg { transform: rotate(-90deg); }
  circle { fill: none; stroke-width: 3; }
  .track { stroke: rgb(255 255 255 / 0.3); }
  .fill { stroke: #fff; stroke-linecap: round; }
</style>
