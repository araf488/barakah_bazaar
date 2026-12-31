import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { FindGuestOrderDto, GuestDeliveryDto, PlaceGuestOrderDto } from './guest-order.dto';

const LINE = { variantId: '7f2c1f0e-3f6a-4b2e-9d5a-0c1f6d1a2b3c', quantity: 2 };

const ORDER = {
  lines: [LINE],
  recipientName: 'Test Guest',
  phone: '01712345678',
  division: 'Dhaka',
  district: 'Dhaka',
  unit: 'Savar',
  addressLine: 'House 12',
  language: 'BN',
  seenTotalPoysha: 206_000,
  requestKey: '11111111-1111-4111-8111-111111111111',
};

/** The names of the fields that are refused, unknown ones included, as the global pipe does. */
const refused = async (type: new () => object, body: unknown): Promise<string[]> =>
  (
    await validate(plainToInstance(type, body), { whitelist: true, forbidNonWhitelisted: true })
  ).map(({ property }) => property);

describe('PlaceGuestOrderDto', () => {
  it('takes an order with only what is needed', async () => {
    await expect(refused(PlaceGuestOrderDto, ORDER)).resolves.toEqual([]);
  });

  it('takes the optional details too', async () => {
    const full = {
      ...ORDER,
      email: ' guest@example.com ',
      area: 'Birulia',
      postCode: '1216',
      paymentMethod: 'SSLCOMMERZ',
      deliverySlotId: '7f2c1f0e-3f6a-4b2e-9d5a-0c1f6d1a2b3c',
      deliveryDate: '2027-01-02',
      customerNote: 'Ring twice',
    };

    await expect(refused(PlaceGuestOrderDto, full)).resolves.toEqual([]);
    expect(plainToInstance(PlaceGuestOrderDto, full).email).toBe('guest@example.com');
  });

  it.each(Object.keys(ORDER))('refuses an order without %s', async (field) => {
    await expect(refused(PlaceGuestOrderDto, { ...ORDER, [field]: undefined })).resolves.toEqual([
      field,
    ]);
    await expect(refused(PlaceGuestOrderDto, { ...ORDER, [field]: null })).resolves.toEqual([
      field,
    ]);
  });

  it.each([
    ['a promo code', { promotionCode: 'EID' }, 'promotionCode'],
    ['a saved address', { addressId: 'address-1' }, 'addressId'],
    ['a phone number from elsewhere', { phone: '+15550001111' }, 'phone'],
    ['a blank name', { recipientName: '  ' }, 'recipientName'],
    ['something that is no email', { email: 'guest@' }, 'email'],
    ['an empty basket', { lines: [] }, 'lines'],
    ['the same size twice', { lines: [LINE, LINE] }, 'lines'],
    ['none of a size', { lines: [{ ...LINE, quantity: 0 }] }, 'lines'],
    ['more than 99 of a size', { lines: [{ ...LINE, quantity: 100 }] }, 'lines'],
    ['half a poysha', { seenTotalPoysha: 1.5 }, 'seenTotalPoysha'],
    ['a language we do not write in', { language: 'FR' }, 'language'],
  ])('refuses %s', async (_what, change, field) => {
    await expect(refused(PlaceGuestOrderDto, { ...ORDER, ...change })).resolves.toEqual([field]);
  });
});

describe('GuestDeliveryDto', () => {
  it('needs a basket and a whole place', async () => {
    const { lines, division, district, unit } = ORDER;

    await expect(refused(GuestDeliveryDto, { lines, division, district, unit })).resolves.toEqual(
      [],
    );
    await expect(refused(GuestDeliveryDto, {})).resolves.toEqual(
      expect.arrayContaining(['lines', 'division', 'district', 'unit']),
    );
  });
});

describe('FindGuestOrderDto', () => {
  it('reads an order number however it was typed', async () => {
    const typed = { orderNumber: ' bb-20261231-000007 ', phone: ' 01712345678 ' };

    await expect(refused(FindGuestOrderDto, typed)).resolves.toEqual([]);
    expect(plainToInstance(FindGuestOrderDto, typed)).toEqual({
      orderNumber: 'BB-20261231-000007',
      phone: '01712345678',
    });
  });

  it.each([
    ['no order number', { phone: '01712345678' }, 'orderNumber'],
    ['a blank order number', { orderNumber: '  ', phone: '01712345678' }, 'orderNumber'],
    ['no phone number', { orderNumber: 'BB-1' }, 'phone'],
    ['half a phone number', { orderNumber: 'BB-1', phone: '0171234' }, 'phone'],
  ])('refuses %s', async (_what, body, field) => {
    await expect(refused(FindGuestOrderDto, body)).resolves.toEqual([field]);
  });
});
