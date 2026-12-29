import { HttpStatus } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { AuthenticatedUser } from '../../common/types/authenticated-user';
import { DeliverySlot, UserRole } from '../../infra/prisma/prisma-client';
import { serviceFail, serviceOk } from '../../common/types/service-response';
import { createMockLogger } from '../../../test/support/mocks';
import { AuthService } from '../auth/auth.service';
import { GeoService } from '../geo/geo.service';
import { AdminDeliveryService } from './admin-delivery.service';
import {
  AuditBuilder,
  DeliveryRepository,
  RefuseChange,
  SlotWithOrders,
  ZoneWithRules,
} from './delivery.repository';

const staff: AuthenticatedUser = {
  userId: 'sub-1',
  sessionId: 'session-1',
  role: UserRole.OPS,
  email: 'ops@barakahbazaar.com.bd',
};

const slotRow = (overrides = {}) => ({
  id: 'slot-1',
  warehouseId: 'wh-1',
  labelEn: 'Morning 9-11',
  labelBn: null,
  startMinute: 540,
  endMinute: 660,
  daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
  capacity: 20,
  cutoffMinutes: 120,
  supportsPerishable: true,
  isActive: true,
  sortOrder: 1,
  createdAt: new Date('2026-09-01T00:00:00.000Z'),
  updatedAt: new Date('2026-09-01T00:00:00.000Z'),
  openOrders: 0,
  ...overrides,
});

const zoneRow = (overrides = {}) => ({
  id: 'zone-1',
  nameEn: 'Inside Dhaka',
  nameBn: null,
  feePoysha: 6000n,
  freeAbovePoysha: null,
  isDefault: false,
  isActive: true,
  sortOrder: 0,
  createdAt: new Date('2026-08-31T00:00:00.000Z'),
  updatedAt: new Date('2026-08-31T00:00:00.000Z'),
  rules: [],
  ...overrides,
});

