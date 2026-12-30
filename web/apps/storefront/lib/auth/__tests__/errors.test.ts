import { describe, expect, it } from 'vitest';

import { authErrorFor, emailedProofErrorFor } from '../errors';

describe('authErrorFor', () => {
  it.each([
    [400, 'invalid'],
    [401, 'credentials'],
    [403, 'blocked'],
    [410, 'expired'],
    [429, 'tooMany'],
    [0, 'unavailable'],
    [503, 'unavailable'],
  ])('maps %i to %s', (status, key) => {
    expect(authErrorFor(status)).toBe(key);
  });
});

describe('emailedProofErrorFor', () => {
  it.each([
    [400, true, 'expired'],
    [400, false, 'codeRefused'],
    [410, false, 'expired'],
    [429, true, 'tooMany'],
    [0, false, 'unavailable'],
  ])('maps %i, by link %s, to %s', (status, byLink, key) => {
    expect(emailedProofErrorFor(status, byLink)).toBe(key);
  });
});
