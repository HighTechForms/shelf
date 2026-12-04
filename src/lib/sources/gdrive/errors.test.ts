import { describe, it, expect } from 'vitest';
import { parseDriveError, problemFromDriveError, problemFromGisError, problemFromTokenError } from './errors';

describe('Drive error mapping', () => {
  it('spots a disabled Drive API and links to it with the project number', () => {
    const body = {
      error: {
        code: 403,
        message: 'Google Drive API has not been used in project 123456789012 before or it is disabled.',
        status: 'PERMISSION_DENIED',
        errors: [{ reason: 'accessNotConfigured' }],
        details: [{ reason: 'SERVICE_DISABLED', metadata: { consumer: 'projects/123456789012' } }],
      },
    };
    const e = parseDriveError(403, body);
    expect(e.projectNumber).toBe('123456789012');
    const p = problemFromDriveError(e);
    expect(p.code).toBe('drive_api_disabled');
    expect(p.fix?.url).toContain('drive.googleapis.com?project=123456789012');
  });

  it('finds the project number in the message when details are missing', () => {
    const e = parseDriveError(403, { error: { message: 'API has not been used in project 42 before', errors: [{ reason: 'accessNotConfigured' }] } });
    expect(problemFromDriveError(e).fix?.url).toContain('?project=42');
  });

  it('flags missing scopes', () => {
    const e = parseDriveError(403, { error: { message: 'Insufficient Permission', errors: [{ reason: 'insufficientPermissions' }] } });
    expect(problemFromDriveError(e).code).toBe('missing_scopes');
  });

  it('marks rate limits and server errors as retryable, 401 as auth', () => {
    expect(parseDriveError(429, null).retryable).toBe(true);
    expect(parseDriveError(503, null).retryable).toBe(true);
    expect(parseDriveError(403, { error: { errors: [{ reason: 'userRateLimitExceeded' }] } }).retryable).toBe(true);
    expect(parseDriveError(403, { error: { errors: [{ reason: 'forbidden' }] } }).retryable).toBe(false);
    expect(parseDriveError(401, null).isAuth).toBe(true);
  });

  it('copes with a non-JSON error body', () => {
    const e = parseDriveError(500, null);
    expect(e.message).toBe('HTTP 500');
  });
});

describe('sign-in error mapping', () => {
  it('explains a blocked popup', () => {
    expect(problemFromGisError('popup_failed_to_open', 'https://x.github.io').code).toBe('popup_blocked');
  });

  it('lists Google error pages, with the right origin, when the popup closes', () => {
    const p = problemFromGisError('popup_closed', 'https://x.github.io');
    expect(p.googleErrors?.some((g) => g.seen.includes('invalid_client'))).toBe(true);
    expect(p.googleErrors?.some((g) => g.meaning.includes('https://x.github.io'))).toBe(true);
  });

  it('points access_denied at test users', () => {
    expect(problemFromTokenError('access_denied').fix?.url).toContain('/auth/audience');
  });
});
