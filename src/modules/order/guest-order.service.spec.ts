import { PinoLogger } from 'nestjs-pino';
import { createMockLogger } from '../../../test/support/mocks';
import { StorageType } from '../../infra/prisma/prisma-client';
import { CartRepository } from '../cart/cart.repository';
import { DeliveryService } from '../delivery/delivery.service';
import { GeoService } from '../geo/geo.service';
import { InventoryRepository } from '../inventory/inventory.repository';
import { NotificationService } from '../notification/notification.service';
import { PromotionService } from '../promotion/promotion.service';
import { AddressRepository } from '../user/address.repository';
import { CheckoutSources } from './checkout-sources';
import { PlaceGuestOrderDto } from './dto/guest-order.dto';
import { GuestOrderService } from './guest-order.service';
import { OrderAnnouncer } from './order-announcer';
import { OrderPlacement } from './order-placement';
import { OrderRepository, StockShortfall } from './order.repository';
import { PaymentOptions } from './payment-options';

const PHONE = '+8801712345678';
const KEY = '7f2c1f0e-3f6a-4b2e-9d5a-0c1f6d1a2b3c';

const variant = (id: string, pricePoysha: bigint) => ({
  id,
  sku: id.toUpperCase(),
  nameEn: '500g',
  pricePoysha,
  product: {
    nameEn: `Product ${id}`,
    nameBn: `পণ্য ${id}`,
    isPerishable: false,
    maxDeliveryDistanceKm: null,
    storageType: StorageType.AMBIENT,
  },
});

const order = (overrides: Record<string, unknown> = {}) => ({
  id: 'ord-1',
  userId: null,
  guestEmail: 'guest@example.com',
  guestLanguage: 'BN',
  orderNumber: 'BB-20261231-000007',
  status: 'PLACED',
  paymentMethod: 'CASH_ON_DELIVERY',
  paymentStatus: 'PENDING',
  paymentHeldAt: null,
  recipientName: 'Test Guest',
  phone: PHONE,
  division: 'Dhaka',
  district: 'Dhaka',
  upazila: 'Savar',
  area: null,
  addressLine: 'House 12',
  postCode: null,
  subtotalPoysha: 200_000n,
  deliveryFeePoysha: 6_000n,
  discountPoysha: 0n,
  totalPoysha: 206_000n,
  customerNote: 'Ring twice',
  placedAt: new Date('2026-12-31T08:00:00.000Z'),
  deliveredAt: null,
  items: [],
  events: [
    {
      fromStatus: null,
      toStatus: 'PLACED',
      note: 'a note staff wrote',
      createdAt: new Date('2026-12-31T08:00:00.000Z'),
    },
  ],
  ...overrides,
});

const request = (overrides: Partial<PlaceGuestOrderDto> = {}): PlaceGuestOrderDto =>
  Object.assign(new PlaceGuestOrderDto(), {
    lines: [{ variantId: 'v1', quantity: 2 }],
    recipientName: 'Test Guest',
    phone: '01712345678',
    division: 'Dhaka',
    district: 'Dhaka',
    unit: 'Savar',
    addressLine: 'House 12',
    language: 'BN',
    seenTotalPoysha: 206_000,
    requestKey: KEY,
    ...overrides,
  });

