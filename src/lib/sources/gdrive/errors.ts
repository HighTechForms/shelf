// Turns Google sign-in and Drive API failures into specific, fixable messages
// (SPEC.md: "Shelf tests the result and explains specific failures").

export interface Problem {
  code: string;
  title: string;
  message: string;
  fix?: { label: string; url: string };
  /** Shown as a list: Google error pages the user might have seen in the popup. */
  googleErrors?: { seen: string; meaning: string }[];
}

const CONSOLE = 'https://console.cloud.google.com';

/** Error pages Google shows inside its own sign-in window. Shelf never sees
 * them directly (the window just closes), so we explain them up front. */
export function googlePopupErrors(origin: string): { seen: string; meaning: string }[] {
  return [
    {
      seen: 'Error 401: invalid_client',
      meaning: 'The client ID is wrong, or the client was deleted. Copy it again from Clients in the Google Auth Platform.',
    },
    {
      seen: 'Error 400: origin_mismatch (or redirect_uri_mismatch)',
      meaning: `Add ${origin} under "Authorized JavaScript origins" on your OAuth client, save, wait a few minutes, then try again.`,
    },
    {
      seen: 'Access blocked … has not completed the Google verification process (Error 403: access_denied)',
      meaning: 'Add your Google account as a test user under Audience in the Google Auth Platform.',
    },
    {
      seen: 'Google hasn’t verified this app',
      meaning: 'Expected: it’s your own app. Click Advanced, then Go to (your app name), then Continue.',
    },
  ];
}

export function problemFromGisError(type: string, origin: string): Problem {
  switch (type) {
    case 'popup_failed_to_open':
      return {
        code: 'popup_blocked',
        title: 'The sign-in window was blocked',
        message: 'Your browser stopped Google’s sign-in window from opening. Allow pop-ups for this site, then tap Sign in again.',
      };
    case 'popup_closed':
      return {
        code: 'popup_closed',
        title: 'Sign-in didn’t finish',
        message: 'Google’s window closed before sign-in finished. If Google showed an error there, here is what it means:',
        googleErrors: googlePopupErrors(origin),
      };
    default:
      return {
        code: type || 'unknown',
        title: 'Sign-in failed',
        message: `Google’s sign-in reported “${type || 'unknown'}”. Try again; if it keeps happening, check the setup steps.`,
        googleErrors: googlePopupErrors(origin),
      };
  }
}

export function problemFromTokenError(error: string, description?: string): Problem {
  if (error === 'access_denied') {
    return {
      code: 'access_denied',
      title: 'Access wasn’t allowed',
      message: 'Google says access was denied. If you pressed Cancel, tap Sign in and choose Continue. If Google said the app is blocked, add yourself as a test user under Audience.',
      fix: { label: 'Open Audience', url: `${CONSOLE}/auth/audience` },
    };
  }
  return {
    code: error,
    title: 'Sign-in failed',
    message: `Google returned “${error}”${description ? `: ${description}` : ''}.`,
  };
}

export const MISSING_SCOPES: Problem = {
  code: 'missing_scopes',
  title: 'Shelf needs both permissions',
  message: 'On Google’s permission screen, tick both boxes: seeing your Google Drive files (read-only) and Shelf’s own app data. Then sign in again.',
};

export class DriveError extends Error {
  constructor(
    readonly status: number,
    readonly reason: string,
    message: string,
    readonly projectNumber?: string,
  ) {
    super(message);
    this.name = 'DriveError';
  }

  get retryable(): boolean {
    return (
      this.status === 429 ||
      this.status >= 500 ||
      (this.status === 403 && /rateLimitExceeded|userRateLimitExceeded/.test(this.reason))
    );
  }

  get isAuth(): boolean {
    return this.status === 401;
  }
}

interface GoogleErrorBody {
  error?: {
    code?: number;
    message?: string;
    status?: string;
    errors?: { reason?: string; message?: string }[];
    details?: { reason?: string; metadata?: Record<string, string> }[];
  };
}

export function parseDriveError(status: number, body: unknown): DriveError {
  const err = (body as GoogleErrorBody | null)?.error;
  const message = err?.message ?? `HTTP ${status}`;
  const reason =
    err?.details?.find((d) => d.reason)?.reason ??
    err?.errors?.find((e) => e.reason)?.reason ??
    err?.status ??
    '';
  const projectNumber =
    err?.details?.find((d) => d.metadata?.consumer)?.metadata?.consumer?.replace('projects/', '') ??
    message.match(/project (\d+)/)?.[1];
  return new DriveError(status, reason, message, projectNumber);
}

export function problemFromDriveError(e: DriveError): Problem {
  if (/accessNotConfigured|SERVICE_DISABLED/.test(e.reason) || /has not been used in project|is disabled/.test(e.message)) {
    const project = e.projectNumber ? `?project=${e.projectNumber}` : '';
    return {
      code: 'drive_api_disabled',
      title: 'The Google Drive API isn’t turned on',
      message: 'Your Google project needs the Google Drive API. Turn it on, wait a minute, then try again.',
      fix: { label: 'Turn on the Drive API', url: `${CONSOLE}/apis/library/drive.googleapis.com${project}` },
    };
  }
  if (/insufficientPermissions|ACCESS_TOKEN_SCOPE_INSUFFICIENT/.test(e.reason)) {
    return MISSING_SCOPES;
  }
  if (e.status === 404) {
    return {
      code: 'not_found',
      title: 'Folder not found',
      message: 'This folder is gone from Google Drive, or Shelf can no longer see it. Pick your books folder again in Settings.',
    };
  }
  if (e.retryable) {
    return {
      code: 'rate_limited',
      title: 'Google Drive is busy',
      message: 'Google asked Shelf to slow down. Wait a moment and try again.',
    };
  }
  return {
    code: e.reason || `http_${e.status}`,
    title: 'Google Drive error',
    message: e.message,
  };
}

export const OFFLINE: Problem = {
  code: 'offline',
  title: 'No connection',
  message: 'Shelf couldn’t reach Google Drive. Check your connection and try again.',
};
