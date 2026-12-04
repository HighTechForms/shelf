<script lang="ts">
  // Google setup wizard (SPEC.md "Google access modes"). Provider-specific, so
  // it lives with the Google Drive adapter. v0.1: text and links, no screenshots.
  import { onMount } from 'svelte';
  import Icon from '../../../components/Icon.svelte';
  import ProblemView from '../../../components/ProblemView.svelte';
  import { checkClientId } from './client-id';
  import { getClientId, setClientId, signInInteractive, SignInProblem } from './auth';
  import { about } from './api';
  import { loadGis } from './gis';
  import { googlePopupErrors, type Problem } from './errors';
  import type { Account } from '../types';

  let { onDone }: { onDone: (a: Account) => void } = $props();

  const C = 'https://console.cloud.google.com';
  const origin = location.origin;
  const isLocal = /^http:\/\/(localhost|127\.0\.0\.1)/.test(origin);

  let input = $state(getClientId() ?? '');
  let touched = $state(false);
  let busy = $state(false);
  let problem = $state<Problem | null>(null);
  let copied = $state('');

  const check = $derived(checkClientId(input));

  onMount(() => {
    loadGis().catch(() => {});
  });

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      copied = text;
      setTimeout(() => (copied = ''), 1500);
    } catch {
      copied = '';
    }
  }

  async function signIn() {
    touched = true;
    if (!check.ok) return;
    busy = true;
    problem = null;
    try {
      await setClientId(check.value);
      const acct = await signInInteractive(about);
      onDone(acct);
    } catch (e) {
      problem = e instanceof SignInProblem
        ? e.problem
        : { code: 'unknown', title: 'Sign-in failed', message: String((e as Error)?.message ?? e) };
    } finally {
      busy = false;
    }
  }
</script>