describe('GuestOrderService', () => {
  let repository: {
    findForGuest: jest.Mock;
    place: jest.Mock;
    findRefundOnItsWay: jest.Mock;
  };
  let carts: { findOnSale: jest.Mock };
  let inventory: { listWarehouses: jest.Mock; findSellable: jest.Mock };
  let delivery: {
    quote: jest.Mock;
    resolveFee: jest.Mock;
    listSlots: jest.Mock;
    assertSlotBookable: jest.Mock;
  };
  let geo: { validateChain: jest.Mock; validateDistrict: jest.Mock };
  let payments: { refusalFor: jest.Mock };
  let promotions: { apply: jest.Mock };
  let notifications: { notifyOrderStatus: jest.Mock };
  let logger: jest.Mocked<PinoLogger>;
  let service: GuestOrderService;

  beforeEach(() => {
    repository = {
      findForGuest: jest.fn().mockResolvedValue(undefined),
      place: jest.fn().mockResolvedValue(order()),
      findRefundOnItsWay: jest.fn().mockResolvedValue(0n),
    };
    const shop = [variant('v1', 100_000n), variant('v2', 50_000n)];
    carts = {
      findOnSale: jest.fn((ids: string[]) =>
        Promise.resolve(shop.filter(({ id }) => ids.includes(id))),
      ),
    };
    inventory = {
      listWarehouses: jest.fn().mockResolvedValue([
        {
          id: 'wh-1',
          district: 'Dhaka',
          latitude: null,
          longitude: null,
          serviceRadiusKm: null,
          storageTypes: [StorageType.AMBIENT],
        },
      ]),
      findSellable: jest.fn((ids: string[]) =>
        Promise.resolve(ids.map((variantId) => ({ warehouseId: 'wh-1', variantId, units: 50 }))),
      ),
    };
    delivery = {
      quote: jest.fn().mockResolvedValue({ ok: true, data: { feePoysha: 6_000 } }),
      resolveFee: jest.fn().mockResolvedValue({ ok: true, data: { feePoysha: 6_000n } }),
      listSlots: jest.fn().mockResolvedValue({ ok: true, data: [] }),
      assertSlotBookable: jest.fn().mockResolvedValue({ ok: true, data: undefined }),
    };
    geo = {
      validateChain: jest.fn().mockReturnValue({ ok: true, data: undefined }),
      validateDistrict: jest.fn().mockReturnValue({ ok: true, data: undefined }),
    };
    payments = { refusalFor: jest.fn().mockReturnValue(null) };
    promotions = { apply: jest.fn() };
    notifications = { notifyOrderStatus: jest.fn().mockResolvedValue(undefined) };
    logger = createMockLogger();

    const orders = repository as unknown as OrderRepository;
    const cartRepository = carts as unknown as CartRepository;
    const deliveryService = delivery as unknown as DeliveryService;
    service = new GuestOrderService(
      orders,
      new OrderPlacement(
        orders,
        new CheckoutSources(
          cartRepository,
          {} as AddressRepository,
          inventory as unknown as InventoryRepository,
          payments as unknown as PaymentOptions,
        ),
        deliveryService,
        promotions as unknown as PromotionService,
        new OrderAnnouncer(notifications as unknown as NotificationService, logger),
        logger,
      ),
      cartRepository,
      deliveryService,
      geo as unknown as GeoService,
      logger,
    );
  });

  describe('place', () => {
    it('writes an order that belongs to nobody, with what the guest left', async () => {
      const result = await service.place(
        request({ email: 'guest@example.com', customerNote: 'Ring twice' }),
      );

      expect(result.ok).toBe(true);
      expect(repository.place).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: null,
          cartId: null,
          guest: { email: 'guest@example.com', language: 'BN', key: KEY },
          paymentMethod: 'CASH_ON_DELIVERY',
          promotion: null,
          customerNote: 'Ring twice',
          subtotalPoysha: 200_000n,
          deliveryFeePoysha: 6_000n,
          totalPoysha: 206_000n,
          address: expect.objectContaining({ phone: PHONE, upazila: 'Savar', area: null }),
        }),
      );
    });

    it('tells the guest, by the details on the order', async () => {
      await service.place(request());

      expect(notifications.notifyOrderStatus).toHaveBeenCalledWith(
        'PLACED',
        expect.objectContaining({
          userId: null,
          guestEmail: 'guest@example.com',
          guestLanguage: 'BN',
          phone: PHONE,
        }),
      );
    });

    it('never looks at a promo code, even one slipped past the form', async () => {
      await service.place(Object.assign(request(), { promotionCode: 'EID' }));

      expect(promotions.apply).not.toHaveBeenCalled();
    });

    it('answers the first order when the same request comes again, and writes nothing', async () => {
      repository.findForGuest.mockResolvedValue(order());

      const result = await service.place(request());

      expect(result).toMatchObject({ ok: true, data: { orderNumber: 'BB-20261231-000007' } });
      expect(repository.findForGuest).toHaveBeenCalledWith({ guestKey: KEY }, PHONE);
      expect(repository.place).not.toHaveBeenCalled();
      expect(notifications.notifyOrderStatus).not.toHaveBeenCalled();
    });

    it('answers the order its twin wrote when both arrive at once', async () => {
      repository.findForGuest.mockResolvedValueOnce(undefined).mockResolvedValueOnce(order());
      repository.place.mockResolvedValue(null);

      await expect(service.place(request())).resolves.toMatchObject({
        ok: true,
        data: { orderNumber: 'BB-20261231-000007' },
      });
    });

    it('writes nothing while it cannot tell whether the order was already placed', async () => {
      repository.findForGuest.mockResolvedValue(null);

      await expect(service.place(request())).resolves.toMatchObject({ ok: false, status: 503 });
      expect(repository.place).not.toHaveBeenCalled();
    });

    it('checks the place the way an address book entry is checked', async () => {
      geo.validateChain.mockReturnValue({ ok: false, status: 400, message: 'No such upazila' });

      await expect(service.place(request({ area: 'Birulia' }))).resolves.toEqual({
        ok: false,
        status: 400,
        message: 'No such upazila',
      });
      expect(geo.validateChain).toHaveBeenCalledWith('Dhaka', 'Dhaka', 'Savar', 'Birulia');
      expect(repository.place).not.toHaveBeenCalled();
    });

    it('checks only the district when the guest typed the area themselves', async () => {
      await service.place(request({ unlistedLocation: true }));

      expect(geo.validateDistrict).toHaveBeenCalledWith('Dhaka', 'Dhaka');
      expect(geo.validateChain).not.toHaveBeenCalled();
    });

    it('refuses a basket with something that is no longer sold', async () => {
      const lines = [
        { variantId: 'v1', quantity: 1 },
        { variantId: 'gone', quantity: 1 },
      ];

      await expect(service.place(request({ lines }))).resolves.toEqual({
        ok: false,
        status: 409,
        message: 'Something in your basket is no longer sold. Review your basket and try again.',
      });
    });

    it.each([205_999, 206_001])(
      'refuses an order the page priced at %s when it comes to 206000',
      async (seenTotalPoysha) => {
        await expect(service.place(request({ seenTotalPoysha }))).resolves.toEqual({
          ok: false,
          status: 409,
          message:
            'Some prices have changed since you added these items. Review your basket and try again.',
        });
        expect(repository.place).not.toHaveBeenCalled();
      },
    );

    describe('how much cash a guest may owe', () => {
      /** v1 at 1000 and v2 at 500 taka, plus the fee. */
      const basket = (feePoysha: bigint) => {
        delivery.resolveFee.mockResolvedValue({ ok: true, data: { feePoysha } });
        return [
          { variantId: 'v1', quantity: 2 },
          { variantId: 'v2', quantity: 1 },
        ];
      };

      it('takes a cash order of exactly 3000 taka, delivery included', async () => {
        const lines = basket(50_000n);

        const result = await service.place(request({ lines, seenTotalPoysha: 300_000 }));

        expect(result.ok).toBe(true);
      });

      it('refuses one poysha more', async () => {
        const lines = basket(50_001n);

        await expect(service.place(request({ lines, seenTotalPoysha: 300_001 }))).resolves.toEqual({
          ok: false,
          status: 409,
          message:
            'Without an account, cash orders can be up to 3000.00 taka. Pay online, or sign in to order.',
        });
        expect(repository.place).not.toHaveBeenCalled();
      });

      it('has no such limit for an order paid online', async () => {
        const lines = basket(50_001n);

        const result = await service.place(
          request({ lines, seenTotalPoysha: 300_001, paymentMethod: 'SSLCOMMERZ' }),
        );

        expect(result.ok).toBe(true);
      });

      it('says so when the phone number has two cash orders running', async () => {
        repository.place.mockResolvedValue('cash-order-limit');

        await expect(service.place(request())).resolves.toEqual({
          ok: false,
          status: 409,
          message:
            'This phone number already has 2 cash orders on the way. Pay this one online, or wait until one arrives.',
        });
        expect(notifications.notifyOrderStatus).not.toHaveBeenCalled();
      });
    });

    it('passes on why an online method cannot take the order', async () => {
      const refusal = { ok: false, status: 409, message: 'That payment method is not available' };
      payments.refusalFor.mockReturnValue(refusal);

      await expect(service.place(request({ paymentMethod: 'SSLCOMMERZ' }))).resolves.toEqual(
        refusal,
      );
      expect(repository.place).not.toHaveBeenCalled();
    });

    it('says what ran out while the order was being written', async () => {
      repository.place.mockResolvedValue(new StockShortfall('Product v1', 1));

      await expect(service.place(request())).resolves.toEqual({
        ok: false,
        status: 409,
        message: 'Only 1 of "Product v1" left in stock. Adjust your basket and try again.',
      });
    });

    it('answers 503 when the order could not be written', async () => {
      repository.place.mockResolvedValue(null);

      await expect(service.place(request())).resolves.toMatchObject({ ok: false, status: 503 });
    });

    it('answers 500 and logs when something breaks', async () => {
      geo.validateChain.mockImplementation(() => {
        throw new Error('boom');
      });

      await expect(service.place(request())).resolves.toMatchObject({ ok: false, status: 500 });
      expect(logger.error).toHaveBeenCalledTimes(1);
    });
  });

  describe('find', () => {
    const wanted = { orderNumber: 'BB-20261231-000007', phone: '01712345678' };

    it('looks for the number and the phone number together', async () => {
      repository.findForGuest.mockResolvedValue(order());
      repository.findRefundOnItsWay.mockResolvedValue(500n);

      const result = await service.find(wanted);

      expect(repository.findForGuest).toHaveBeenCalledWith(
        { orderNumber: 'BB-20261231-000007' },
        PHONE,
      );
      expect(result).toEqual({
        ok: true,
        data: {
          orderNumber: 'BB-20261231-000007',
          status: 'PLACED',
          paymentMethod: 'CASH_ON_DELIVERY',
          paymentStatus: 'PENDING',
          paymentHeld: false,
          district: 'Dhaka',
          unit: 'Savar',
          subtotalPoysha: 200_000,
          deliveryFeePoysha: 6_000,
          discountPoysha: 0,
          totalPoysha: 206_000,
          placedAt: new Date('2026-12-31T08:00:00.000Z'),
          deliveredAt: null,
          items: [],
          events: [{ toStatus: 'PLACED', createdAt: new Date('2026-12-31T08:00:00.000Z') }],
          refundOnItsWayPoysha: 500,
        },
      });
    });

    it('leaves a payment that arrived out of the history: it moved the order nowhere', async () => {
      const at = (hour: number) => new Date(Date.UTC(2026, 11, 31, hour));
      repository.findForGuest.mockResolvedValue(
        order({
          status: 'CONFIRMED',
          events: [
            { fromStatus: null, toStatus: 'PLACED', note: null, createdAt: at(8) },
            { fromStatus: 'PLACED', toStatus: 'PLACED', note: 'Paid online.', createdAt: at(9) },
            { fromStatus: 'PLACED', toStatus: 'CONFIRMED', note: null, createdAt: at(10) },
          ] as never,
        }),
      );
      repository.findRefundOnItsWay.mockResolvedValue(0n);

      const result = await service.find(wanted);

      expect(result.ok && result.data.events).toEqual([
        { toStatus: 'PLACED', createdAt: at(8) },
        { toStatus: 'CONFIRMED', createdAt: at(10) },
      ]);
    });

    it('still shows the order when only the refund could not be read', async () => {
      repository.findForGuest.mockResolvedValue(order());
      repository.findRefundOnItsWay.mockResolvedValue(null);

      const result = await service.find(wanted);

      expect(result.ok && 'refundOnItsWayPoysha' in result.data).toBe(false);
    });

    it.each([
      [undefined, 404, 'No order matches that order number and phone number.'],
      [null, 503, 'The service is temporarily unavailable. Please try again shortly.'],
    ])('answers %s from the repository with %s', async (found, status, message) => {
      repository.findForGuest.mockResolvedValue(found);

      await expect(service.find(wanted)).resolves.toEqual({ ok: false, status, message });
    });

    it('answers 500 and logs when something breaks', async () => {
      repository.findForGuest.mockRejectedValue(new Error('boom'));

      await expect(service.find(wanted)).resolves.toMatchObject({ ok: false, status: 500 });
      expect(logger.error).toHaveBeenCalledTimes(1);
    });
  });

  describe('quote and listDeliverySlots', () => {
    const wanted = {
      lines: [
        { variantId: 'v1', quantity: 2 },
        { variantId: 'v2', quantity: 3 },
      ],
      division: 'Dhaka',
      district: 'Dhaka',
      unit: 'Savar',
    };

    it('prices delivery for what the basket costs now, not for what the browser says', async () => {
      await expect(service.quote(wanted)).resolves.toEqual({
        ok: true,
        data: { feePoysha: 6_000 },
      });
      expect(delivery.quote).toHaveBeenCalledWith(
        { division: 'Dhaka', district: 'Dhaka', unit: 'Savar' },
        350_000n,
      );
    });

    it('offers a week of windows from the hub that would pack the basket', async () => {
      await service.listDeliverySlots(wanted);

      expect(delivery.listSlots).toHaveBeenCalledWith('wh-1', false, 7);
    });

    it('says why when no hub has enough', async () => {
      inventory.findSellable.mockResolvedValue([]);

      await expect(service.listDeliverySlots(wanted)).resolves.toMatchObject({
        ok: false,
        status: 409,
        message: 'Only 0 of "Product v1" left in stock. Adjust your basket and try again.',
      });
    });

    it.each(['quote', 'listDeliverySlots'] as const)(
      '%s answers 503 when the products cannot be read, and 500 when it breaks',
      async (method) => {
        carts.findOnSale.mockResolvedValueOnce(null);
        await expect(service[method](wanted)).resolves.toMatchObject({ ok: false, status: 503 });

        carts.findOnSale.mockRejectedValueOnce(new Error('boom'));
        await expect(service[method](wanted)).resolves.toMatchObject({ ok: false, status: 500 });
        expect(logger.error).toHaveBeenCalledTimes(1);
      },
    );
  });
});
