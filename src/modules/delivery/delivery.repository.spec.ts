import { PinoLogger } from 'nestjs-pino';
import { UserRole } from '../../infra/prisma/prisma-client';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { serviceFail } from '../../common/types/service-response';
import { createMockLogger } from '../../../test/support/mocks';
import { AuditLogRepository } from '../admin/audit-log.repository';
import { DeliveryRepository, RefuseChange, ZoneWithRules } from './delivery.repository';

const auditRow = () => ({
  actorId: 'user-1',
  actorEmail: null,
  actorRole: UserRole.OPS,
  action: 'delivery_zone.created',
  entityType: 'DeliveryZone',
  entityId: 'zone-1',
  before: undefined,
  after: undefined,
  requestId: null,
});

const zone = (id: string, overrides = {}) => ({
  id,
  isDefault: false,
  isActive: true,
  rules: [],
  ...overrides,
});

describe('DeliveryRepository', () => {
  let tx: {
    $executeRaw: jest.Mock;
    $queryRaw: jest.Mock;
    deliveryZone: {
      create: jest.Mock;
      update: jest.Mock;
      findUnique: jest.Mock;
      findFirst: jest.Mock;
    };
    deliveryZoneRule: { deleteMany: jest.Mock; findFirst: jest.Mock };
    deliverySlot: { create: jest.Mock; update: jest.Mock; findUnique: jest.Mock };
    order: { count: jest.Mock };
    warehouse: { findUnique: jest.Mock };
  };
  let prisma: {
    $transaction: jest.Mock;
    deliveryZone: { findUnique: jest.Mock; findFirst: jest.Mock; findMany: jest.Mock };
    deliveryZoneRule: { findMany: jest.Mock };
    deliverySlot: { findMany: jest.Mock; findUnique: jest.Mock };
    order: { groupBy: jest.Mock };
  };
  let auditLog: { appendWithin: jest.Mock };
  let logger: jest.Mocked<PinoLogger>;
  let repository: DeliveryRepository;

  beforeEach(() => {
    tx = {
      $executeRaw: jest.fn(),
      $queryRaw: jest.fn(),
      deliveryZone: {
        create: jest.fn().mockResolvedValue(zone('zone-new')),
        update: jest.fn(({ where, data }: { where: { id: string }; data: object }) =>
          Promise.resolve({ ...zone(where.id), ...data }),
        ),
        findUnique: jest.fn().mockResolvedValue(zone('zone-1')),
        findFirst: jest.fn().mockResolvedValue(zone('zone-default', { isDefault: true })),
      },
      deliveryZoneRule: { deleteMany: jest.fn(), findFirst: jest.fn().mockResolvedValue(null) },
      deliverySlot: {
        create: jest.fn().mockResolvedValue({ id: 'slot-new', capacity: 20 }),
        update: jest.fn().mockResolvedValue({ id: 'slot-1', capacity: 5 }),
        findUnique: jest.fn().mockResolvedValue({ id: 'slot-1', capacity: 20 }),
      },
      order: { count: jest.fn().mockResolvedValue(3) },
      warehouse: { findUnique: jest.fn().mockResolvedValue({ id: 'wh-1' }) },
    };
    prisma = {
      $transaction: jest.fn((arg: unknown) =>
        typeof arg === 'function'
          ? (arg as (client: unknown) => unknown)(tx)
          : Promise.all(arg as unknown[]),
      ),
      deliveryZone: { findUnique: jest.fn(), findFirst: jest.fn(), findMany: jest.fn() },
      deliveryZoneRule: { findMany: jest.fn() },
      deliverySlot: { findMany: jest.fn(), findUnique: jest.fn() },
      order: { groupBy: jest.fn() },
    };
    auditLog = { appendWithin: jest.fn() };
    logger = createMockLogger();
    repository = new DeliveryRepository(
      prisma as unknown as PrismaService,
      auditLog as unknown as AuditLogRepository,
      logger,
    );
  });

  describe('findCandidates', () => {
    it('asks for every rule that could match, at all three levels', async () => {
      prisma.deliveryZoneRule.findMany.mockResolvedValue([]);
      prisma.deliveryZone.findFirst.mockResolvedValue(null);

      await repository.findCandidates('Dhaka', 'Dhaka', 'Gulshan');

      expect(prisma.deliveryZoneRule.findMany.mock.calls[0][0].where).toEqual({
        zone: { isActive: true },
        division: 'Dhaka',
        OR: [
          { district: null, unit: null },
          { district: 'Dhaka', unit: null },
          { district: 'Dhaka', unit: 'Gulshan' },
        ],
      });
    });

    it('ignores rules belonging to a deactivated zone', async () => {
      prisma.deliveryZoneRule.findMany.mockResolvedValue([]);
      prisma.deliveryZone.findFirst.mockResolvedValue(null);

      await repository.findCandidates('Dhaka', 'Dhaka', 'Gulshan');

      expect(prisma.deliveryZoneRule.findMany.mock.calls[0][0].where.zone).toEqual({
        isActive: true,
      });
    });

    it('only accepts an active zone as the fallback', async () => {
      prisma.deliveryZoneRule.findMany.mockResolvedValue([]);
      prisma.deliveryZone.findFirst.mockResolvedValue(null);

      await repository.findCandidates('Dhaka', 'Dhaka', 'Gulshan');

      expect(prisma.deliveryZone.findFirst.mock.calls[0][0].where).toEqual({
        isDefault: true,
        isActive: true,
      });
    });

    it('returns null rather than an empty match set when the read fails', async () => {
      prisma.$transaction.mockRejectedValue(new Error('connection reset'));

      await expect(repository.findCandidates('Dhaka', 'Dhaka', 'Gulshan')).resolves.toBeNull();
    });
  });

  /** The first order a mock was called in, for "this came before that". */
  const orderOf = (mock: jest.Mock): number => mock.mock.invocationCallOrder[0];

  const DHAKA = { division: 'Dhaka', district: null, unit: null };
  const GULSHAN = { division: 'Dhaka', district: 'Dhaka', unit: 'Gulshan' };
  const allow = () => null;

  describe('findActiveZones', () => {
    it('reads the zones that are on, in the admin’s order', async () => {
      const rows = [zone('zone-1')];
      prisma.deliveryZone.findMany.mockResolvedValue(rows);

      await expect(repository.findActiveZones()).resolves.toBe(rows);
      expect(prisma.deliveryZone.findMany).toHaveBeenCalledWith({
        where: { isActive: true },
        orderBy: [{ sortOrder: 'asc' }, { nameEn: 'asc' }],
      });
    });

    it('returns null and logs when they cannot be read', async () => {
      const failure = new Error('connection lost');
      prisma.deliveryZone.findMany.mockRejectedValue(failure);

      await expect(repository.findActiveZones()).resolves.toBeNull();
      expect(logger.error).toHaveBeenCalledWith(
        { err: failure },
        'Exception occurred in DeliveryRepository.findActiveZones',
      );
    });
  });

  describe('createZone', () => {
    const data = (overrides = {}) => ({
      nameEn: 'Inside Dhaka',
      nameBn: null,
      feePoysha: 6000n,
      freeAbovePoysha: null,
      isDefault: false,
      isActive: true,
      sortOrder: 0,
      ...overrides,
    });

    it('writes the zone, its rules and the audit row in one transaction', async () => {
      const audit = jest.fn().mockReturnValue(auditRow());

      const result = await repository.createZone(data(), [DHAKA], audit);

      expect(result).toEqual({ kind: 'saved', zone: zone('zone-new') });
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(tx.deliveryZone.create.mock.calls[0][0].data.rules).toEqual({ create: [DHAKA] });
      expect(audit.mock.calls).toEqual([[null, zone('zone-new')]]);
      expect(auditLog.appendWithin).toHaveBeenCalledWith(tx, auditRow());
    });

    it('takes the zone lock before it looks at anything', async () => {
      await repository.createZone(data(), [DHAKA], auditRow);

      const [sql, key] = tx.$executeRaw.mock.calls[0] as [TemplateStringsArray, number];
      expect(sql.join('?')).toBe('SELECT pg_advisory_xact_lock(?::bigint)');
      expect(key).toBe(7301002);
      expect(orderOf(tx.$executeRaw)).toBeLessThan(orderOf(tx.deliveryZoneRule.findFirst));
    });

    it('writes nothing when another zone has one of the places', async () => {
      tx.deliveryZoneRule.findFirst.mockResolvedValue({ id: 'rule-x' });

      const result = await repository.createZone(
        data({ isDefault: true }),
        [DHAKA, GULSHAN],
        auditRow,
      );

      expect(result).toEqual({ kind: 'place-taken' });
      expect(tx.deliveryZoneRule.findFirst.mock.calls[0][0].where).toEqual({
        OR: [DHAKA, GULSHAN],
      });
      expect(tx.deliveryZone.create).not.toHaveBeenCalled();
      expect(tx.deliveryZone.update).not.toHaveBeenCalled();
      expect(auditLog.appendWithin).not.toHaveBeenCalled();
    });

    it('leaves the default where it is for an ordinary zone', async () => {
      await repository.createZone(data(), [], auditRow);

      expect(tx.deliveryZone.update).not.toHaveBeenCalled();
      expect(tx.deliveryZoneRule.findFirst).not.toHaveBeenCalled();
    });

    it('unmarks the old default first, with its own audit row', async () => {
      const audit = jest.fn().mockReturnValue(auditRow());

      await repository.createZone(data({ isDefault: true }), [], audit);

      expect(tx.deliveryZone.update).toHaveBeenCalledWith({
        where: { id: 'zone-default' },
        data: { isDefault: false },
        include: { rules: true },
      });
      expect(orderOf(tx.deliveryZone.update)).toBeLessThan(orderOf(tx.deliveryZone.create));
      expect(audit.mock.calls).toEqual([
        [zone('zone-default', { isDefault: true }), zone('zone-default')],
        [null, zone('zone-new')],
      ]);
      expect(auditLog.appendWithin).toHaveBeenCalledTimes(2);
    });

    it('can be the first default there ever was', async () => {
      tx.deliveryZone.findFirst.mockResolvedValue(null);

      const result = await repository.createZone(data({ isDefault: true }), [], auditRow);

      expect(result?.kind).toBe('saved');
      expect(tx.deliveryZone.update).not.toHaveBeenCalled();
    });

    it('returns null when the transaction fails', async () => {
      prisma.$transaction.mockRejectedValue(new Error('connection reset'));

      await expect(repository.createZone(data(), [], auditRow)).resolves.toBeNull();
      expect(logger.error).toHaveBeenCalled();
    });
  });

  describe('updateZone', () => {
    const update = (change = {}, refuse: RefuseChange<ZoneWithRules> = allow) =>
      repository.updateZone('zone-1', { data: {}, rules: null, ...change }, refuse, auditRow);

    it('answers that there is no such zone', async () => {
      tx.deliveryZone.findUnique.mockResolvedValue(null);

      await expect(update()).resolves.toEqual({ kind: 'no-zone' });
      expect(tx.deliveryZone.update).not.toHaveBeenCalled();
    });

    it('asks for the refusal under the lock, and writes nothing when there is one', async () => {
      const refusal = serviceFail(409, 'why');
      const refuse = jest.fn().mockReturnValue(refusal);

      await expect(update({ rules: [DHAKA] }, refuse)).resolves.toEqual({
        kind: 'refused',
        refusal,
      });
      expect(refuse).toHaveBeenCalledWith(zone('zone-1'));
      expect(orderOf(tx.$executeRaw)).toBeLessThan(orderOf(tx.deliveryZone.findUnique));
      expect(tx.deliveryZoneRule.deleteMany).not.toHaveBeenCalled();
      expect(tx.deliveryZone.update).not.toHaveBeenCalled();
      expect(auditLog.appendWithin).not.toHaveBeenCalled();
    });

    it('does not count the places the zone already has as taken', async () => {
      await update({ rules: [GULSHAN] });

      expect(tx.deliveryZoneRule.findFirst.mock.calls[0][0].where).toEqual({
        OR: [GULSHAN],
        zoneId: { not: 'zone-1' },
      });
    });

    it('keeps the old places when another zone has a new one', async () => {
      tx.deliveryZoneRule.findFirst.mockResolvedValue({ id: 'rule-x' });

      await expect(update({ rules: [GULSHAN] })).resolves.toEqual({ kind: 'place-taken' });
      expect(tx.deliveryZoneRule.deleteMany).not.toHaveBeenCalled();
    });

    it('clears the old rules before writing the new set', async () => {
      await update({ data: { feePoysha: 8000n }, rules: [DHAKA] });

      expect(tx.deliveryZoneRule.deleteMany).toHaveBeenCalledWith({ where: { zoneId: 'zone-1' } });
      expect(tx.deliveryZone.update.mock.calls[0][0].data).toEqual({
        feePoysha: 8000n,
        rules: { create: [DHAKA] },
      });
      expect(orderOf(tx.deliveryZoneRule.deleteMany)).toBeLessThan(orderOf(tx.deliveryZone.update));
    });

    it('leaves the rules alone when none were supplied', async () => {
      await update({ data: { feePoysha: 8000n } });

      expect(tx.deliveryZoneRule.deleteMany).not.toHaveBeenCalled();
      expect(tx.deliveryZone.update.mock.calls[0][0].data).toEqual({ feePoysha: 8000n });
    });

    it('moves the default: the old one is unmarked, then this one is marked', async () => {
      await update({ data: { isDefault: true } });

      const calls = tx.deliveryZone.update.mock.calls as [
        { where: { id: string }; data: object },
      ][];
      expect(calls.map(([call]) => ({ id: call.where.id, data: call.data }))).toEqual([
        { id: 'zone-default', data: { isDefault: false } },
        { id: 'zone-1', data: { isDefault: true } },
      ]);
      expect(auditLog.appendWithin).toHaveBeenCalledTimes(2);
    });

    it('does not unmark a zone that is the default already', async () => {
      tx.deliveryZone.findUnique.mockResolvedValue(zone('zone-1', { isDefault: true }));

      await update({ data: { isDefault: true } });

      expect(tx.deliveryZone.update).toHaveBeenCalledTimes(1);
      expect(tx.deliveryZone.findFirst).not.toHaveBeenCalled();
    });

    it('hands the audit row the zone as it was and as it is', async () => {
      const audit = jest.fn().mockReturnValue(auditRow());

      await repository.updateZone(
        'zone-1',
        { data: { isActive: false }, rules: null },
        allow,
        audit,
      );

      expect(audit).toHaveBeenCalledWith(zone('zone-1'), zone('zone-1', { isActive: false }));
    });

    it('returns null when the transaction fails', async () => {
      prisma.$transaction.mockRejectedValue(new Error('connection reset'));

      await expect(update()).resolves.toBeNull();
      expect(logger.error).toHaveBeenCalled();
    });
  });

  describe('createSlot', () => {
    const slotData = () => ({
      warehouseId: 'wh-1',
      labelEn: 'Morning 9-11',
      labelBn: null,
      startMinute: 540,
      endMinute: 660,
      daysOfWeek: [0, 1, 2],
      capacity: 20,
      cutoffMinutes: 120,
      supportsPerishable: true,
      isActive: true,
      sortOrder: 0,
    });

    it('writes the window and its audit row in one transaction', async () => {
      const audit = jest.fn().mockReturnValue(auditRow());

      const result = await repository.createSlot(slotData(), audit);

      expect(result).toEqual({
        kind: 'saved',
        slot: { id: 'slot-new', capacity: 20, openOrders: 0 },
      });
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(tx.deliverySlot.create).toHaveBeenCalledWith({ data: slotData() });
      // The row as saved, so a default the database filled in is what gets recorded.
      expect(audit).toHaveBeenCalledWith(null, { id: 'slot-new', capacity: 20 });
      expect(auditLog.appendWithin).toHaveBeenCalledWith(tx, auditRow());
    });

    it('answers that there is no such hub instead of failing on the foreign key', async () => {
      tx.warehouse.findUnique.mockResolvedValue(null);

      await expect(repository.createSlot(slotData(), auditRow)).resolves.toEqual({
        kind: 'no-hub',
      });
      expect(tx.warehouse.findUnique.mock.calls[0][0].where).toEqual({ id: 'wh-1' });
      expect(tx.deliverySlot.create).not.toHaveBeenCalled();
    });

    it('returns null rather than a half-written window when the transaction fails', async () => {
      prisma.$transaction.mockRejectedValue(new Error('boom'));

      await expect(repository.createSlot(slotData(), auditRow)).resolves.toBeNull();
      expect(logger.error).toHaveBeenCalled();
    });
  });

  describe('updateSlot', () => {
    it('locks the row, then counts its open orders, then asks', async () => {
      const refuse = jest.fn().mockReturnValue(null);

      await repository.updateSlot('slot-1', { capacity: 5 }, refuse, auditRow);

      const [sql, id] = tx.$queryRaw.mock.calls[0] as [TemplateStringsArray, string];
      expect(sql.join('?')).toBe('SELECT id FROM delivery_slots WHERE id = ?::uuid FOR UPDATE');
      expect(id).toBe('slot-1');
      expect(orderOf(tx.$queryRaw)).toBeLessThan(orderOf(tx.order.count));
      expect(tx.order.count).toHaveBeenCalledWith({
        where: {
          deliverySlotId: 'slot-1',
          status: { notIn: ['DELIVERED', 'CANCELLED', 'REFUNDED'] },
        },
      });
      expect(refuse).toHaveBeenCalledWith({ id: 'slot-1', capacity: 20, openOrders: 3 });
    });

    it('saves the change with both sides in its audit row', async () => {
      const audit = jest.fn().mockReturnValue(auditRow());

      const result = await repository.updateSlot('slot-1', { capacity: 5 }, allow, audit);

      expect(result).toEqual({ kind: 'saved', slot: { id: 'slot-1', capacity: 5, openOrders: 3 } });
      expect(tx.deliverySlot.update).toHaveBeenCalledWith({
        where: { id: 'slot-1' },
        data: { capacity: 5 },
      });
      expect(audit).toHaveBeenCalledWith(
        { id: 'slot-1', capacity: 20 },
        { id: 'slot-1', capacity: 5 },
      );
      expect(auditLog.appendWithin).toHaveBeenCalledWith(tx, auditRow());
    });

    it('answers that there is no such window', async () => {
      tx.deliverySlot.findUnique.mockResolvedValue(null);

      await expect(repository.updateSlot('slot-1', {}, allow, auditRow)).resolves.toEqual({
        kind: 'no-slot',
      });
      expect(tx.deliverySlot.update).not.toHaveBeenCalled();
    });

    it('writes nothing when the change is refused', async () => {
      const refusal = serviceFail(409, 'why');

      await expect(
        repository.updateSlot('slot-1', { startMinute: 1 }, () => refusal, auditRow),
      ).resolves.toEqual({ kind: 'refused', refusal });
      expect(tx.deliverySlot.update).not.toHaveBeenCalled();
      expect(auditLog.appendWithin).not.toHaveBeenCalled();
    });

    it('answers that there is no such hub to move to', async () => {
      tx.warehouse.findUnique.mockResolvedValue(null);

      await expect(
        repository.updateSlot('slot-1', { warehouseId: 'wh-9' }, allow, auditRow),
      ).resolves.toEqual({ kind: 'no-hub' });
      expect(tx.deliverySlot.update).not.toHaveBeenCalled();
    });

    it('does not look for a hub when none was sent', async () => {
      await repository.updateSlot('slot-1', { capacity: 5 }, allow, auditRow);

      expect(tx.warehouse.findUnique).not.toHaveBeenCalled();
    });

    it('returns null when the transaction fails', async () => {
      prisma.$transaction.mockRejectedValue(new Error('boom'));

      await expect(repository.updateSlot('slot-1', {}, allow, auditRow)).resolves.toBeNull();
      expect(logger.error).toHaveBeenCalled();
    });
  });

  describe('findAllSlots', () => {
    it('groups the windows by hub, then by the order they should be shown in', async () => {
      prisma.deliverySlot.findMany.mockResolvedValue([]);

      await repository.findAllSlots();

      expect(prisma.deliverySlot.findMany).toHaveBeenCalledWith({
        orderBy: [{ warehouseId: 'asc' }, { sortOrder: 'asc' }, { startMinute: 'asc' }],
        include: {
          _count: {
            select: {
              orders: { where: { status: { notIn: ['DELIVERED', 'CANCELLED', 'REFUNDED'] } } },
            },
          },
        },
      });
    });

    it('says how many orders still wait in each window', async () => {
      prisma.deliverySlot.findMany.mockResolvedValue([{ id: 'slot-1', _count: { orders: 4 } }]);

      await expect(repository.findAllSlots()).resolves.toEqual([{ id: 'slot-1', openOrders: 4 }]);
    });

    it('returns null rather than an empty list when the read fails', async () => {
      // An empty list would read as "this shop has no delivery windows".
      prisma.deliverySlot.findMany.mockRejectedValue(new Error('boom'));

      await expect(repository.findAllSlots()).resolves.toBeNull();
    });
  });

  describe('countBookings', () => {
    it('does not query at all for a hub with no windows', async () => {
      await expect(repository.countBookings([], new Date(), new Date())).resolves.toEqual(
        new Map(),
      );
      expect(prisma.order.groupBy).not.toHaveBeenCalled();
    });

    it('leaves cancelled and refunded orders out of the count', async () => {
      // A van that is not delivering an order has room for another one.
      prisma.order.groupBy.mockResolvedValue([]);

      await repository.countBookings(
        ['slot-1'],
        new Date('2026-01-01T00:00:00.000Z'),
        new Date('2026-01-08T00:00:00.000Z'),
      );

      const where = prisma.order.groupBy.mock.calls[0][0].where as {
        status: { notIn: string[] };
      };

      expect(where.status.notIn).toEqual(['CANCELLED', 'REFUNDED']);
    });

    it('keys each count by window and delivery day', async () => {
      prisma.order.groupBy.mockResolvedValue([
        {
          deliverySlotId: 'slot-1',
          deliveryDate: new Date('2026-01-05T00:00:00.000Z'),
          _count: { _all: 3 },
        },
      ]);

      const counts = await repository.countBookings(
        ['slot-1'],
        new Date('2026-01-01T00:00:00.000Z'),
        new Date('2026-01-08T00:00:00.000Z'),
      );

      expect(counts?.get('slot-1|2026-01-05')).toBe(3);
    });

    it('skips a row with no window or no date rather than keying it wrongly', async () => {
      prisma.order.groupBy.mockResolvedValue([
        {
          deliverySlotId: null,
          deliveryDate: new Date('2026-01-05T00:00:00.000Z'),
          _count: { _all: 3 },
        },
        { deliverySlotId: 'slot-1', deliveryDate: null, _count: { _all: 2 } },
      ]);

      const counts = await repository.countBookings(
        ['slot-1'],
        new Date('2026-01-01T00:00:00.000Z'),
        new Date('2026-01-08T00:00:00.000Z'),
      );

      expect(counts?.size).toBe(0);
    });

    it('returns null when the count cannot run', async () => {
      prisma.order.groupBy.mockRejectedValue(new Error('boom'));

      await expect(
        repository.countBookings(['slot-1'], new Date(), new Date()),
      ).resolves.toBeNull();
    });
  });
});