<div class="wizard">
  <p class="lead">
    Shelf reads your books folder through your <strong>own</strong> private Google app. Setting it up takes about
    10 minutes, once. It’s free and needs no credit card. Keep this page open in one tab and Google Cloud in another.
  </p>

  <ol class="steps">
    <li class="card">
      <h2>Create a Google Cloud project</h2>
      <p>Name it something like <em>My Shelf</em>. You don’t need billing or an organization. Once it’s created, make sure it’s selected in the project picker at the top of the page.</p>
      <a class="button secondary" href="{C}/projectcreate" target="_blank" rel="noopener">Create project <Icon name="external" size={16} /></a>
    </li>

    <li class="card">
      <h2>Turn on the Google Drive API</h2>
      <p>Open the Google Drive API page for your project and click <strong>Enable</strong>.</p>
      <a class="button secondary" href="{C}/apis/library/drive.googleapis.com" target="_blank" rel="noopener">Google Drive API <Icon name="external" size={16} /></a>
    </li>

    <li class="card">
      <h2>Set up the consent screen</h2>
      <ol class="sub">
        <li>Open <strong>Google Auth Platform</strong> and click <strong>Get started</strong>. Give the app a name (e.g. <em>My Shelf</em>), choose your email as the support email, pick <strong>External</strong> as the audience, enter your email as the contact, agree, and click <strong>Create</strong>.</li>
        <li>Go to <strong>Audience</strong> → <strong>Test users</strong> → <strong>Add users</strong>, and add the Google account that holds your books.</li>
        <li>Go to <strong>Data access</strong> → <strong>Add or remove scopes</strong>, tick <code>…/auth/drive.readonly</code> and <code>…/auth/drive.appdata</code>, then <strong>Update</strong> and <strong>Save</strong>.</li>
      </ol>
      <div class="links">
        <a class="button secondary" href="{C}/auth/overview" target="_blank" rel="noopener">Google Auth Platform <Icon name="external" size={16} /></a>
        <a class="button secondary" href="{C}/auth/audience" target="_blank" rel="noopener">Audience <Icon name="external" size={16} /></a>
        <a class="button secondary" href="{C}/auth/scopes" target="_blank" rel="noopener">Data access <Icon name="external" size={16} /></a>
      </div>
    </li>

    <li class="card">
      <h2>Create an OAuth client ID</h2>
      <p>Choose <strong>Web application</strong> as the type and name it <em>Shelf</em>. Under <strong>Authorized JavaScript origins</strong>, click <strong>Add URI</strong> and enter:</p>
      <div class="copyrow">
        <code>{origin}</code>
        <button class="secondary" onclick={() => copy(origin)}>
          <Icon name={copied === origin ? 'check' : 'copy'} size={16} /> {copied === origin ? 'Copied' : 'Copy'}
        </button>
      </div>
      {#if isLocal}
        <p class="small muted">You’re running a local copy. Add this origin as well as the GitHub Pages address.</p>
      {/if}
      <p>Leave <strong>Authorized redirect URIs</strong> empty and click <strong>Create</strong>. Copy the <strong>Client ID</strong>, which ends in <code>.apps.googleusercontent.com</code>. You don’t need the client secret.</p>
      <p class="small muted">A new origin can take a few minutes to start working.</p>
      <a class="button secondary" href="{C}/auth/clients/create" target="_blank" rel="noopener">Create client <Icon name="external" size={16} /></a>
    </li>

    <li class="card">
      <h2>Paste your client ID and sign in</h2>
      <label for="cid" class="small muted">Client ID</label>
      <input
        id="cid"
        type="text"
        bind:value={input}
        onblur={() => (touched = true)}
        placeholder="123456789012-abc….apps.googleusercontent.com"
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
        inputmode="url"
      />
      {#if (touched || input.length > 20) && !check.ok}
        <p class="field-error">{check.problem}</p>
      {/if}
      <p class="small">
        Google will say <em>“Google hasn’t verified this app.”</em> That’s expected, because it’s your own app: click
        <strong>Advanced</strong> → <strong>Go to My Shelf</strong> → <strong>Continue</strong>, and allow both permissions.
      </p>
      <button onclick={signIn} disabled={busy || !check.ok}>{busy ? 'Waiting for Google…' : 'Sign in with Google'}</button>
      <p class="small muted">Your client ID stays on this device. It’s a public identifier, not a password.</p>
    </li>
  </ol>

  {#if problem}
    <ProblemView {problem} />
  {/if}

  <details class="card help">
    <summary>What Google’s error pages mean</summary>
    <dl>
      {#each googlePopupErrors(origin) as g (g.seen)}
        <dt>{g.seen}</dt>
        <dd>{g.meaning}</dd>
      {/each}
    </dl>
  </details>
</div>

<style>
  .wizard { display: flex; flex-direction: column; gap: 1rem; }
  .lead { margin: 0; }
  .steps { margin: 0; padding: 0; list-style: none; counter-reset: step; display: flex; flex-direction: column; gap: 0.8rem; }
  .steps > li { counter-increment: step; position: relative; padding-left: 3.2rem; }
  .steps > li::before {
    content: counter(step);
    position: absolute;
    left: 1rem;
    top: 1rem;
    width: 1.6rem;
    height: 1.6rem;
    border-radius: 50%;
    background: var(--accent);
    color: var(--accent-text);
    display: grid;
    place-items: center;
    font-size: 0.85rem;
    font-weight: 600;
  }
  h2 { font-size: 1.05rem; margin: 0.1rem 0 0.5rem; }
  p { margin: 0.5rem 0; }
  .sub { padding-left: 1.1rem; margin: 0.4rem 0; }
  .sub li { margin: 0.4rem 0; }
  .links { display: flex; flex-wrap: wrap; gap: 0.5rem; }
  .copyrow { display: flex; gap: 0.5rem; align-items: center; flex-wrap: wrap; }
  .copyrow code { background: var(--bg); padding: 0.4rem 0.6rem; border-radius: 8px; word-break: break-all; -webkit-user-select: text; user-select: text; }
  code { font-size: 0.9em; }
  input { margin: 0.3rem 0; }
  .field-error { color: var(--error-text); font-size: 0.9rem; margin: 0.2rem 0 0.5rem; }
  .help summary { cursor: pointer; font-weight: 600; }
  .help dt { font-weight: 600; margin-top: 0.7rem; }
  .help dd { margin: 0.15rem 0 0; }
</style>
