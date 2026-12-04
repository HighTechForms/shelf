<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import { authState, tokenExpiresAt, checkAppFolder } from '$lib/sources';
  import { logEntries, loadLog, clearLog, formatLog, type LogEntry } from '$lib/diagnostics/log';
  import { back } from '$lib/router';
  import Icon from '../components/Icon.svelte';

  let now = $state(Date.now());
  let checkMsg = $state('');
  let checking = $state(false);
  let copied = $state(false);
  let confirmClear = $state(false);
  const timer = setInterval(() => (now = Date.now()), 15_000);
  onDestroy(() => clearInterval(timer));
  onMount(() => { loadLog(); });

  const installed = typeof matchMedia !== 'undefined' && matchMedia('(display-mode: standalone)').matches;
  const newestFirst = $derived([...$logEntries].reverse());
  const counts = $derived(
    $logEntries.reduce<Record<string, number>>((acc, e) => ((acc[e.kind] = (acc[e.kind] ?? 0) + 1), acc), {}),
  );

  function tokenStatus(exp: number | null, t: number): string {
    if (!exp) return 'none';
    const mins = Math.round((exp - t) / 60_000);
    return mins > 0 ? `valid for ${mins} more min` : `expired ${-mins} min ago`;
  }

  async function runCheck() {
    checking = true;
    checkMsg = '';
    try {
      checkMsg = await checkAppFolder();
    } catch (e) {
      checkMsg = (e as Error).message;
    } finally {
      checking = false;
    }
  }

  async function copyLog() {
    const header = `Shelf ${__APP_VERSION__} · ${navigator.userAgent} · ${installed ? 'installed' : 'browser'}\n`;
    await navigator.clipboard.writeText(header + formatLog($logEntries));
    copied = true;
    setTimeout(() => (copied = false), 1500);
  }

  const time = (e: LogEntry) => new Date(e.at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
</script>

<div class="screen">
  <header class="topbar">
    <button class="icon" onclick={() => back(['settings'])} aria-label="Back"><Icon name="back" /></button>
    <h1>Diagnostics</h1>
  </header>
  <div class="scroll">
    <div class="content stack">
      <section class="card">
        <dl>
          <dt>Sign-in</dt><dd>{$authState}</dd>
          <dt>Token</dt><dd>{tokenStatus($tokenExpiresAt, now)}</dd>
          <dt>Running</dt><dd>{installed ? 'as installed app' : 'in a browser tab'}</dd>
          <dt>Totals</dt>
          <dd class="small">
            {#each Object.entries(counts) as [k, n] (k)}<span class="tag">{k} {n}</span>{/each}
          </dd>
        </dl>
        <div class="actions">
          <button class="secondary" onclick={runCheck} disabled={checking}>{checking ? 'Checking…' : 'Test app folder'}</button>
          <button class="secondary" onclick={copyLog}><Icon name={copied ? 'check' : 'copy'} size={16} /> {copied ? 'Copied' : 'Copy log'}</button>
          {#if confirmClear}
            <button onclick={() => { clearLog(); confirmClear = false; }}>Really clear?</button>
          {:else}
            <button class="secondary" onclick={() => (confirmClear = true)}>Clear log</button>
          {/if}
        </div>
        {#if checkMsg}<p class="small">{checkMsg}</p>{/if}
      </section>

      <section>
        <h2>Sign-in log <span class="muted small">(this device only, newest first)</span></h2>
        {#if !newestFirst.length}
          <p class="muted">Nothing yet.</p>
        {/if}
        <ul class="log">
          {#each newestFirst as e, i (e.at + i)}
            <li class={e.kind}>
              <div class="line1"><strong>{e.kind}</strong> <span class="muted">{time(e)}</span></div>
              {#if e.detail}<div>{e.detail}</div>{/if}
              <div class="muted">{e.ctx}</div>
            </li>
          {/each}
        </ul>
      </section>
    </div>
  </div>
</div>

<style>
  .stack { display: flex; flex-direction: column; gap: 1rem; }
  h2 { font-size: 1.05rem; margin: 0 0 0.5rem; }
  dl { margin: 0 0 1rem; display: grid; grid-template-columns: max-content 1fr; gap: 0.4rem 1rem; }
  dt { color: var(--muted); }
  dd { margin: 0; }
  .tag { display: inline-block; background: var(--bg); border-radius: 6px; padding: 0.1rem 0.4rem; margin: 0 0.3rem 0.3rem 0; }
  .actions { display: flex; flex-wrap: wrap; gap: 0.5rem; }
  .log { list-style: none; margin: 0; padding: 0; font-size: 0.85rem; }
  .log li { padding: 0.55rem 0.75rem; border-left: 3px solid var(--line); margin-bottom: 0.4rem; background: var(--surface); border-radius: 0 8px 8px 0; }
  .log li.renew-ok, .log li.sign-in { border-left-color: #3c8d5a; }
  .log li.renew-blocked, .log li.token-expired, .log li.reconnect { border-left-color: #d49a1f; }
  .log li.renew-failed, .log li.api-error { border-left-color: #c0392b; }
  .line1 { display: flex; justify-content: space-between; gap: 1rem; }
</style>
