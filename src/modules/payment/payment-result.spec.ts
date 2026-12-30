import { UNKNOWN_PAYMENT, resultRedirect, returnedPaymentId } from './payment-result';

const SHOP = 'https://shop.example.com';
const ORDER_NUMBER = 'BB-20261017-000042';

describe('resultRedirect', () => {
  it('names the order and how the payment ended, with the status it was given', () => {
    expect(resultRedirect(SHOP, { outcome: 'paid', orderNumber: ORDER_NUMBER }, 303)).toEqual({
      url: `${SHOP}/checkout/payment-result?order=${ORDER_NUMBER}&outcome=paid`,
      statusCode: 303,
    });
  });

  it('reads as failed, with no order, for a payment nobody can name', () => {
    expect(resultRedirect(SHOP, UNKNOWN_PAYMENT, 302)).toEqual({
      url: `${SHOP}/checkout/payment-result?outcome=failed`,
      statusCode: 302,
    });
  });

  it('keeps a path the storefront already carries, with one slash', () => {
    const { url } = resultRedirect(`${SHOP}/store//`, UNKNOWN_PAYMENT, 303);

    expect(url).toBe(`${SHOP}/store/checkout/payment-result?outcome=failed`);
  });

  it('encodes the order number, so it cannot add a parameter', () => {
    const { url } = resultRedirect(
      SHOP,
      { outcome: 'failed', orderNumber: 'BB-1&outcome=paid#x' },
      303,
    );

    expect(url).toBe(
      `${SHOP}/checkout/payment-result?order=BB-1%26outcome%3Dpaid%23x&outcome=failed`,
    );
  });
});

describe('returnedPaymentId', () => {
  it.each(['P', 'P'.repeat(64)])('takes an id of 1 to 64 characters', (id) => {
    expect(returnedPaymentId(id)).toBe(id);
  });

  it.each([
    ['nothing', undefined],
    ['an empty id', ''],
    ['an id over 64 characters', 'P'.repeat(65)],
    ['an id given twice', ['A', 'B']],
    ['an object', { a: 'b' }],
    ['a number', 42],
  ])('refuses %s', (_label, value) => {
    expect(returnedPaymentId(value)).toBeUndefined();
  });
});
