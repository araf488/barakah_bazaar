import { HttpStatus } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { AuthenticatedUser } from '../../common/types/authenticated-user';
import {
  OrderStatus,
  PaymentMethod,
  UserRole,
  StorageType,
} from '../../infra/prisma/prisma-client';
import { createMockLogger } from '../../../test/support/mocks';
import { addressFixture } from '../../../test/support/user-fixtures';
import { AuthService } from '../auth/auth.service';
import { CartRepository } from '../cart/cart.repository';
import { InventoryRepository } from '../inventory/inventory.repository';
import { AddressRepository } from '../user/address.repository';
import { AdminOrderQueryDto, OrderQueryDto, PlaceOrderDto } from './dto/order.dto';
import { DeliveryService } from '../delivery/delivery.service';
import { PromotionService } from '../promotion/promotion.service';
import { NotificationService } from '../notification/notification.service';
import { CheckoutSources } from './checkout-sources';
import { OrderAnnouncer } from './order-announcer';
import { OrderPlacement } from './order-placement';
import { PaymentOptions } from './payment-options';
import { OrderRepository, StockShortfall } from './order.repository';
import { OrderService } from './order.service';

const customer: AuthenticatedUser = {
  userId: '11111111-1111-1111-1111-111111111111',
  sessionId: 'session-1',
  email: 'test@example.com',
  role: UserRole.CUSTOMER,
};

const staff: AuthenticatedUser = {
  userId: 'sub-2',
  sessionId: 'session-1',
  email: 'test@example.com',
  role: UserRole.OPS,
};

const cartLine = (overrides = {}) => ({
  variantId: 'var-1',
  quantity: 2,
  unitPricePoyshaAtAdd: 125000n,
  variant: {
    sku: 'ALM-500',
    nameEn: '500g',
    pricePoysha: 125000n,
    product: {
      nameEn: 'Almonds',
      nameBn: 'কাঠবাদাম',
      isPerishable: false,
      maxDeliveryDistanceKm: null,
      storageType: StorageType.AMBIENT,
    },
  },
  ...overrides,
});

const cart = (items: unknown[] = [cartLine()]) => ({ id: 'cart-1', items });

const order = (overrides = {}) => ({
  id: 'ord-1',
  userId: 'user-1' as string | null,
  guestEmail: null,
  guestLanguage: null,
  orderNumber: 'BB-20260830-000001',
  status: OrderStatus.PLACED,
  paymentMethod: PaymentMethod.CASH_ON_DELIVERY,
  paymentStatus: 'PENDING',
  paymentHeldAt: null,
  warehouseId: 'wh-1',
  recipientName: 'Rahim',
  phone: '+8801712345678',
  division: 'Dhaka',
  district: 'Dhaka',
  upazila: 'Savar',
  area: null,
  addressLine: 'House 12',
  postCode: null,
  subtotalPoysha: 250000n,
  deliveryFeePoysha: 0n,
  discountPoysha: 0n,
  totalPoysha: 250000n,
  customerNote: null,
  placedAt: new Date(),
  deliveredAt: null,
  items: [],
  events: [],
  ...overrides,
});

const placeDto = (overrides: Partial<PlaceOrderDto> = {}): PlaceOrderDto =>
  Object.assign(new PlaceOrderDto(), { addressId: 'address-1', ...overrides });

const sellable = (warehouseId: string, units: number, variantId = 'var-1') => ({
  warehouseId,
  variantId,
  units,
});

