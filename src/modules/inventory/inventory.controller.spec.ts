import { HttpStatus, RequestMethod, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { MetadataKeys } from '../../common/constants/app.constants';
import { AuthenticatedUser } from '../../common/types/authenticated-user';
import { StockMovementReason, UserRole } from '../../infra/prisma/prisma-client';
import { createMockLogger } from '../../../test/support/mocks';
import { AdjustStockDto, ReceiveStockDto } from './dto/inventory.dto';
import { InventoryController } from './inventory.controller';
import { InventoryService } from './inventory.service';
import { WarehouseService } from './warehouse.service';

const staff: AuthenticatedUser = {
  userId: '11111111-1111-1111-1111-111111111111',
  sessionId: 'session-1',
  email: 'test@example.com',
  role: UserRole.WAREHOUSE,
};

const HUB_ID = '6a1f0c0e-3f0b-4c59-9d57-0d5a3b1c2e4f';
const VARIANT_ID = 'c0a8012e-7b1d-4e6a-8f3c-5d2b9a7e1f60';
const validReceipt = { warehouseId: HUB_ID, variantId: VARIANT_ID, quantity: 100 };
const validAdjust = {
  warehouseId: HUB_ID,
  variantId: VARIANT_ID,
  delta: -3,
  reason: StockMovementReason.DAMAGE,
  note: 'Crushed in transit',
};

describe('InventoryController', () => {
  let inventoryService: Record<string, jest.Mock>;
  let warehouseService: Record<string, jest.Mock>;
  let controller: InventoryController;

  beforeEach(() => {
    inventoryService = {
      receiveStock: jest.fn().mockResolvedValue({ ok: true, data: { id: 'mv-1' } }),
      adjustStock: jest.fn().mockResolvedValue({ ok: true, data: { variantId: 'var-1' } }),
    };
    warehouseService = {
      listWarehouses: jest.fn().mockResolvedValue({ ok: true, data: [] }),
      createWarehouse: jest.fn().mockResolvedValue({ ok: true, data: { id: 'wh-1' } }),
      updateWarehouse: jest.fn().mockResolvedValue({ ok: true, data: { id: 'wh-1' } }),
      deactivateWarehouse: jest.fn().mockResolvedValue({ ok: true, data: { id: 'wh-1' } }),
      reactivateWarehouse: jest.fn().mockResolvedValue({ ok: true, data: { id: 'wh-1' } }),
    };
    controller = new InventoryController(
      inventoryService as unknown as InventoryService,
      warehouseService as unknown as WarehouseService,
      createMockLogger(),
    );
  });

  describe('warehouse lifecycle roles', () => {
    const reflector = new Reflector();
    const methodRoles = (method: keyof InventoryController) =>
      reflector.get<string[] | undefined>(
        MetadataKeys.Roles,
        InventoryController.prototype[method],
      );

    it.each([
      'createWarehouse',
      'updateWarehouse',
      'deactivateWarehouse',
      'reactivateWarehouse',
    ] as const)('%s carries no method-level Roles metadata', (method) => {
      expect(methodRoles(method)).toBeUndefined();
    });

    it('lets OPS read the hub list, and only that', () => {
      expect(methodRoles('listWarehouses')).toEqual(['SUPER_ADMIN', 'WAREHOUSE', 'OPS']);
      expect(methodRoles('receive')).toBeUndefined();
      expect(methodRoles('adjust')).toBeUndefined();
    });

    it('keeps the class-level roles at SUPER_ADMIN and WAREHOUSE', () => {
      expect(reflector.get(MetadataKeys.Roles, InventoryController)).toEqual([
        'SUPER_ADMIN',
        'WAREHOUSE',
      ]);
    });

    it('passes the remaining active hub count through on deactivation', async () => {
      warehouseService.deactivateWarehouse.mockResolvedValue({
        ok: true,
        data: { id: 'wh-1', activeWarehousesRemaining: 2 },
      });

      const result = await controller.deactivateWarehouse(
        staff,
        '11111111-1111-1111-1111-111111111111',
      );

      expect(result).toEqual({ id: 'wh-1', activeWarehousesRemaining: 2 });
    });

    it('routes PATCH warehouses/:id/reactivate with 200', () => {
      const handler = InventoryController.prototype.reactivateWarehouse;

      expect(Reflect.getMetadata('path', handler)).toBe('warehouses/:id/reactivate');
      expect(Reflect.getMetadata('method', handler)).toBe(RequestMethod.PATCH);
      expect(Reflect.getMetadata('__httpCode__', handler)).toBe(200);
    });

    it('reactivates for the verified caller and passes the active count through', async () => {
      warehouseService.reactivateWarehouse.mockResolvedValue({
        ok: true,
        data: { id: 'wh-1', isActive: true, activeWarehousesRemaining: 3 },
      });

      const result = await controller.reactivateWarehouse(staff, 'wh-1');

      expect(result).toEqual({ id: 'wh-1', isActive: true, activeWarehousesRemaining: 3 });
      expect(warehouseService.reactivateWarehouse).toHaveBeenCalledWith(staff, 'wh-1');
    });

    it('surfaces a missing hub on reactivation as 404', async () => {
      warehouseService.reactivateWarehouse.mockResolvedValue({
        ok: false,
        status: HttpStatus.NOT_FOUND,
        message: 'Warehouse was not found.',
      });

      await expect(controller.reactivateWarehouse(staff, 'wh-9')).rejects.toMatchObject({
        status: 404,
        message: 'Warehouse was not found.',
      });
    });

    it('refuses a reactivation with no verified caller', async () => {
      await expect(controller.reactivateWarehouse(undefined, 'wh-1')).rejects.toThrow(
        UnauthorizedException,
      );
      expect(warehouseService.reactivateWarehouse).not.toHaveBeenCalled();
    });

    it('surfaces the last cold-capable hub conflict on deactivation', async () => {
      warehouseService.deactivateWarehouse.mockResolvedValue({
        ok: false,
        status: HttpStatus.CONFLICT,
        message:
          'This is the only active hub that can store CHILLED items. Open or reactivate another CHILLED-capable hub first.',
      });

      await expect(controller.deactivateWarehouse(staff, 'wh-1')).rejects.toMatchObject({
        status: 409,
        message:
          'This is the only active hub that can store CHILLED items. Open or reactivate another CHILLED-capable hub first.',
      });
    });
  });

  describe('routing', () => {
    it('books a receipt for the verified caller', async () => {
      const dto = Object.assign(new ReceiveStockDto(), validReceipt);

      await controller.receive(staff, dto);

      expect(inventoryService.receiveStock).toHaveBeenCalledWith(staff, dto);
    });

    it('refuses a receipt with no verified caller', async () => {
      const dto = Object.assign(new ReceiveStockDto(), validReceipt);

      await expect(controller.receive(undefined, dto)).rejects.toThrow(UnauthorizedException);
      expect(inventoryService.receiveStock).not.toHaveBeenCalled();
    });

    it('surfaces the reserved-stock conflict', async () => {
      inventoryService.adjustStock.mockResolvedValue({
        ok: false,
        status: HttpStatus.CONFLICT,
        message:
          '5 of the 20 units on hand are reserved for open orders and cannot be removed until those are sent or cancelled.',
      });

      await expect(
        controller.adjust(staff, Object.assign(new AdjustStockDto(), validAdjust)),
      ).rejects.toThrow(
        '5 of the 20 units on hand are reserved for open orders and cannot be removed until those are sent or cancelled.',
      );
    });
  });

  describe('ReceiveStockDto validation', () => {
    it('accepts a valid receipt', async () => {
      await expect(validate(plainToInstance(ReceiveStockDto, validReceipt))).resolves.toEqual([]);
    });

    it.each([
      ['zero', 0],
      ['negative', -5],
    ])('rejects a %s quantity — a receipt adds stock', async (_label, quantity) => {
      const errors = await validate(
        plainToInstance(ReceiveStockDto, { ...validReceipt, quantity }),
      );

      expect(errors).not.toEqual([]);
    });

    it('rejects a fractional quantity', async () => {
      const errors = await validate(
        plainToInstance(ReceiveStockDto, { ...validReceipt, quantity: 2.5 }),
      );

      expect(errors).not.toEqual([]);
    });

    it('rejects an implausibly large quantity, which is usually a typo', async () => {
      const errors = await validate(
        plainToInstance(ReceiveStockDto, { ...validReceipt, quantity: 9_000_000 }),
      );

      expect(errors).not.toEqual([]);
    });

    it.each([
      ['warehouseId', 'wh-1'],
      ['variantId', 'var-1'],
      ['unitCostPoysha', -1],
      ['unitCostPoysha', 100_000_001],
    ])('refuses a %s of %s', async (property, value) => {
      const errors = await validate(
        plainToInstance(ReceiveStockDto, { ...validReceipt, [property]: value }),
      );

      expect(errors.map((error) => error.property)).toEqual([property]);
    });

    it('rejects a non-ISO expiry', async () => {
      const errors = await validate(
        plainToInstance(ReceiveStockDto, { ...validReceipt, expiresAt: '31-12-2026' }),
      );

      expect(errors).not.toEqual([]);
    });
  });

  describe('AdjustStockDto validation', () => {
    it('accepts a valid adjustment', async () => {
      await expect(validate(plainToInstance(AdjustStockDto, validAdjust))).resolves.toEqual([]);
    });

    it('requires a note — an unexplained adjustment is indistinguishable from theft', async () => {
      const payload: Record<string, unknown> = { ...validAdjust };
      delete payload.note;

      const errors = await validate(plainToInstance(AdjustStockDto, payload));

      expect(errors.map((error) => error.property)).toContain('note');
    });

    it('rejects a whitespace-only note', async () => {
      const errors = await validate(
        plainToInstance(AdjustStockDto, { ...validAdjust, note: '   ' }),
      );

      expect(errors).not.toEqual([]);
    });

    it.each(['ADJUSTMENT', 'DAMAGE', 'EXPIRY', 'RETURN'])(
      'accepts the reason %s',
      async (reason) => {
        await expect(
          validate(plainToInstance(AdjustStockDto, { ...validAdjust, reason })),
        ).resolves.toEqual([]);
      },
    );

    it.each([
      ['reason', 'BECAUSE'],
      ['reason', 'SALE'],
      ['reason', 'RECEIPT'],
      ['reason', 'RESERVATION'],
      ['delta', 0],
      ['delta', 1.5],
      ['warehouseId', 'wh-1'],
      ['variantId', 'var-1'],
    ])('refuses a %s of %s', async (property, value) => {
      const errors = await validate(
        plainToInstance(AdjustStockDto, { ...validAdjust, [property]: value }),
      );

      expect(errors.map((error) => error.property)).toEqual([property]);
    });

    it('allows a negative delta, which is the common case', async () => {
      await expect(
        validate(plainToInstance(AdjustStockDto, { ...validAdjust, delta: -1 })),
      ).resolves.toEqual([]);
    });
  });
});
