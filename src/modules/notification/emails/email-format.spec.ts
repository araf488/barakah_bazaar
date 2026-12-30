import { Language } from '../../../infra/prisma/prisma-client';
import { countIn, dateIn, deliveryWindowIn, moneyIn, moneyOffIn } from './email-format';

/** Intl puts thin and unbreakable spaces around times; which ones depends on its version. */
const plain = (text: string): string => text.replace(/\s/g, ' ').replace(/ ?– ?/, ' – ');

describe('email formats', () => {
  it('writes money as the storefront does, in the digits of the language', () => {
    expect(moneyIn(Language.EN, 12_345_650n)).toBe('৳123,456.50');
    expect(moneyIn(Language.BN, 12_345_650n)).toBe('৳১,২৩,৪৫৬.৫০');
    expect(moneyIn(Language.EN, 0n)).toBe('৳0.00');
    expect(moneyOffIn(Language.EN, 20_000n)).toBe('−৳200.00');
  });

  it('writes counts in the digits of the language', () => {
    expect(countIn(Language.EN, 24)).toBe('24');
    expect(countIn(Language.BN, 24)).toBe('২৪');
  });

  it('dates an order by the day it was in Dhaka, not in London', () => {
    // 19:00 on the 30th in London is 01:00 on the 31st in Dhaka.
    expect(dateIn(Language.EN, new Date('2026-12-30T19:00:00.000Z'))).toBe('31 Dec 2026');
    expect(dateIn(Language.BN, new Date('2026-12-30T19:00:00.000Z'))).toContain('৩১');
  });

  it('names the delivery day and window exactly as they are stored', () => {
    const window = { startMinute: 600, endMinute: 780 };
    const english = plain(
      deliveryWindowIn(Language.EN, new Date('2027-01-01T00:00:00.000Z'), window),
    );

    expect(english).toMatch(/^Fri,? 1 Jan, 10:00 am – 1:00 pm$/);
    expect(deliveryWindowIn(Language.BN, new Date('2027-01-01T00:00:00.000Z'), window)).toContain(
      '১০:০০',
    );
  });
});