describe('OrderService', () => {
  let repository: Record<string, jest.Mock>;
  let cartRepository: Record<string, jest.Mock>;
  let addressRepository: Record<string, jest.Mock>;
  let inventoryRepository: Record<string, jest.Mock>;
  let paymentOptions: { refusalFor: jest.Mock };
  let authService: { resolveActiveUserId: jest.Mock };
  let notifications: { notifyOrderStatus: jest.Mock };
  let delivery: { resolveFee: jest.Mock; assertSlotBookable: jest.Mock; listSlots: jest.Mock };
  let promotions: { apply: jest.Mock };
  let logger: jest.Mocked<PinoLogger>;
  let service: OrderService;

  beforeEach(() => {
    repository = {
      place: jest.fn().mockResolvedValue(order()),
      findById: jest.fn().mockResolvedValue(order()),
      findForUser: jest.fn().mockResolvedValue(order()),
      findPage: jest.fn().mockResolvedValue({ items: [order()], total: 1 }),
      transition: jest.fn().mockResolvedValue(order({ status: OrderStatus.CONFIRMED })),
      holdActive: jest.fn().mockResolvedValue(true),
      hasCapturedCharge: jest.fn().mockResolvedValue(false),
      findRefundOnItsWay: jest.fn().mockResolvedValue(0n),
      switchToCod: jest
        .fn()
        .mockResolvedValue(order({ paymentMethod: PaymentMethod.CASH_ON_DELIVERY })),
    };
    cartRepository = { findOrCreate: jest.fn().mockResolvedValue(cart()) };
    addressRepository = { findOneForUser: jest.fn().mockResolvedValue(addressFixture()) };
    inventoryRepository = {
      listWarehouses: jest.fn().mockResolvedValue([
        {
          id: 'wh-1',
          district: 'Dhaka',
          latitude: null,
          longitude: null,
          serviceRadiusKm: null,
          storageTypes: [StorageType.AMBIENT, StorageType.CHILLED, StorageType.FROZEN],
        },
      ]),
      // Fifty of everything at every hub the test has opened.
      findSellable: jest.fn(async (variantIds: string[]) => {
        const hubs = (await inventoryRepository.listWarehouses()) as { id: string }[];
        return hubs.flatMap(({ id }) => variantIds.map((variantId) => sellable(id, 50, variantId)));
      }),
    };
    paymentOptions = { refusalFor: jest.fn().mockReturnValue(null) };
    authService = {
      resolveActiveUserId: jest.fn().mockResolvedValue({ ok: true, data: 'user-1' }),
    };
    logger = createMockLogger();
    notifications = { notifyOrderStatus: jest.fn().mockResolvedValue(undefined) };
    promotions = { apply: jest.fn() };
    delivery = {
      assertSlotBookable: jest.fn().mockResolvedValue({ ok: true, data: undefined }),
      listSlots: jest.fn().mockResolvedValue({ ok: true, data: [] }),
      resolveFee: jest.fn().mockResolvedValue({
        ok: true,
        data: { feePoysha: 6000n, zone: { nameEn: 'Inside Dhaka' }, isFree: false },
      }),
    };

    const orders = repository as unknown as OrderRepository;
    const sources = new CheckoutSources(
      cartRepository as unknown as CartRepository,
      addressRepository as unknown as AddressRepository,
      inventoryRepository as unknown as InventoryRepository,
      paymentOptions as unknown as PaymentOptions,
    );
    const announcer = new OrderAnnouncer(notifications as unknown as NotificationService, logger);
    service = new OrderService(
      orders,
      sources,
      authService as unknown as AuthService,
      announcer,
      new OrderPlacement(
        orders,
        sources,
        delivery as unknown as DeliveryService,
        promotions as unknown as PromotionService,
        announcer,
        logger,
      ),
      logger,
    );
  });

  describe('placeOrder', () => {
    it('places an order and freezes the line price', async () => {
      const result = await service.placeOrder(customer, placeDto());

      expect(result.ok).toBe(true);
      const data = repository.place.mock.calls[0][0] as {
        items: { unitPricePoysha: bigint; lineTotalPoysha: bigint }[];
        totalPoysha: bigint;
      };
      expect(data.items[0].unitPricePoysha).toBe(125000n);
      expect(data.items[0].lineTotalPoysha).toBe(250000n);
      // Subtotal plus the resolved delivery fee.
      expect(data.totalPoysha).toBe(256000n);
    });

    it('snapshots the address as text rather than referencing it', async () => {
      // The customer may edit or delete the address later; the order must always say where
      // it was actually sent.
      await service.placeOrder(customer, placeDto());

      const data = repository.place.mock.calls[0][0] as { address: { addressLine: string } };
      expect(data.address.addressLine).toBe('House 12, Road 4');
    });

    it('re-proves the address belongs to the caller', async () => {
      await service.placeOrder(customer, placeDto());

      expect(addressRepository.findOneForUser).toHaveBeenCalledWith('user-1', 'address-1');
    });

    it("answers 404 for another customer's address id", async () => {
      addressRepository.findOneForUser.mockResolvedValue(undefined);

      const result = await service.placeOrder(customer, placeDto());

      expect(result).toEqual({
        ok: false,
        status: HttpStatus.NOT_FOUND,
        message: 'That delivery address is no longer available.',
      });
      expect(repository.place).not.toHaveBeenCalled();
    });

    it('asks whether the method takes the final total, and places the order when it does', async () => {
      promotions.apply.mockResolvedValue({
        ok: true,
        data: { discountPoysha: 6000n, promotion: { id: 'promo-1' } },
      });

      const result = await service.placeOrder(
        customer,
        placeDto({ paymentMethod: PaymentMethod.SSLCOMMERZ, promotionCode: 'EID' }),
      );

      expect(result.ok).toBe(true);
      expect(paymentOptions.refusalFor).toHaveBeenCalledWith('SSLCOMMERZ', 250000n);
      expect(repository.place).toHaveBeenCalledWith(
        expect.objectContaining({ paymentMethod: 'SSLCOMMERZ', totalPoysha: 250000n }),
      );
    });

    it('takes an order that names no method as cash on delivery', async () => {
      await service.placeOrder(customer, placeDto());

      expect(paymentOptions.refusalFor).toHaveBeenCalledWith('CASH_ON_DELIVERY', 256000n);
    });

    it('writes no order when its payment method is refused', async () => {
      const refusal = { ok: false, status: HttpStatus.CONFLICT, message: 'Not that method.' };
      paymentOptions.refusalFor.mockReturnValue(refusal);

      const result = await service.placeOrder(
        customer,
        placeDto({ paymentMethod: PaymentMethod.SSLCOMMERZ }),
      );

      expect(result).toEqual(refusal);
      expect(repository.place).not.toHaveBeenCalled();
      expect(notifications.notifyOrderStatus).not.toHaveBeenCalled();
    });

    it('answers 503 when the address cannot be read', async () => {
      addressRepository.findOneForUser.mockResolvedValue(null);

      const result = await service.placeOrder(customer, placeDto());

      expect(!result.ok && result.status).toBe(HttpStatus.SERVICE_UNAVAILABLE);
      expect(repository.place).not.toHaveBeenCalled();
    });

    it('refuses an empty basket', async () => {
      cartRepository.findOrCreate.mockResolvedValue(cart([]));

      const result = await service.placeOrder(customer, placeDto());

      expect(result).toEqual({
        ok: false,
        status: HttpStatus.CONFLICT,
        message: 'Your basket is empty.',
      });
    });

    it('refuses when a price moved and the customer has not confirmed', async () => {
      // Charging the new price silently is the complaint; this is what the stored
      // added-price exists to prevent.
      cartRepository.findOrCreate.mockResolvedValue(
        cart([cartLine({ unitPricePoyshaAtAdd: 100000n })]),
      );

      const result = await service.placeOrder(customer, placeDto());

      expect(result).toEqual({
        ok: false,
        status: HttpStatus.CONFLICT,
        message:
          'Some prices have changed since you added these items. Review your basket and try again.',
      });
      expect(repository.place).not.toHaveBeenCalled();
    });

    it('places it once the customer accepts the price change', async () => {
      cartRepository.findOrCreate.mockResolvedValue(
        cart([cartLine({ unitPricePoyshaAtAdd: 100000n })]),
      );

      const result = await service.placeOrder(customer, placeDto({ acceptPriceChanges: true }));

      expect(result.ok).toBe(true);
      // Charged at the LIVE price, not the one it was added at, plus delivery.
      const data = repository.place.mock.calls[0][0] as { totalPoysha: bigint };
      expect(data.totalPoysha).toBe(256000n);
    });

    it('picks a hub that can cover the whole basket', async () => {
      inventoryRepository.listWarehouses.mockResolvedValue([
        { id: 'wh-short', storageTypes: [StorageType.AMBIENT] },
        { id: 'wh-1', storageTypes: [StorageType.AMBIENT] },
      ]);
      inventoryRepository.findSellable.mockResolvedValue([
        sellable('wh-short', 1),
        sellable('wh-1', 50),
      ]);

      await service.placeOrder(customer, placeDto());

      expect((repository.place.mock.calls[0][0] as { warehouseId: string }).warehouseId).toBe(
        'wh-1',
      );
    });

    it('refuses rather than splitting an order no single hub can fill', async () => {
      inventoryRepository.listWarehouses.mockResolvedValue([
        { id: 'wh-1', storageTypes: [StorageType.AMBIENT] },
        { id: 'wh-2', storageTypes: [StorageType.AMBIENT] },
      ]);
      inventoryRepository.findSellable.mockResolvedValue([
        sellable('wh-1', 1),
        sellable('wh-2', 1),
      ]);

      const result = await service.placeOrder(customer, placeDto());

      expect(!result.ok && result.message).toBe('We cannot deliver to that address right now.');
    });

    it('says the item ran out, not that the address is out of reach', async () => {
      inventoryRepository.findSellable.mockResolvedValue([sellable('wh-1', 1)]);

      const result = await service.placeOrder(customer, placeDto());

      expect(result).toEqual({
        ok: false,
        status: HttpStatus.CONFLICT,
        message: 'Only 1 of "Almonds" left in stock. Adjust your basket and try again.',
      });
      expect(repository.place).not.toHaveBeenCalled();
    });

    it('answers 503, not sold out, when the stock cannot be read', async () => {
      inventoryRepository.findSellable.mockResolvedValue(null);

      const result = await service.placeOrder(customer, placeDto());

      expect(!result.ok && result.status).toBe(HttpStatus.SERVICE_UNAVAILABLE);
    });

    it('answers 409 when the last units went while the order was being placed', async () => {
      repository.place.mockResolvedValue(new StockShortfall('Almonds', 0));

      const result = await service.placeOrder(customer, placeDto());

      expect(result).toEqual({
        ok: false,
        status: HttpStatus.CONFLICT,
        message: 'Only 0 of "Almonds" left in stock. Adjust your basket and try again.',
      });
      expect(notifications.notifyOrderStatus).not.toHaveBeenCalled();
    });

    it('defaults to cash on delivery', async () => {
      await service.placeOrder(customer, placeDto());

      expect((repository.place.mock.calls[0][0] as { paymentMethod: string }).paymentMethod).toBe(
        PaymentMethod.CASH_ON_DELIVERY,
      );
    });
  });

  describe('transitions', () => {
    it.each([
      [OrderStatus.PLACED, OrderStatus.CONFIRMED],
      [OrderStatus.CONFIRMED, OrderStatus.PICKING],
      [OrderStatus.PICKING, OrderStatus.DISPATCHED],
      [OrderStatus.DISPATCHED, OrderStatus.DELIVERED],
    ])('allows %s → %s', async (from, to) => {
      repository.findById.mockResolvedValue(order({ status: from }));

      const result = await service.transitionOrder(staff, 'ord-1', { status: to });

      expect(result.ok).toBe(true);
      expect(repository.transition).toHaveBeenCalledWith('ord-1', from, to, 'user-1', null);
    });

    describe('confirming a cash order placed without an account', () => {
      const confirm = { status: OrderStatus.CONFIRMED };

      beforeEach(() => {
        repository.findById.mockResolvedValue(order({ userId: null }));
      });

      it.each([undefined, false])(
        'refuses while staff have not said they called (%s)',
        async (calledCustomer) => {
          await expect(
            service.transitionOrder(staff, 'ord-1', { ...confirm, calledCustomer }),
          ).resolves.toEqual({
            ok: false,
            status: HttpStatus.CONFLICT,
            message:
              'This order was placed without an account. Call the customer first, then confirm it.',
          });
          expect(repository.transition).not.toHaveBeenCalled();
        },
      );

      it.each([
        [undefined, 'Confirmed with the customer by phone.'],
        ['Wants it before noon.', 'Confirmed with the customer by phone. Wants it before noon.'],
      ])('confirms it after a call, and writes that down (note: %s)', async (note, written) => {
        const result = await service.transitionOrder(staff, 'ord-1', {
          ...confirm,
          note,
          calledCustomer: true,
        });

        expect(result.ok).toBe(true);
        expect(repository.transition).toHaveBeenCalledWith(
          'ord-1',
          'PLACED',
          'CONFIRMED',
          'user-1',
          written,
        );
      });

      it('needs no call to cancel it', async () => {
        const result = await service.transitionOrder(staff, 'ord-1', {
          status: OrderStatus.CANCELLED,
          note: 'Nobody answers.',
        });

        expect(result.ok).toBe(true);
        expect(repository.transition.mock.calls[0][4]).toBe('Nobody answers.');
      });

      it('says nothing about a call on an account’s order', async () => {
        repository.findById.mockResolvedValue(order());

        await service.transitionOrder(staff, 'ord-1', { ...confirm, calledCustomer: true });

        expect(repository.transition.mock.calls[0][4]).toBeNull();
      });
    });

    it('tells staff an order came from a guest, and where to write to them', async () => {
      repository.findById.mockResolvedValue(
        order({ userId: null, guestEmail: 'guest@example.com' }),
      );

      await expect(service.getOrderForStaff('ord-1')).resolves.toMatchObject({
        data: { isGuest: true, guestEmail: 'guest@example.com' },
      });
      repository.findById.mockResolvedValue(order());
      await expect(service.getOrderForStaff('ord-1')).resolves.toMatchObject({
        data: { isGuest: false, guestEmail: null },
      });
    });

    describe('confirming an order paid online (M-13)', () => {
      it.each([
        ['BKASH', 'PENDING'],
        ['BKASH', 'FAILED'],
        ['BKASH', 'REFUNDED'],
        ['SSLCOMMERZ', 'PENDING'],
        ['SSLCOMMERZ', 'FAILED'],
      ])(
        'refuses PLACED → CONFIRMED on a %s order whose payment is %s, moving nothing',
        async (paymentMethod, paymentStatus) => {
          repository.findById.mockResolvedValue(order({ paymentMethod, paymentStatus }));

          const result = await service.transitionOrder(staff, 'ord-1', {
            status: OrderStatus.CONFIRMED,
          });

          expect(result).toEqual({
            ok: false,
            status: HttpStatus.CONFLICT,
            message:
              'An order paid online is confirmed when its payment arrives. Wait for the payment, or have the customer switch it to cash on delivery.',
          });
          expect(repository.transition).not.toHaveBeenCalled();
          expect(notifications.notifyOrderStatus).not.toHaveBeenCalled();
        },
      );

      it.each(['BKASH', 'SSLCOMMERZ'])(
        'lets staff confirm a paid %s order',
        async (paymentMethod) => {
          repository.findById.mockResolvedValue(order({ paymentMethod, paymentStatus: 'PAID' }));

          const result = await service.transitionOrder(staff, 'ord-1', {
            status: OrderStatus.CONFIRMED,
          });

          expect(result.ok).toBe(true);
          expect(repository.transition).toHaveBeenCalledWith(
            'ord-1',
            OrderStatus.PLACED,
            OrderStatus.CONFIRMED,
            'user-1',
            null,
          );
        },
      );

      it('leaves a cash on delivery order unaffected', async () => {
        repository.findById.mockResolvedValue(order({ paymentStatus: 'PENDING' }));

        const result = await service.transitionOrder(staff, 'ord-1', {
          status: OrderStatus.CONFIRMED,
        });

        expect(result.ok).toBe(true);
      });

      it('still lets staff cancel an unpaid bKash order', async () => {
        repository.findById.mockResolvedValue(
          order({ paymentMethod: PaymentMethod.BKASH, paymentStatus: 'PENDING' }),
        );

        const result = await service.transitionOrder(staff, 'ord-1', {
          status: OrderStatus.CANCELLED,
        });

        expect(result.ok).toBe(true);
      });
    });

    describe('an order whose payment waits for approval', () => {
      const held = (status: OrderStatus = OrderStatus.CONFIRMED) =>
        order({
          status,
          paymentMethod: PaymentMethod.SSLCOMMERZ,
          paymentStatus: 'PAID',
          paymentHeldAt: new Date(),
        });

      it('is not picked', async () => {
        repository.findById.mockResolvedValue(held());

        const result = await service.transitionOrder(staff, 'ord-1', {
          status: OrderStatus.PICKING,
        });

        expect(result).toEqual({
          ok: false,
          status: HttpStatus.CONFLICT,
          message:
            'This payment needs a check before the order goes any further. Approve the payment, or cancel the order to refund it.',
        });
        expect(repository.transition).not.toHaveBeenCalled();
        expect(notifications.notifyOrderStatus).not.toHaveBeenCalled();
      });

      it('is not sent out either, when the payment came while it was being packed', async () => {
        repository.findById.mockResolvedValue(held(OrderStatus.PICKING));

        const result = await service.transitionOrder(staff, 'ord-1', {
          status: OrderStatus.DISPATCHED,
        });

        expect(result).toMatchObject({ ok: false, status: HttpStatus.CONFLICT });
        expect(repository.transition).not.toHaveBeenCalled();
      });

      it('can still be cancelled', async () => {
        repository.findById.mockResolvedValue(held());

        const result = await service.transitionOrder(staff, 'ord-1', {
          status: OrderStatus.CANCELLED,
        });

        expect(result.ok).toBe(true);
      });

      it.each([
        ['true while it is confirmed', held(), true],
        ['true while it is being packed', held(OrderStatus.PICKING), true],
        ['false once it is cancelled', held(OrderStatus.CANCELLED), false],
        ['false for any other order', order({ status: OrderStatus.CONFIRMED }), false],
      ])('is told to staff as paymentHeld: %s', async (_case, found, paymentHeld) => {
        repository.findById.mockResolvedValue(found);

        const result = await service.getOrderForStaff('ord-1');

        expect(result.ok && result.data.paymentHeld).toBe(paymentHeld);
      });
    });

    it('refuses a jump that skips dispatch', async () => {
      // Skipping DISPATCHED means stock never leaves the shelf and nothing downstream notices.
      const result = await service.transitionOrder(staff, 'ord-1', {
        status: OrderStatus.DELIVERED,
      });

      expect(result).toEqual({
        ok: false,
        status: HttpStatus.CONFLICT,
        message: 'An order cannot go from PLACED to DELIVERED.',
      });
      expect(repository.transition).not.toHaveBeenCalled();
    });

    it('refuses cancelling an order already with a rider', async () => {
      repository.findById.mockResolvedValue(order({ status: OrderStatus.DISPATCHED }));

      const result = await service.transitionOrder(staff, 'ord-1', {
        status: OrderStatus.CANCELLED,
      });

      expect(!result.ok && result.status).toBe(HttpStatus.CONFLICT);
    });

    it.each([OrderStatus.CANCELLED, OrderStatus.REFUNDED])(
      'treats %s as terminal',
      async (terminal) => {
        repository.findById.mockResolvedValue(order({ status: terminal }));

        const result = await service.transitionOrder(staff, 'ord-1', {
          status: OrderStatus.CONFIRMED,
        });

        expect(!result.ok && result.status).toBe(HttpStatus.CONFLICT);
      },
    );

    it('answers 409 when another writer moved the order between the read and the swap', async () => {
      repository.findById.mockResolvedValue(order({ status: OrderStatus.PLACED }));
      repository.transition.mockResolvedValue('stale');

      const result = await service.transitionOrder(staff, 'ord-1', {
        status: OrderStatus.CONFIRMED,
      });

      expect(result).toEqual({
        ok: false,
        status: HttpStatus.CONFLICT,
        message: 'This order changed while you were working on it. Reload it and try again.',
      });
    });

    it('refuses a dispatch the hub has too few in-date units for', async () => {
      repository.findById.mockResolvedValue(order({ status: OrderStatus.PICKING }));
      repository.transition.mockResolvedValue(new StockShortfall('Almonds', 1));

      const result = await service.transitionOrder(staff, 'ord-1', {
        status: OrderStatus.DISPATCHED,
      });

      expect(result).toEqual({
        ok: false,
        status: HttpStatus.CONFLICT,
        message:
          'Only 1 of "Almonds" at this hub are in date, too few for this order. Receive fresh stock, or cancel the order.',
      });
      expect(notifications.notifyOrderStatus).not.toHaveBeenCalled();
    });

    it('announces nothing when the swap went stale', async () => {
      repository.findById.mockResolvedValue(order({ status: OrderStatus.PLACED }));
      repository.transition.mockResolvedValue('stale');

      await service.transitionOrder(staff, 'ord-1', { status: OrderStatus.CONFIRMED });

      expect(notifications.notifyOrderStatus).not.toHaveBeenCalled();
    });

    it('records the staff member who moved it', async () => {
      await service.transitionOrder(staff, 'ord-1', {
        status: OrderStatus.CONFIRMED,
        note: 'Stock checked',
      });

      expect(repository.transition).toHaveBeenCalledWith(
        'ord-1',
        OrderStatus.PLACED,
        OrderStatus.CONFIRMED,
        'user-1',
        'Stock checked',
      );
    });
  });

  describe('cold chain and delivery reach', () => {
    const hub = (overrides = {}) => ({
      id: 'wh-1',
      district: 'Dhaka',
      latitude: null,
      longitude: null,
      serviceRadiusKm: null,
      storageTypes: [StorageType.AMBIENT, StorageType.CHILLED, StorageType.FROZEN],
      ...overrides,
    });

    const perishable = (maxDeliveryDistanceKm: number | null) =>
      cartLine({
        variant: {
          sku: 'DOI-500',
          nameEn: '500g',
          pricePoysha: 125000n,
          product: {
            nameEn: 'Doi',
            nameBn: 'দই',
            isPerishable: true,
            maxDeliveryDistanceKm,
            storageType: StorageType.CHILLED,
          },
        },
      });

    it('skips a hub whose own radius excludes the address', async () => {
      // The bug this guards: an out-of-range hub must not be selected. Returning "reachable"
      // for a too-far hub silently ships from the wrong city.
      addressRepository.findOneForUser.mockResolvedValue(
        addressFixture({ latitude: 22.3569, longitude: 91.7832 }),
      );
      inventoryRepository.listWarehouses.mockResolvedValue([
        hub({ id: 'wh-far', latitude: 23.7925, longitude: 90.4078, serviceRadiusKm: 20 }),
      ]);

      const result = await service.placeOrder(customer, placeDto());

      expect(result.ok).toBe(false);
      expect(repository.place).not.toHaveBeenCalled();
    });

    it('accepts a hub within its own radius', async () => {
      addressRepository.findOneForUser.mockResolvedValue(
        addressFixture({ latitude: 23.7331, longitude: 90.4172 }),
      );
      inventoryRepository.listWarehouses.mockResolvedValue([
        hub({ latitude: 23.7925, longitude: 90.4078, serviceRadiusKm: 20 }),
      ]);

      const result = await service.placeOrder(customer, placeDto());

      expect(result.ok).toBe(true);
    });

    it('allows an unmeasurable distance against a hub radius, as it did before', async () => {
      // A commercial boundary, not a safety one. Refusing what cannot be measured would
      // reject orders that succeed today.
      inventoryRepository.listWarehouses.mockResolvedValue([hub({ serviceRadiusKm: 5 })]);

      const result = await service.placeOrder(customer, placeDto());

      expect(result.ok).toBe(true);
    });

    it('refuses a perishable the hub cannot reach in time', async () => {
      cartRepository.findOrCreate.mockResolvedValue(cart([perishable(5)]));
      addressRepository.findOneForUser.mockResolvedValue(
        addressFixture({ latitude: 22.3569, longitude: 91.7832 }),
      );
      inventoryRepository.listWarehouses.mockResolvedValue([
        hub({ latitude: 23.7925, longitude: 90.4078 }),
      ]);

      const result = await service.placeOrder(customer, placeDto());

      expect(result).toEqual({
        ok: false,
        status: HttpStatus.CONFLICT,
        message:
          'We cannot deliver Doi to that address — it needs to stay cold over a shorter distance. Remove it to continue.',
      });
    });

    it('names the blocking item so the customer knows what to remove', async () => {
      cartRepository.findOrCreate.mockResolvedValue(cart([cartLine(), perishable(1)]));
      addressRepository.findOneForUser.mockResolvedValue(
        addressFixture({ latitude: 22.3569, longitude: 91.7832 }),
      );
      inventoryRepository.listWarehouses.mockResolvedValue([
        hub({ latitude: 23.7925, longitude: 90.4078 }),
      ]);

      const result = await service.placeOrder(customer, placeDto());

      expect(result.ok === false && result.message).toContain('Doi');
    });

    it('falls back to the district when a perishable distance cannot be measured', async () => {
      // Coordinates are optional, so treating unknown as fine would leave the cold-chain
      // limit decorative — which is the state this replaces.
      cartRepository.findOrCreate.mockResolvedValue(cart([perishable(5)]));
      addressRepository.findOneForUser.mockResolvedValue(addressFixture({ district: 'Khulna' }));
      inventoryRepository.listWarehouses.mockResolvedValue([hub({ district: 'Dhaka' })]);

      const result = await service.placeOrder(customer, placeDto());

      expect(result.ok).toBe(false);
    });

    it('allows a perishable in the same district when distance is unmeasurable', async () => {
      cartRepository.findOrCreate.mockResolvedValue(cart([perishable(5)]));
      addressRepository.findOneForUser.mockResolvedValue(addressFixture({ district: 'Dhaka' }));
      inventoryRepository.listWarehouses.mockResolvedValue([hub({ district: 'Dhaka' })]);

      const result = await service.placeOrder(customer, placeDto());

      expect(result.ok).toBe(true);
    });

    it('never applies a cold-chain limit to a non-perishable', async () => {
      addressRepository.findOneForUser.mockResolvedValue(addressFixture({ district: 'Khulna' }));
      inventoryRepository.listWarehouses.mockResolvedValue([hub({ district: 'Dhaka' })]);

      const result = await service.placeOrder(customer, placeDto());

      expect(result.ok).toBe(true);
    });

    it('ignores a perishable that declares no limit', async () => {
      cartRepository.findOrCreate.mockResolvedValue(cart([perishable(null)]));
      addressRepository.findOneForUser.mockResolvedValue(addressFixture({ district: 'Khulna' }));
      inventoryRepository.listWarehouses.mockResolvedValue([hub({ district: 'Dhaka' })]);

      const result = await service.placeOrder(customer, placeDto());

      expect(result.ok).toBe(true);
    });

    it('tries the next hub when the first cannot keep a perishable cold', async () => {
      cartRepository.findOrCreate.mockResolvedValue(cart([perishable(5)]));
      addressRepository.findOneForUser.mockResolvedValue(addressFixture({ district: 'Khulna' }));
      inventoryRepository.listWarehouses.mockResolvedValue([
        hub({ id: 'wh-dhaka', district: 'Dhaka' }),
        hub({ id: 'wh-khulna', district: 'Khulna' }),
      ]);

      const result = await service.placeOrder(customer, placeDto());

      expect(result.ok).toBe(true);
      expect(repository.place.mock.calls[0][0].warehouseId).toBe('wh-khulna');
    });
    it('skips a hub that cannot hold the product condition, whatever the distance', async () => {
      cartRepository.findOrCreate.mockResolvedValue(cart([perishable(null)]));
      addressRepository.findOneForUser.mockResolvedValue(addressFixture({ district: 'Dhaka' }));
      inventoryRepository.listWarehouses.mockResolvedValue([
        hub({ district: 'Dhaka', storageTypes: [StorageType.AMBIENT] }),
      ]);

      const result = await service.placeOrder(customer, placeDto());

      expect(result.ok).toBe(false);
      expect(repository.place).not.toHaveBeenCalled();
    });

    it('picks the hub that can hold the condition over one that cannot', async () => {
      cartRepository.findOrCreate.mockResolvedValue(cart([perishable(null)]));
      addressRepository.findOneForUser.mockResolvedValue(addressFixture({ district: 'Dhaka' }));
      inventoryRepository.listWarehouses.mockResolvedValue([
        hub({ id: 'wh-dry', district: 'Dhaka', storageTypes: [StorageType.AMBIENT] }),
        hub({ id: 'wh-chilled', district: 'Dhaka', storageTypes: [StorageType.CHILLED] }),
      ]);

      const result = await service.placeOrder(customer, placeDto());

      expect(result.ok).toBe(true);
      expect(repository.place.mock.calls[0][0].warehouseId).toBe('wh-chilled');
    });
  });

  describe('listDeliverySlots', () => {
    it('resolves the hub the same way checkout would, then asks it for windows', async () => {
      await service.listDeliverySlots(customer, 'address-1', 7);

      expect(delivery.listSlots).toHaveBeenCalledWith('wh-1', false, 7);
    });

    it('tells the slot lookup when the basket needs cold transport', async () => {
      cartRepository.findOrCreate.mockResolvedValue(
        cart([
          cartLine({
            variant: {
              sku: 'DOI-500',
              nameEn: '500g',
              pricePoysha: 125000n,
              product: {
                nameEn: 'Doi',
                nameBn: 'দই',
                isPerishable: true,
                maxDeliveryDistanceKm: null,
                storageType: StorageType.CHILLED,
              },
            },
          }),
        ]),
      );

      await service.listDeliverySlots(customer, 'address-1', 7);

      expect(delivery.listSlots.mock.calls[0][1]).toBe(true);
    });

    it('explains why rather than returning an empty list when no hub can serve it', async () => {
      // An empty list reads as "no windows today"; the refusal says the address is
      // unreachable, which is a different problem with a different fix.
      inventoryRepository.listWarehouses.mockResolvedValue([]);

      const result = await service.listDeliverySlots(customer, 'address-1', 7);

      expect(result.ok).toBe(false);
      expect(delivery.listSlots).not.toHaveBeenCalled();
    });

    it('reports 404 for an address that is not the caller own', async () => {
      addressRepository.findOneForUser.mockResolvedValue(undefined);

      const result = await service.listDeliverySlots(customer, 'address-1', 7);

      expect(result.ok === false && result.status).toBe(HttpStatus.NOT_FOUND);
    });

    it('reports 503 when the basket cannot be read', async () => {
      cartRepository.findOrCreate.mockResolvedValue(null);

      const result = await service.listDeliverySlots(customer, 'address-1', 7);

      expect(result.ok === false && result.status).toBe(HttpStatus.SERVICE_UNAVAILABLE);
    });

    it('passes the windows through untouched', async () => {
      const occurrences = [
        {
          slotId: 'slot-1',
          date: new Date('2026-09-03T00:00:00.000Z'),
          startMinute: 540,
          endMinute: 660,
          remaining: 4,
          supportsPerishable: true,
        },
      ];
      delivery.listSlots.mockResolvedValue({ ok: true, data: occurrences });

      const result = await service.listDeliverySlots(customer, 'address-1', 7);

      expect(result.ok && result.data).toEqual(occurrences);
    });
  });

  describe('delivery slots', () => {
    it('books no window when the customer chose none', async () => {
      await service.placeOrder(customer, placeDto());

      expect(delivery.assertSlotBookable).not.toHaveBeenCalled();
      expect(repository.place.mock.calls[0][0].delivery).toBeNull();
    });

    it('re-checks the window against the hub that will pack the order', async () => {
      // Availability was computed when the page opened; the cutoff can pass and the last
      // place can go before the customer presses pay.
      await service.placeOrder(
        customer,
        placeDto({ deliverySlotId: 'slot-1', deliveryDate: '2026-09-03' }),
      );

      expect(delivery.assertSlotBookable).toHaveBeenCalledWith(
        'slot-1',
        new Date('2026-09-03T00:00:00.000Z'),
        'wh-1',
        false,
      );
    });

    it('tells the slot check that a perishable basket needs cold transport', async () => {
      cartRepository.findOrCreate.mockResolvedValue(
        cart([
          cartLine({
            variant: {
              sku: 'DOI-500',
              nameEn: '500g',
              pricePoysha: 125000n,
              product: {
                nameEn: 'Doi',
                nameBn: 'দই',
                isPerishable: true,
                maxDeliveryDistanceKm: null,
                storageType: StorageType.CHILLED,
              },
            },
          }),
        ]),
      );

      await service.placeOrder(
        customer,
        placeDto({ deliverySlotId: 'slot-1', deliveryDate: '2026-09-03' }),
      );

      expect(delivery.assertSlotBookable.mock.calls[0][3]).toBe(true);
    });

    it('books the window with the order', async () => {
      await service.placeOrder(
        customer,
        placeDto({ deliverySlotId: 'slot-1', deliveryDate: '2026-09-03' }),
      );

      expect(repository.place.mock.calls[0][0].delivery).toEqual({
        slotId: 'slot-1',
        date: new Date('2026-09-03T00:00:00.000Z'),
      });
    });

    it('refuses the order when the window has since filled', async () => {
      delivery.assertSlotBookable.mockResolvedValue({
        ok: false,
        status: HttpStatus.CONFLICT,
        message: 'That delivery slot is no longer available. Please choose another.',
      });

      const result = await service.placeOrder(
        customer,
        placeDto({ deliverySlotId: 'slot-1', deliveryDate: '2026-09-03' }),
      );

      expect(result.ok).toBe(false);
      expect(repository.place).not.toHaveBeenCalled();
    });

    it('refuses a slot sent without its date', async () => {
      const result = await service.placeOrder(customer, placeDto({ deliverySlotId: 'slot-1' }));

      expect(result).toEqual({
        ok: false,
        status: HttpStatus.BAD_REQUEST,
        message: 'Choose both a delivery slot and the date it falls on.',
      });
    });

    it('refuses a date sent without a slot', async () => {
      const result = await service.placeOrder(customer, placeDto({ deliveryDate: '2026-09-03' }));

      expect(result.ok).toBe(false);
      expect(repository.place).not.toHaveBeenCalled();
    });
  });

  describe('delivery pricing', () => {
    it('resolves the fee from the destination and the live subtotal', async () => {
      await service.placeOrder(customer, placeDto());

      expect(delivery.resolveFee).toHaveBeenCalledWith(
        { division: 'Dhaka', district: 'Dhaka', unit: 'Savar' },
        250000n,
      );
    });

    it('charges the fee the service resolved, never one from the request', async () => {
      delivery.resolveFee.mockResolvedValue({
        ok: true,
        data: { feePoysha: 12000n, zone: { nameEn: 'Outside Dhaka' }, isFree: false },
      });

      await service.placeOrder(customer, placeDto());

      const data = repository.place.mock.calls[0][0] as {
        deliveryFeePoysha: bigint;
        subtotalPoysha: bigint;
        totalPoysha: bigint;
      };

      expect(data.deliveryFeePoysha).toBe(12000n);
      expect(data.subtotalPoysha).toBe(250000n);
      expect(data.totalPoysha).toBe(262000n);
    });

    it('charges nothing when the basket earned free delivery', async () => {
      delivery.resolveFee.mockResolvedValue({
        ok: true,
        data: { feePoysha: 0n, zone: { nameEn: 'Inside Dhaka' }, isFree: true },
      });

      await service.placeOrder(customer, placeDto());

      const data = repository.place.mock.calls[0][0] as { totalPoysha: bigint };

      expect(data.totalPoysha).toBe(250000n);
    });

    it('refuses the order rather than shipping free when pricing is unconfigured', async () => {
      // A silent zero here is a revenue leak nobody notices. Refusing is loud and gets fixed.
      delivery.resolveFee.mockResolvedValue({
        ok: false,
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        message: 'Delivery is not available to that address yet. Please contact support.',
      });

      const result = await service.placeOrder(customer, placeDto());

      expect(result.ok).toBe(false);
      expect(repository.place).not.toHaveBeenCalled();
    });
  });

  describe('promo codes', () => {
    it('applies no discount when no code was given', async () => {
      await service.placeOrder(customer, placeDto());

      expect(promotions.apply).not.toHaveBeenCalled();
      const data = repository.place.mock.calls[0][0] as {
        discountPoysha: bigint;
        promotion: unknown;
      };
      expect(data.discountPoysha).toBe(0n);
      expect(data.promotion).toBeNull();
    });

    it('prices the code against the live subtotal and the resolved delivery fee', async () => {
      promotions.apply.mockResolvedValue({
        ok: true,
        data: { promotion: { id: 'promo-1' }, discountPoysha: 25000n },
      });

      await service.placeOrder(customer, placeDto({ promotionCode: 'EID25' }));

      expect(promotions.apply).toHaveBeenCalledWith('EID25', {
        subtotalPoysha: 250000n,
        deliveryFeePoysha: 6000n,
        userId: 'user-1',
      });
    });

    it('subtracts the discount and records the redemption with the order', async () => {
      promotions.apply.mockResolvedValue({
        ok: true,
        data: { promotion: { id: 'promo-1' }, discountPoysha: 25000n },
      });

      await service.placeOrder(customer, placeDto({ promotionCode: 'EID25' }));

      const data = repository.place.mock.calls[0][0] as {
        subtotalPoysha: bigint;
        deliveryFeePoysha: bigint;
        discountPoysha: bigint;
        totalPoysha: bigint;
        promotion: { id: string; discountPoysha: bigint };
      };

      expect(data.discountPoysha).toBe(25000n);
      // 250000 goods + 6000 delivery - 25000 discount
      expect(data.totalPoysha).toBe(231000n);
      expect(data.promotion).toEqual({ id: 'promo-1', discountPoysha: 25000n });
    });

    it('never lets a discount push the total below zero', async () => {
      promotions.apply.mockResolvedValue({
        ok: true,
        data: { promotion: { id: 'promo-1' }, discountPoysha: 999999n },
      });

      await service.placeOrder(customer, placeDto({ promotionCode: 'EID25' }));

      const data = repository.place.mock.calls[0][0] as { totalPoysha: bigint };

      expect(data.totalPoysha).toBe(0n);
    });

    it('fails the checkout on a bad code rather than silently charging full price', async () => {
      // Dropping the code quietly means the customer discovers it on the receipt.
      promotions.apply.mockResolvedValue({
        ok: false,
        status: HttpStatus.NOT_FOUND,
        message: 'That promo code is not valid.',
      });

      const result = await service.placeOrder(customer, placeDto({ promotionCode: 'NOPE' }));

      expect(result).toEqual({
        ok: false,
        status: HttpStatus.NOT_FOUND,
        message: 'That promo code is not valid.',
      });
      expect(repository.place).not.toHaveBeenCalled();
    });

    it('prices the code after delivery, so free-delivery codes see a fee to waive', async () => {
      promotions.apply.mockResolvedValue({
        ok: true,
        data: { promotion: { id: 'promo-1' }, discountPoysha: 6000n },
      });

      await service.placeOrder(customer, placeDto({ promotionCode: 'FREESHIP' }));

      expect(delivery.resolveFee.mock.invocationCallOrder[0]).toBeLessThan(
        promotions.apply.mock.invocationCallOrder[0],
      );
    });
  });

  describe('notifying the customer', () => {
    it('announces a placed order, from the phone snapshotted onto it', async () => {
      await service.placeOrder(customer, placeDto());

      expect(notifications.notifyOrderStatus).toHaveBeenCalledWith(OrderStatus.PLACED, {
        userId: 'user-1',
        guestEmail: null,
        guestLanguage: null,
        phone: '+8801712345678',
        orderId: 'ord-1',
        orderNumber: 'BB-20260830-000001',
        recipientName: 'Rahim',
        totalPoysha: 250000n,
      });
    });

    it('announces the status the order actually reached, not the one requested', async () => {
      repository.findById.mockResolvedValue(order({ status: OrderStatus.PICKING }));
      repository.transition.mockResolvedValue(order({ status: OrderStatus.DISPATCHED }));

      await service.transitionOrder(staff, 'ord-1', { status: OrderStatus.DISPATCHED });

      expect(notifications.notifyOrderStatus).toHaveBeenCalledWith(
        OrderStatus.DISPATCHED,
        expect.objectContaining({ orderId: 'ord-1' }),
      );
    });

    it('still places the order when the notification throws', async () => {
      // The whole point of the seam: the sale is committed, and a dead SMS gateway is not
      // allowed to turn a successful checkout into an error the customer sees.
      notifications.notifyOrderStatus.mockRejectedValue(new Error('gateway exploded'));

      const result = await service.placeOrder(customer, placeDto());

      expect(result.ok).toBe(true);
      expect(logger.error).toHaveBeenCalled();
    });

    it('still reports a transition that succeeded when the notification throws', async () => {
      notifications.notifyOrderStatus.mockRejectedValue(new Error('gateway exploded'));
      repository.findById.mockResolvedValue(order({ status: OrderStatus.PICKING }));
      repository.transition.mockResolvedValue(order({ status: OrderStatus.DISPATCHED }));

      const result = await service.transitionOrder(staff, 'ord-1', {
        status: OrderStatus.DISPATCHED,
      });

      expect(result.ok).toBe(true);
    });

    it('says nothing when the order was refused', async () => {
      repository.place.mockResolvedValue(null);

      await service.placeOrder(customer, placeDto());

      expect(notifications.notifyOrderStatus).not.toHaveBeenCalled();
    });

    it('says nothing when a transition was refused as illegal', async () => {
      await service.transitionOrder(staff, 'ord-1', { status: OrderStatus.DELIVERED });

      expect(notifications.notifyOrderStatus).not.toHaveBeenCalled();
    });
  });

  describe('cancelMyOrder', () => {
    it('lets a customer cancel before dispatch', async () => {
      const result = await service.cancelMyOrder(customer, 'ord-1', {});

      expect(result.ok).toBe(true);
      // Null actor: the customer cancelled it, not a staff member.
      expect(repository.transition).toHaveBeenCalledWith(
        'ord-1',
        OrderStatus.PLACED,
        OrderStatus.CANCELLED,
        null,
        null,
      );
    });

    it('answers 409 when the order moved between the read and the cancel', async () => {
      repository.transition.mockResolvedValue('stale');

      const result = await service.cancelMyOrder(customer, 'ord-1', {});

      expect(result).toEqual({
        ok: false,
        status: HttpStatus.CONFLICT,
        message: 'This order changed while you were working on it. Reload it and try again.',
      });
    });

    it.each([OrderStatus.PICKING, OrderStatus.DISPATCHED, OrderStatus.DELIVERED])(
      'refuses a customer cancelling once it is %s',
      async (status) => {
        repository.findForUser.mockResolvedValue(order({ status }));

        const result = await service.cancelMyOrder(customer, 'ord-1', {});

        expect(!result.ok && result.message).toBe(
          'This order has already been dispatched and can no longer be cancelled. Contact support.',
        );
      },
    );

    it("answers 404 for another customer's order", async () => {
      repository.findForUser.mockResolvedValue(undefined);

      const result = await service.cancelMyOrder(customer, 'ord-9', {});

      expect(!result.ok && result.status).toBe(HttpStatus.NOT_FOUND);
    });
  });

  describe('switchToCod', () => {
    const bkashOrder = (overrides = {}) =>
      order({ paymentMethod: PaymentMethod.BKASH, status: OrderStatus.PLACED, ...overrides });

    const conflict = (message: string) => ({
      ok: false,
      status: HttpStatus.CONFLICT,
      message,
    });

    beforeEach(() => {
      jest.useFakeTimers({ now: new Date('2026-10-17T10:00:00.000Z') });
      repository.findForUser.mockResolvedValue(bkashOrder());
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it.each(['BKASH', 'SSLCOMMERZ'])('switches a payable %s order', async (paymentMethod) => {
      repository.findForUser.mockResolvedValue(bkashOrder({ paymentMethod }));

      const result = await service.switchToCod(customer, 'ord-1');

      expect(result.ok && result.data).toMatchObject({
        id: 'ord-1',
        paymentMethod: PaymentMethod.CASH_ON_DELIVERY,
      });
      expect(repository.findForUser).toHaveBeenCalledWith('user-1', 'ord-1');
    });

    it('extends the hold to a week from now', async () => {
      await service.switchToCod(customer, 'ord-1');

      expect(repository.switchToCod).toHaveBeenCalledWith(
        'ord-1',
        new Date('2026-10-24T10:00:00.000Z'),
      );
    });

    it('does not announce anything: the status did not move', async () => {
      await service.switchToCod(customer, 'ord-1');

      expect(notifications.notifyOrderStatus).not.toHaveBeenCalled();
    });

    it('refuses an order that is already cash on delivery', async () => {
      repository.findForUser.mockResolvedValue(
        bkashOrder({ paymentMethod: PaymentMethod.CASH_ON_DELIVERY }),
      );

      await expect(service.switchToCod(customer, 'ord-1')).resolves.toEqual(
        conflict('This order can no longer switch to cash on delivery.'),
      );
      expect(repository.switchToCod).not.toHaveBeenCalled();
    });

    it.each([OrderStatus.CONFIRMED, OrderStatus.CANCELLED, OrderStatus.DISPATCHED])(
      'refuses an order that is %s',
      async (status) => {
        repository.findForUser.mockResolvedValue(bkashOrder({ status }));

        await expect(service.switchToCod(customer, 'ord-1')).resolves.toEqual(
          conflict('This order can no longer switch to cash on delivery.'),
        );
        expect(repository.switchToCod).not.toHaveBeenCalled();
      },
    );

    it('refuses an order that is already paid', async () => {
      repository.findForUser.mockResolvedValue(bkashOrder({ paymentStatus: 'PAID' }));

      await expect(service.switchToCod(customer, 'ord-1')).resolves.toEqual(
        conflict('This order can no longer switch to cash on delivery.'),
      );
      expect(repository.switchToCod).not.toHaveBeenCalled();
    });

    it('refuses once the stock hold has lapsed', async () => {
      repository.holdActive.mockResolvedValue(false);

      await expect(service.switchToCod(customer, 'ord-1')).resolves.toEqual(
        conflict('This order can no longer switch to cash on delivery.'),
      );
      expect(repository.holdActive).toHaveBeenCalledWith('ord-1');
      expect(repository.switchToCod).not.toHaveBeenCalled();
    });

    it('refuses when a captured bKash charge exists, even on a PLACED unpaid-looking order', async () => {
      repository.hasCapturedCharge.mockResolvedValue(true);

      await expect(service.switchToCod(customer, 'ord-1')).resolves.toEqual(
        conflict('This order can no longer switch to cash on delivery.'),
      );
      expect(repository.hasCapturedCharge).toHaveBeenCalledWith('ord-1');
      expect(repository.switchToCod).not.toHaveBeenCalled();
    });

    it('answers 409 when the order stopped being a PLACED bKash order after the read', async () => {
      repository.switchToCod.mockResolvedValue('stale');

      await expect(service.switchToCod(customer, 'ord-1')).resolves.toEqual(
        conflict('This order can no longer switch to cash on delivery.'),
      );
    });

    it("answers 404 for another customer's order", async () => {
      repository.findForUser.mockResolvedValue(undefined);

      const result = await service.switchToCod(customer, 'ord-9');

      expect(!result.ok && result.status).toBe(HttpStatus.NOT_FOUND);
      expect(repository.switchToCod).not.toHaveBeenCalled();
    });

    it.each([
      ['the order read', () => repository.findForUser.mockResolvedValue(null)],
      ['the hold read', () => repository.holdActive.mockResolvedValue(null)],
      ['the captured-charge read', () => repository.hasCapturedCharge.mockResolvedValue(null)],
      ['the switch itself', () => repository.switchToCod.mockResolvedValue(null)],
    ])('answers 503 when %s fails, never a refusal', async (_case, arrange) => {
      arrange();

      const result = await service.switchToCod(customer, 'ord-1');

      expect(!result.ok && result.status).toBe(HttpStatus.SERVICE_UNAVAILABLE);
    });

    it('passes a failed owner resolution straight through', async () => {
      authService.resolveActiveUserId.mockResolvedValue({
        ok: false,
        status: HttpStatus.UNAUTHORIZED,
        message: 'nope',
      });

      const result = await service.switchToCod(customer, 'ord-1');

      expect(!result.ok && result.status).toBe(HttpStatus.UNAUTHORIZED);
      expect(repository.findForUser).not.toHaveBeenCalled();
    });

    it('answers 500 and logs when something throws', async () => {
      repository.holdActive.mockRejectedValue(new Error('boom'));

      const result = await service.switchToCod(customer, 'ord-1');

      expect(!result.ok && result.status).toBe(HttpStatus.INTERNAL_SERVER_ERROR);
      expect(logger.error).toHaveBeenCalledWith(
        expect.objectContaining({ orderId: 'ord-1' }),
        'Exception occurred in OrderService.switchToCod',
      );
    });
  });

  describe('listMyOrders', () => {
    it('scopes the query to the caller', async () => {
      await service.listMyOrders(customer, new OrderQueryDto());

      expect((repository.findPage.mock.calls[0][0] as { userId: string }).userId).toBe('user-1');
    });

    it('reports canCancel from the status', async () => {
      const result = await service.listMyOrders(customer, new OrderQueryDto());

      expect(result.ok && result.data.items[0].canCancel).toBe(true);
    });
  });

  describe('staff order search and detail', () => {
    const where = () => repository.findPage.mock.calls[0][0] as { OR?: unknown[] };

    it('lists every order without a filter when nothing is searched', async () => {
      await service.listAllOrders(new AdminOrderQueryDto());

      expect(where()).toEqual({});
    });

    it('matches the order number and the recipient, case ignored', async () => {
      await service.listAllOrders(Object.assign(new AdminOrderQueryDto(), { search: 'bb-2026' }));

      expect(where().OR).toEqual([
        { orderNumber: { contains: 'bb-2026', mode: 'insensitive' } },
        { recipientName: { contains: 'bb-2026', mode: 'insensitive' } },
      ]);
    });

    it('also matches the phone once there are enough digits, without the leading zero', async () => {
      await service.listAllOrders(
        Object.assign(new AdminOrderQueryDto(), { search: '01712 345678' }),
      );

      expect(where().OR).toContainEqual({ phone: { contains: '1712345678' } });
    });

    it('does not treat an order number as a phone, though it holds digits', async () => {
      await service.listAllOrders(
        Object.assign(new AdminOrderQueryDto(), { search: 'BB-20261120' }),
      );

      expect(where().OR).toHaveLength(2);
    });

    it('matches a phone written with a country code and dashes', async () => {
      await service.listAllOrders(
        Object.assign(new AdminOrderQueryDto(), { search: '+880-1712-345678' }),
      );

      expect(where().OR).toContainEqual({ phone: { contains: '8801712345678' } });
    });

    it('does not match phones on three digits, which every number would share', async () => {
      await service.listAllOrders(Object.assign(new AdminOrderQueryDto(), { search: '880' }));

      expect(where().OR).toHaveLength(2);
    });

    it('keeps the status filter beside the search', async () => {
      await service.listAllOrders(
        Object.assign(new AdminOrderQueryDto(), { status: OrderStatus.PLACED, search: 'Rahim' }),
      );

      expect(where()).toMatchObject({ status: OrderStatus.PLACED });
    });

    it('narrows to payments waiting for approval, whatever else is asked for', async () => {
      await service.listAllOrders(
        Object.assign(new AdminOrderQueryDto(), {
          paymentHeld: true,
          status: OrderStatus.PICKING,
          search: 'Rahim',
        }),
      );

      expect(where()).toMatchObject({
        status: OrderStatus.PICKING,
        AND: { status: { in: ['CONFIRMED', 'PICKING'] }, paymentHeldAt: { not: null } },
      });
      expect(where().OR).toHaveLength(2);
    });

    it('shows staff one order with its history', async () => {
      const result = await service.getOrderForStaff('order-1');

      expect(repository.findById).toHaveBeenCalledWith('order-1');
      expect(result.ok && result.data.events).toBeDefined();
    });

    it('answers 404 for an order that does not exist, and 503 when it cannot be read', async () => {
      repository.findById.mockResolvedValueOnce(undefined);
      await expect(service.getOrderForStaff('missing')).resolves.toMatchObject({
        ok: false,
        status: HttpStatus.NOT_FOUND,
      });

      repository.findById.mockResolvedValueOnce(null);
      await expect(service.getOrderForStaff('order-1')).resolves.toMatchObject({
        ok: false,
        status: HttpStatus.SERVICE_UNAVAILABLE,
      });
    });

    it('answers 500 and logs with the order id when reading throws', async () => {
      repository.findById.mockRejectedValueOnce(new Error('boom'));

      await expect(service.getOrderForStaff('order-1')).resolves.toMatchObject({
        ok: false,
        status: HttpStatus.INTERNAL_SERVER_ERROR,
      });
      expect(logger.error.mock.calls.at(-1)?.[0]).toMatchObject({ orderId: 'order-1' });
    });
  });

  describe('getMyOrder', () => {
    it('says how much money is on its way back', async () => {
      repository.findRefundOnItsWay.mockResolvedValue(256000n);

      const result = await service.getMyOrder(customer, 'ord-1');

      expect(result).toMatchObject({ ok: true, data: { refundOnItsWayPoysha: 256000 } });
      expect(repository.findForUser).toHaveBeenCalledWith('user-1', 'ord-1');
      expect(repository.findRefundOnItsWay).toHaveBeenCalledWith('ord-1');
    });

    it('says zero when nothing is', async () => {
      const result = await service.getMyOrder(customer, 'ord-1');

      expect(result).toMatchObject({ ok: true, data: { refundOnItsWayPoysha: 0 } });
    });

    it('still shows the order when only the refund could not be read, leaving the figure out', async () => {
      repository.findRefundOnItsWay.mockResolvedValue(null);

      const result = await service.getMyOrder(customer, 'ord-1');

      expect(result).toMatchObject({ ok: true, data: { id: 'ord-1' } });
      expect(result.ok && 'refundOnItsWayPoysha' in result.data).toBe(false);
    });

    it.each([
      ['missing, or somebody else’s', undefined, HttpStatus.NOT_FOUND],
      ['unreadable', null, HttpStatus.SERVICE_UNAVAILABLE],
    ])('asks nothing about money on an order that is %s', async (_case, found, status) => {
      repository.findForUser.mockResolvedValue(found);

      const result = await service.getMyOrder(customer, 'ord-1');

      expect(result).toMatchObject({ ok: false, status });
      expect(repository.findRefundOnItsWay).not.toHaveBeenCalled();
    });

    it('answers 500 and logs when something throws', async () => {
      repository.findRefundOnItsWay.mockRejectedValue(new Error('boom'));

      const result = await service.getMyOrder(customer, 'ord-1');

      expect(result).toMatchObject({ ok: false, status: HttpStatus.INTERNAL_SERVER_ERROR });
      expect(logger.error).toHaveBeenCalledWith(
        expect.objectContaining({ orderId: 'ord-1' }),
        'Exception occurred in OrderService.getMyOrder',
      );
    });
  });
});
