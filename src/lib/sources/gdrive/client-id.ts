// Checking the OAuth client ID the user pastes into the setup wizard.

export type ClientIdCheck =
  | { ok: true; value: string }
  | { ok: false; value: string; problem: string };

const PATTERN = /^\d{6,}-[a-z0-9]{10,}\.apps\.googleusercontent\.com$/;

export function checkClientId(input: string): ClientIdCheck {
  const value = input.trim().replace(/^["'`]+|["'`]+$/g, '').replace(/\s+/g, '');
  if (!value) return { ok: false, value, problem: 'Paste your client ID.' };
  if (PATTERN.test(value)) return { ok: true, value };

  if (value.startsWith('GOCSPX-')) {
    return { ok: false, value, problem: 'That looks like the client secret. Shelf needs the client ID, which ends in .apps.googleusercontent.com. Never paste the secret anywhere.' };
  }
  if (value.startsWith('AIza')) {
    return { ok: false, value, problem: 'That looks like an API key. Shelf needs the OAuth client ID, which ends in .apps.googleusercontent.com.' };
  }
  if (/^\d+$/.test(value)) {
    return { ok: false, value, problem: 'That looks like a project number. Copy the whole client ID from Clients in the Google Auth Platform; it ends in .apps.googleusercontent.com.' };
  }
  if (/^\d+-[a-z0-9]+$/.test(value)) {
    return { ok: false, value, problem: 'The end is missing. A client ID ends in .apps.googleusercontent.com.' };
  }
  if (/^https?:\/\//.test(value)) {
    return { ok: false, value, problem: 'That is a web address. Paste the client ID instead; it ends in .apps.googleusercontent.com.' };
  }
  if (value !== value.toLowerCase() && PATTERN.test(value.toLowerCase())) {
    return { ok: true, value: value.toLowerCase() };
  }
  return { ok: false, value, problem: "That doesn't look like a client ID. It should look like 123456789012-abc123….apps.googleusercontent.com." };
}
