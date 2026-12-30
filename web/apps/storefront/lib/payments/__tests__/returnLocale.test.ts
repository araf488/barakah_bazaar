import { describe, expect, it, vi } from 'vitest';

const AWAY = new Error('NEXT_REDIRECT');
const jar = { set: vi.fn(), delete: vi.fn() };

vi.mock('next/headers', () => ({ cookies: vi.fn(async () => jar) }));
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  redirect: vi.fn(() => {
    throw AWAY;
  }),
}));
vi.mock('next-intl/server', () => ({ getLocale: vi.fn(async () => 'en') }));

const { goToPayment } = await import('../goToPayment');
const { returnLocaleFor } = await import('../returnLocale');
const { redirect } = await import('next/navigation');

describe('goToPayment', () => {
  it('remembers the language for two hours, then leaves for the payment page', async () => {
    await expect(goToPayment('https://pay.example/1')).rejects.toBe(AWAY);

    expect(jar.set).toHaveBeenCalledWith('bb_pay_locale', 'en', {
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 7200,
    });
    expect(redirect).toHaveBeenCalledWith('https://pay.example/1');
  });
});

describe('returnLocaleFor', () => {
  it('reads the remembered language on the way back from paying', () => {
    expect(returnLocaleFor('/checkout/payment-result', 'en')).toBe('en');
    expect(returnLocaleFor('/checkout/payment-result', 'bn')).toBe('bn');
  });

  it('has none without a language the shop serves', () => {
    expect(returnLocaleFor('/checkout/payment-result', undefined)).toBeUndefined();
    expect(returnLocaleFor('/checkout/payment-result', 'fr')).toBeUndefined();
  });

  it('leaves every other address to the usual default', () => {
    expect(returnLocaleFor('/', 'en')).toBeUndefined();
    expect(returnLocaleFor('/bn/checkout/payment-result', 'en')).toBeUndefined();
  });
});
