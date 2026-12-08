import { describe, expect, it } from 'vitest';

import { staffErrorOf } from '../staffCall';

describe('staffErrorOf', () => {
  it.each([400, 409, 502])('keeps the API’s own reason on a %i', (status) => {
    expect(staffErrorOf(status, 'A refund cannot exceed the amount captured.')).toBe(
      'A refund cannot exceed the amount captured.',
    );
  });

  it('falls back to a fixed sentence when such a refusal carries no reason', () => {
    expect(staffErrorOf(409, null)).toBe(
      'That could not be done. Reload the page and check the details.',
    );
  });

  it.each([
    [401, 'Your session has ended. Sign in again to continue.'],
    [403, 'Your role cannot do this.'],
    [404, 'This record no longer exists. Reload the page.'],
    [429, 'Too many attempts. Wait a minute and try again.'],
    [0, 'The server cannot be reached right now. Try again in a moment.'],
    [503, 'The server cannot be reached right now. Try again in a moment.'],
  ])('answers a %i with a fixed sentence, never the API’s words', (status, sentence) => {
    expect(staffErrorOf(status, 'internal detail')).toBe(sentence);
  });
});
