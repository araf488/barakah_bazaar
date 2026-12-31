import { describe, expect, it } from 'vitest';

import { fakeJar } from '../../../test/cookieJar';
import { parseLastOrder, parseOrderNumber, rememberOrder } from '../lastOrder';

describe('last order cookie', () => {
  it('remembers the number and phone for 30 days, out of reach of page script', () => {
    const jar = fakeJar();
    rememberOrder(jar, { orderNumber: 'BB-20261231-000042', phone: '01712345678' });

    expect(jar.options.get('bb_last_order')).toEqual({
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 2_592_000,
    });
    expect(parseLastOrder(jar.values.get('bb_last_order'))).toEqual({
      orderNumber: 'BB-20261231-000042',
      phone: '01712345678',
    });
  });

  it.each([
    undefined,
    '',
    'BB-1',
    '|01712345678',
    'BB-1|123',
    'BB-1|01712345678|x',
    '<b>|01712345678',
  ])('reads %s as no order', (raw) => {
    expect(parseLastOrder(raw)).toBeNull();
  });
});

describe('parseOrderNumber', () => {
  it('takes a number however it was typed', () => {
    expect(parseOrderNumber(' bb-20261231-000042 ')).toBe('BB-20261231-000042');
  });

  it.each(['', 'BB 1', 'বিবি-১', 'A'.repeat(41), 'BB-1/../x'])('refuses "%s"', (value) => {
    expect(parseOrderNumber(value)).toBeNull();
  });
});
