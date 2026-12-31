import { describe, expect, it } from 'vitest';

import { guestDetails } from '../../../test/guest';
import { parseGuestDetails, serializeGuestDetails } from '../details';
import { isEmail } from '../email';

const encoded = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

describe('guest details cookie', () => {
  it('reads back everything that was typed, Bangla included', () => {
    const details = guestDetails({
      recipientName: 'রহিম উদ্দিন',
      email: 'guest@example.com',
      area: 'সাভার বাজার',
      postCode: '1340',
      unlistedLocation: true,
    });
    expect(parseGuestDetails(serializeGuestDetails(details))).toEqual(details);
  });

  it('leaves out what was not typed', () => {
    expect(Object.keys(parseGuestDetails(serializeGuestDetails(guestDetails()))!)).toEqual([
      'recipientName',
      'phone',
      'division',
      'district',
      'unit',
      'addressLine',
      'requestKey',
    ]);
  });

  it('fits in a browser cookie at its very longest, in Bangla', () => {
    const longest = guestDetails({
      recipientName: 'ক'.repeat(120),
      addressLine: 'ক'.repeat(255),
      unit: 'ক'.repeat(80),
      area: 'ক'.repeat(80),
      division: 'Mymensingh',
      district: 'Brahmanbaria',
      email: `${'a'.repeat(241)}@example.com`,
      postCode: '1340',
      unlistedLocation: true,
    });
    const value = serializeGuestDetails(longest);
    expect(encodeURIComponent(value)).toBe(value);
    expect(value.length).toBeLessThan(3_900);
  });

  it.each([
    ['nothing', undefined],
    ['an empty cookie', ''],
    ['not our encoding', '%%%'],
    ['not an object', encoded(null)],
    ['no request key', encoded({ ...guestDetails(), requestKey: '' })],
    ['a phone that is not one', encoded(guestDetails({ phone: '12345' }))],
    ['no place', encoded(guestDetails({ unit: '' }))],
    ['a field of the wrong kind', encoded({ ...guestDetails(), addressLine: { a: 1 } })],
  ])('reads %s as nothing typed', (_case, raw) => {
    expect(parseGuestDetails(raw)).toBeNull();
  });

  it('drops an email that is not one and any field it does not know', () => {
    const raw = encoded({ ...guestDetails(), email: 'nope', role: 'ADMIN' });
    expect(parseGuestDetails(raw)).toEqual(guestDetails());
  });
});

describe('isEmail', () => {
  it.each(['a@b.co', 'first.last+shop@mail.example.com'])('takes %s', (value) => {
    expect(isEmail(value)).toBe(true);
  });

  it.each(['', 'a', 'a@b', 'a b@c.co', '@b.co', 'a@b.', 'a@@b.co', `${'a'.repeat(250)}@b.co`])(
    'refuses "%s"',
    (value) => {
      expect(isEmail(value)).toBe(false);
    },
  );
});
