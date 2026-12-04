import { describe, it, expect } from 'vitest';
import { checkClientId } from './client-id';

const GOOD = '123456789012-abcdefghijklmnop0123456789abcdef.apps.googleusercontent.com';

describe('checkClientId', () => {
  it('accepts a real-looking client ID', () => {
    expect(checkClientId(GOOD)).toEqual({ ok: true, value: GOOD });
  });

  it('trims spaces, quotes and line breaks from a paste', () => {
    expect(checkClientId(`  "${GOOD}"\n`)).toEqual({ ok: true, value: GOOD });
  });

  it('lower-cases an otherwise valid ID', () => {
    expect(checkClientId(GOOD.toUpperCase().replace('.APPS.GOOGLEUSERCONTENT.COM', '.apps.googleusercontent.com'))).toMatchObject({ ok: true, value: GOOD });
  });

  it.each([
    ['', /Paste/],
    ['GOCSPX-abcdef123456', /client secret/],
    ['AIzaSyA1234567890abcdef', /API key/],
    ['123456789012', /project number/],
    ['123456789012-abcdefghijklmnop', /end is missing/],
    ['https://hightechforms.github.io', /web address/],
    ['hello world', /doesn't look like/],
  ])('explains what is wrong with %j', (input, msg) => {
    const r = checkClientId(input);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.problem).toMatch(msg);
  });
});