describe('AdminDeliveryService', () => {
  let repository: {
    findAll: jest.Mock;
    createZone: jest.Mock;
    updateZone: jest.Mock;
    findAllSlots: jest.Mock;
    createSlot: jest.Mock;
    updateSlot: jest.Mock;
  };
  let geo: {
    validateChain: jest.Mock;
    validateDistrict: jest.Mock;
    validateDivision: jest.Mock;
  };
  let authService: { resolveActiveUserId: jest.Mock };
  let logger: jest.Mocked<PinoLogger>;
  let service: AdminDeliveryService;

  beforeEach(() => {
    repository = {
      findAll: jest.fn(),
      createZone: jest.fn().mockResolvedValue({ kind: 'saved', zone: zoneRow() }),
      updateZone: jest.fn().mockResolvedValue({ kind: 'saved', zone: zoneRow() }),
      findAllSlots: jest.fn().mockResolvedValue([]),
      createSlot: jest.fn().mockResolvedValue({ kind: 'saved', slot: slotRow() }),
      updateSlot: jest.fn().mockResolvedValue({ kind: 'saved', slot: slotRow() }),
    };
    geo = {
      validateChain: jest.fn().mockReturnValue(serviceOk<void>(undefined)),
      validateDistrict: jest.fn().mockReturnValue(serviceOk<void>(undefined)),
      validateDivision: jest.fn().mockReturnValue(serviceOk<void>(undefined)),
    };
    authService = {
      resolveActiveUserId: jest.fn().mockResolvedValue({ ok: true, data: 'user-1' }),
    };
    logger = createMockLogger();
    service = new AdminDeliveryService(
      repository as unknown as DeliveryRepository,
      geo as unknown as GeoService,
      authService as unknown as AuthService,
      logger,
    );
  });

  const dto = (overrides = {}) => ({
    nameEn: 'Inside Dhaka',
    feePoysha: 6000,
    rules: [{ division: 'Dhaka', district: 'Dhaka', unit: 'Gulshan' }],
    ...overrides,
  });

  describe('validating places against the geo dataset', () => {
    it('checks the full chain for a rule naming a unit', async () => {
      await service.create(staff, dto());

      expect(geo.validateChain).toHaveBeenCalledWith('Dhaka', 'Dhaka', 'Gulshan');
    });

    it('checks only division and district when no unit is named', async () => {
      await service.create(staff, dto({ rules: [{ division: 'Dhaka', district: 'Dhaka' }] }));

      expect(geo.validateDistrict).toHaveBeenCalledWith('Dhaka', 'Dhaka');
      expect(geo.validateChain).not.toHaveBeenCalled();
    });

    it('checks only the division for a division-wide rule', async () => {
      await service.create(staff, dto({ rules: [{ division: 'Dhaka' }] }));

      expect(geo.validateDivision).toHaveBeenCalledWith('Dhaka');
    });

    it('refuses a typo that would silently never match', async () => {
      // A misspelled district matches no address and quietly bills everyone the default rate.
      geo.validateChain.mockReturnValue(serviceFail(HttpStatus.BAD_REQUEST, 'nope'));

      const result = await service.create(staff, dto());

      expect(result).toEqual({
        ok: false,
        status: HttpStatus.BAD_REQUEST,
        message: 'That place is not in the address dataset. Check the spelling.',
      });
      expect(repository.createZone).not.toHaveBeenCalled();
    });
  });

  describe('rule shape', () => {
    it('refuses a unit with no district, which cannot be resolved', async () => {
      const result = await service.create(
        staff,
        dto({ rules: [{ division: 'Dhaka', unit: 'Gulshan' }] }),
      );

      expect(result).toEqual({
        ok: false,
        status: HttpStatus.BAD_REQUEST,
        message: 'A rule naming a unit must also name its district.',
      });
    });

    it('refuses a place named twice before anything is written', async () => {
      const twice = { division: 'Dhaka', district: 'Dhaka', unit: 'Gulshan' };

      const result = await service.update(staff, 'zone-1', { rules: [twice, { ...twice }] });

      expect(result).toEqual({
        ok: false,
        status: 400,
        message: 'The same place is named twice. Name each place once.',
      });
      expect(repository.updateZone).not.toHaveBeenCalled();
    });
  });

  describe('creating a zone', () => {
    it('writes money as BigInt poysha, with the places and what was left out filled in', async () => {
      const result = await service.create(staff, dto({ feePoysha: 6000, freeAbovePoysha: 200000 }));

      expect(result.ok).toBe(true);
      const [data, rules] = repository.createZone.mock.calls[0] as [object, object];
      expect(data).toEqual({
        nameEn: 'Inside Dhaka',
        nameBn: null,
        feePoysha: 6000n,
        freeAbovePoysha: 200000n,
        isDefault: false,
        isActive: true,
        sortOrder: 0,
      });
      expect(rules).toEqual([{ division: 'Dhaka', district: 'Dhaka', unit: 'Gulshan' }]);
    });

    it('treats an omitted threshold as never free', async () => {
      await service.create(staff, dto());

      expect(repository.createZone.mock.calls[0][0].freeAbovePoysha).toBeNull();
    });

    it('lets a new zone take the default over', async () => {
      await service.create(staff, dto({ isDefault: true }));

      expect(repository.createZone.mock.calls[0][0]).toMatchObject({
        isDefault: true,
        isActive: true,
      });
    });

    it('refuses a new default that is switched off', async () => {
      const result = await service.create(staff, dto({ isDefault: true, isActive: false }));

      expect(result).toEqual({
        ok: false,
        status: 400,
        message:
          'The default zone must be switched on: it sets the fee for every address no other zone covers.',
      });
      expect(repository.createZone).not.toHaveBeenCalled();
    });

    it('writes nothing for an account that is no longer active', async () => {
      const refusal = { ok: false, status: 403, message: 'no' };
      authService.resolveActiveUserId.mockResolvedValue(refusal);

      expect(await service.create(staff, dto())).toEqual(refusal);
      expect(await service.update(staff, 'zone-1', {})).toEqual(refusal);
      expect(repository.createZone).not.toHaveBeenCalled();
      expect(repository.updateZone).not.toHaveBeenCalled();
    });
  });

  describe('changing a zone', () => {
    const sentFor = async (body: Record<string, unknown>) => {
      await service.update(staff, 'zone-1', body);
      return repository.updateZone.mock.calls[0][1] as { data: object; rules: unknown };
    };
    const refusalFor = async (body: Record<string, unknown>, current = {}) => {
      await service.update(staff, 'zone-1', body);
      const refuse = repository.updateZone.mock.calls[0][2] as RefuseChange<ZoneWithRules>;
      return refuse(zoneRow(current));
    };

    it('sends only what was asked for, so a name edit cannot unmark the default', async () => {
      const { data, rules } = await sentFor({ nameEn: 'Renamed' });

      // toEqual reads an undefined field as absent, which is what Prisma does with one too.
      expect(data).toEqual({ nameEn: 'Renamed' });
      expect(rules).toBeNull();
    });

    it('sends every field that was asked for', async () => {
      const { data, rules } = await sentFor({
        nameEn: 'Renamed',
        nameBn: 'নতুন',
        feePoysha: 0,
        freeAbovePoysha: 1,
        isDefault: false,
        isActive: false,
        sortOrder: 0,
        rules: [],
      });

      expect(data).toEqual({
        nameEn: 'Renamed',
        nameBn: 'নতুন',
        feePoysha: 0n,
        freeAbovePoysha: 1n,
        isDefault: false,
        isActive: false,
        sortOrder: 0,
      });
      expect(rules).toEqual([]);
    });

    it('clears the Bangla name and the free-delivery level when they are sent as null', async () => {
      const { data } = await sentFor({ nameBn: null, freeAbovePoysha: null });

      expect(data).toEqual({ nameBn: null, freeAbovePoysha: null });
    });

    it('leaves a switch or an order sent as null alone: neither can be empty', async () => {
      const { data } = await sentFor({ isDefault: null, isActive: null, sortOrder: null });

      expect(data).toEqual({});
    });

    it('judges the zone as it would be saved, against the locked row', async () => {
      const needed =
        'This is the default zone, and there must always be one. Make another zone the default instead.';

      expect(await refusalFor({ isDefault: false }, { isDefault: true })).toMatchObject({
        status: 409,
        message: needed,
      });
    });

    it('refuses to switch the default zone off', async () => {
      expect(await refusalFor({ isActive: false }, { isDefault: true })).toMatchObject({
        status: 409,
        message:
          'The default zone must be switched on: it sets the fee for every address no other zone covers.',
      });
    });

    it('refuses to make a zone that is off the default', async () => {
      expect(await refusalFor({ isDefault: true }, { isActive: false })).toMatchObject({
        status: 409,
      });
    });

    it('allows a fee edit of the default zone', async () => {
      expect(await refusalFor({ feePoysha: 9000 }, { isDefault: true })).toBeNull();
    });
  });

  describe('what the repository answered', () => {
    it.each([
      [
        'a place another zone has',
        { kind: 'place-taken' },
        409,
        'That place already belongs to another delivery zone.',
      ],
      ['no such zone', { kind: 'no-zone' }, 404, 'Delivery zone was not found.'],
      [
        'a refusal',
        { kind: 'refused', refusal: { ok: false, status: 409, message: 'why' } },
        409,
        'why',
      ],
      [
        'a fault',
        null,
        503,
        'Could not record this change in the audit trail, so it was not applied.',
      ],
    ])('turns %s into its status', async (_case, answer, status, message) => {
      repository.createZone.mockResolvedValue(answer);
      repository.updateZone.mockResolvedValue(answer);

      expect(await service.create(staff, dto())).toEqual({ ok: false, status, message });
      expect(await service.update(staff, 'zone-1', {})).toEqual({ ok: false, status, message });
    });

    it('logs and answers 500 when the repository throws', async () => {
      repository.createZone.mockRejectedValue(new Error('boom'));
      repository.updateZone.mockRejectedValue(new Error('boom'));

      expect(await service.create(staff, dto())).toMatchObject({ ok: false, status: 500 });
      expect(await service.update(staff, 'zone-1', {})).toMatchObject({ ok: false, status: 500 });
      expect(logger.error).toHaveBeenCalledTimes(2);
    });
  });

  describe('the audit row of a zone', () => {
    it('says who made it, with no before', async () => {
      await service.create(staff, dto());
      const audit = repository.createZone.mock.calls[0][2] as AuditBuilder<ZoneWithRules>;

      expect(audit(null, zoneRow())).toMatchObject({
        actorId: 'user-1',
        actorEmail: 'ops@barakahbazaar.com.bd',
        actorRole: 'OPS',
        action: 'delivery_zone.created',
        entityType: 'DeliveryZone',
        entityId: 'zone-1',
        before: undefined,
        after: { feePoysha: 6000 },
      });
    });

    it('keeps both sides of a change', async () => {
      await service.update(staff, 'zone-1', {});
      const audit = repository.updateZone.mock.calls[0][3] as AuditBuilder<ZoneWithRules>;

      expect(audit(zoneRow(), zoneRow({ feePoysha: 9000n }))).toMatchObject({
        action: 'delivery_zone.updated',
        before: { feePoysha: 6000 },
        after: { feePoysha: 9000 },
      });
    });
  });

  describe('list', () => {
    it('maps money out as numbers', async () => {
      repository.findAll.mockResolvedValue([zoneRow({ freeAbovePoysha: 200000n })]);

      const result = await service.list(false);

      expect(result.ok && result.data[0]).toMatchObject({
        feePoysha: 6000,
        freeAbovePoysha: 200000,
      });
    });

    it('reports 503 when the zones cannot be read', async () => {
      repository.findAll.mockResolvedValue(null);

      const result = await service.list(false);

      expect(result.ok).toBe(false);
    });
  });

  describe('delivery windows', () => {
    const slotDto = (overrides = {}) => ({
      warehouseId: '11111111-1111-1111-1111-111111111111',
      labelEn: 'Morning 9-11',
      startMinute: 540,
      endMinute: 660,
      daysOfWeek: [0, 1, 2],
      capacity: 20,
      cutoffMinutes: 120,
      supportsPerishable: true,
      ...overrides,
    });

    it('creates a window with its audit row', async () => {
      const result = await service.createSlot(staff, slotDto());

      expect(result.ok).toBe(true);
      expect(repository.createSlot.mock.calls[0][0]).toMatchObject({
        startMinute: 540,
        endMinute: 660,
        capacity: 20,
        supportsPerishable: true,
      });
    });

    it('refuses a window that ends before it starts', async () => {
      const result = await service.createSlot(staff, slotDto({ startMinute: 660, endMinute: 540 }));

      expect(result).toEqual({
        ok: false,
        status: HttpStatus.BAD_REQUEST,
        message: 'A delivery window must end after it starts.',
      });
      expect(repository.createSlot).not.toHaveBeenCalled();
    });

    it('refuses a cutoff longer than the time before the window opens', async () => {
      // Orders would close before the previous day ended — a window nobody can book.
      const result = await service.createSlot(
        staff,
        slotDto({ startMinute: 540, cutoffMinutes: 600 }),
      );

      expect(result).toEqual({
        ok: false,
        status: HttpStatus.BAD_REQUEST,
        message:
          'The cutoff is longer than the time before the window opens, so it could never be booked.',
      });
    });

    it('allows a cutoff exactly as long as the lead time', async () => {
      const result = await service.createSlot(
        staff,
        slotDto({ startMinute: 540, cutoffMinutes: 540 }),
      );

      expect(result.ok).toBe(true);
    });

    it('defaults an omitted cutoff to none and the van to no cold transport', async () => {
      await service.createSlot(
        staff,
        slotDto({ cutoffMinutes: undefined, supportsPerishable: undefined }),
      );

      expect(repository.createSlot.mock.calls[0][0]).toMatchObject({
        cutoffMinutes: 0,
        supportsPerishable: false,
      });
    });

    it.each([
      ['no such window', { kind: 'no-slot' }, 404, 'Delivery slot was not found.'],
      ['no such hub', { kind: 'no-hub' }, 404, 'Warehouse was not found.'],
      [
        'a refusal',
        { kind: 'refused', refusal: { ok: false, status: 409, message: 'why' } },
        409,
        'why',
      ],
      [
        'a fault',
        null,
        503,
        'Could not record this change in the audit trail, so it was not applied.',
      ],
    ])('turns %s into its status', async (_case, answer, status, message) => {
      repository.createSlot.mockResolvedValue(answer);
      repository.updateSlot.mockResolvedValue(answer);

      expect(await service.createSlot(staff, slotDto())).toEqual({ ok: false, status, message });
      expect(await service.updateSlot(staff, 'slot-1', {})).toEqual({
        ok: false,
        status,
        message,
      });
    });

    it('logs and answers 500 when the repository throws', async () => {
      repository.createSlot.mockRejectedValue(new Error('boom'));
      repository.updateSlot.mockRejectedValue(new Error('boom'));

      expect(await service.createSlot(staff, slotDto())).toMatchObject({ status: 500 });
      expect(await service.updateSlot(staff, 'slot-1', {})).toMatchObject({ status: 500 });
      expect(logger.error).toHaveBeenCalledTimes(2);
    });

    it('writes nothing for an account that is no longer active', async () => {
      const refusal = { ok: false, status: 403, message: 'no' };
      authService.resolveActiveUserId.mockResolvedValue(refusal);

      expect(await service.createSlot(staff, slotDto())).toEqual(refusal);
      expect(await service.updateSlot(staff, 'slot-1', {})).toEqual(refusal);
      expect(repository.createSlot).not.toHaveBeenCalled();
      expect(repository.updateSlot).not.toHaveBeenCalled();
    });

    describe('changing one', () => {
      const sentFor = async (body: Record<string, unknown>) => {
        await service.updateSlot(staff, 'slot-1', body);
        return repository.updateSlot.mock.calls[0][1] as object;
      };
      const refusalFor = async (body: Record<string, unknown>, current = {}) => {
        await service.updateSlot(staff, 'slot-1', body);
        const refuse = repository.updateSlot.mock.calls[0][2] as RefuseChange<SlotWithOrders>;
        return refuse(slotRow(current));
      };

      it('sends only what was asked for', async () => {
        // An edit that filled in the rest would switch cold transport off and the slot back on.
        expect(await sentFor({ capacity: 5 })).toEqual({ capacity: 5 });
      });

      it('sends every field that was asked for', async () => {
        const everything = {
          warehouseId: 'wh-2',
          labelEn: 'Evening',
          labelBn: 'সন্ধ্যা',
          startMinute: 0,
          endMinute: 60,
          daysOfWeek: [5],
          capacity: 1,
          cutoffMinutes: 0,
          supportsPerishable: false,
          isActive: false,
          sortOrder: 0,
        };

        expect(await sentFor(everything)).toEqual(everything);
      });

      it('clears the Bangla label on null, and leaves alone what cannot be empty', async () => {
        const nothing = {
          labelBn: null,
          cutoffMinutes: null,
          supportsPerishable: null,
          isActive: null,
          sortOrder: null,
        };

        expect(await sentFor(nothing)).toEqual({ labelBn: null });
      });

      it('checks a new end against the start already stored', async () => {
        expect(await refusalFor({ endMinute: 500 })).toMatchObject({
          status: 400,
          message: 'A delivery window must end after it starts.',
        });
      });

      it('checks a new start against the cutoff already stored', async () => {
        expect(await refusalFor({ startMinute: 100 })).toMatchObject({
          status: 400,
          message:
            'The cutoff is longer than the time before the window opens, so it could never be booked.',
        });
      });

      it.each([
        ['time', { startMinute: 600 }],
        ['end', { endMinute: 700 }],
        ['days', { daysOfWeek: [1] }],
        ['hub', { warehouseId: 'wh-2' }],
        ['cold transport', { supportsPerishable: false }],
      ])('refuses to change its %s while orders wait for it', async (_case, body) => {
        expect(await refusalFor(body, { openOrders: 2 })).toMatchObject({
          status: 409,
          message:
            'Orders still to deliver in this slot: 2. Its time, days, hub and cold transport cannot change until they are done. Switch it off and add another slot instead.',
        });
      });

      it('lets its capacity, cutoff, labels, place and switch change with orders waiting', async () => {
        const body = {
          capacity: 1,
          cutoffMinutes: 0,
          labelEn: 'New',
          labelBn: null,
          sortOrder: 9,
          isActive: false,
        };

        expect(await refusalFor(body, { openOrders: 2 })).toBeNull();
      });

      it('keeps both sides of the change in the audit row', async () => {
        await service.updateSlot(staff, 'slot-1', {});
        const audit = repository.updateSlot.mock.calls[0][3] as AuditBuilder<DeliverySlot>;

        expect(audit(slotRow(), slotRow({ capacity: 5 }))).toMatchObject({
          actorId: 'user-1',
          actorEmail: 'ops@barakahbazaar.com.bd',
          actorRole: 'OPS',
          action: 'delivery_slot.updated',
          entityType: 'DeliverySlot',
          entityId: 'slot-1',
          before: { capacity: 20 },
          after: { capacity: 5 },
        });
      });

      it('has no before in the audit row of a new one', async () => {
        await service.createSlot(staff, slotDto());
        const audit = repository.createSlot.mock.calls[0][1] as AuditBuilder<DeliverySlot>;

        expect(audit(null, slotRow())).toMatchObject({
          action: 'delivery_slot.created',
          before: undefined,
          after: { id: 'slot-1' },
        });
      });
    });

    it('lists every window', async () => {
      repository.findAllSlots.mockResolvedValue([slotRow({ openOrders: 4 })]);

      const result = await service.listSlots();

      expect(result.ok && result.data[0]).toMatchObject({
        id: 'slot-1',
        startMinute: 540,
        capacity: 20,
        supportsPerishable: true,
        openOrders: 4,
      });
    });

    it('reports 503 when the windows cannot be read', async () => {
      repository.findAllSlots.mockResolvedValue(null);

      expect((await service.listSlots()).ok).toBe(false);
    });
  });
});
