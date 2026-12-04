// Loads Google Identity Services and wraps its token client in a promise.

const GIS_SRC = 'https://accounts.google.com/gsi/client';

let loading: Promise<void> | null = null;

export function loadGis(): Promise<void> {
  if (typeof google !== 'undefined' && google.accounts?.oauth2) return Promise.resolve();
  if (!loading) {
    loading = new Promise<void>((resolve, reject) => {
      const s = document.createElement('script');
      s.src = GIS_SRC;
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => {
        loading = null;
        reject(new GisError('script_failed', 'Couldn’t load Google sign-in. Check your connection.'));
      };
      document.head.append(s);
    });
  }
  return loading;
}

/** A failure reported by GIS itself (popup blocked or closed, etc.). */
export class GisError extends Error {
  constructor(readonly type: string, message?: string) {
    super(message ?? type);
    this.name = 'GisError';
  }
}

/** Google answered, but with an OAuth error (e.g. access_denied). */
export class TokenError extends Error {
  constructor(readonly error: string, readonly description?: string) {
    super(description ?? error);
    this.name = 'TokenError';
  }
}

export interface TokenRequest {
  clientId: string;
  scopes: readonly string[];
  /** '' = only show UI if needed; 'consent' / 'select_account' force it. */
  prompt?: '' | 'consent' | 'select_account';
  /** Email of the account to use, so Google can skip the chooser. */
  hint?: string;
}

export async function requestToken(req: TokenRequest): Promise<google.accounts.oauth2.TokenResponse> {
  await loadGis();
  return new Promise((resolve, reject) => {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: req.clientId,
      scope: req.scopes.join(' '),
      include_granted_scopes: true,
      login_hint: req.hint,
      callback: (resp) => {
        if (resp.error) reject(new TokenError(resp.error, resp.error_description));
        else resolve(resp);
      },
      error_callback: (err) => reject(new GisError(err.type)),
    });
    const config: google.accounts.oauth2.OverridableTokenClientConfig = {};
    if (req.prompt !== undefined) config.prompt = req.prompt;
    client.requestAccessToken(config);
  });
}

export async function revokeToken(token: string): Promise<void> {
  try {
    await loadGis();
    await new Promise<void>((resolve) => google.accounts.oauth2.revoke(token, () => resolve()));
  } catch {
    // Offline or already revoked: local sign-out still happens.
  }
}
