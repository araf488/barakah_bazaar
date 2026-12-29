import { HttpStatus } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { AuthenticatedUser } from '../../common/types/authenticated-user';
import { UserRole } from '../../infra/prisma/prisma-client';
import { createMockLogger } from '../../../test/support/mocks';
import { auditRowFixture } from '../../../test/support/admin-fixtures';
import { AdminAuditActions, AdminAuditEntities } from './admin.constants';
import { AuditContext, AuditLogService } from './audit-log.service';
import { AuditLogRepository } from './audit-log.repository';
import { AuditLogQueryDto } from './dto/audit-log.dto';
import { RecordNamesRepository } from './record-names.repository';

const actor: AuthenticatedUser = {
  userId: 'user-1',
  sessionId: 'session-1',
  email: 'ops@barakahbazaar.com.bd',
  role: UserRole.SUPER_ADMIN,
};

const context = (overrides: Partial<AuditContext> = {}): AuditContext => ({
  actor,
  actorId: 'user-1',
  action: AdminAuditActions.ProductPublished,
  entityType: AdminAuditEntities.Product,
  entityId: 'product-1',
  requestId: 'trace-1',
  ...overrides,
});

describe('AuditLogService', () => {
  let repository: { append: jest.Mock; findPage: jest.Mock };
  let recordNames: { findNames: jest.Mock };
  let logger: jest.Mocked<PinoLogger>;
  let service: AuditLogService;

  beforeEach(() => {
    repository = { append: jest.fn().mockResolvedValue(true), findPage: jest.fn() };
    logger = createMockLogger();
    recordNames = { findNames: jest.fn().mockResolvedValue(new Map()) };
    service = new AuditLogService(
      repository as unknown as AuditLogRepository,
      recordNames as unknown as RecordNamesRepository,
      logger,
    );
  });

  describe('record', () => {
    it('records the actor from the verified token, not from the caller', async () => {
      await service.record(context());

      expect(repository.append).toHaveBeenCalledWith(
        expect.objectContaining({
          actorId: 'user-1',
          actorEmail: 'ops@barakahbazaar.com.bd',
          actorRole: UserRole.SUPER_ADMIN,
        }),
      );
    });

    it('carries the request id so a log line ties back to the audit row', async () => {
      await service.record(context());

      expect(repository.append.mock.calls[0][0].requestId).toBe('trace-1');
    });

    it('serialises BigInt money, which a JSON column cannot hold', async () => {
      // Every price in this system is BigInt poysha; without this an audited price change
      // throws at write time.
      await service.record(
        context({ before: { pricePoysha: 125000n }, after: { pricePoysha: 99000n } }),
      );

      const written = repository.append.mock.calls[0][0];
      expect(written.before).toEqual({ pricePoysha: 125000 });
      expect(written.after).toEqual({ pricePoysha: 99000 });
    });

    it('stores an absent before/after as undefined rather than a null blob', async () => {
      await service.record(context());

      expect(repository.append.mock.calls[0][0].before).toBeUndefined();
      expect(repository.append.mock.calls[0][0].after).toBeUndefined();
    });

    it('records a missing actor email as null rather than dropping the entry', async () => {
      // AuthenticatedUser.email is mandatory; a phone-only account is '', not undefined.
      await service.record(
        context({
          actor: { userId: 'user-2', sessionId: 'session-1', email: '', role: UserRole.OPS },
        }),
      );

      expect(repository.append.mock.calls[0][0].actorEmail).toBeNull();
    });

    it('reports success', async () => {
      await expect(service.record(context())).resolves.toBe(true);
    });

    it('reports failure so the caller can refuse a money or permission write', async () => {
      repository.append.mockResolvedValue(false);

      await expect(service.record(context())).resolves.toBe(false);
    });

    it('logs loudly when the trail write failed — a silent gap is the one unacceptable failure', async () => {
      repository.append.mockResolvedValue(false);

      await service.record(context());

      expect(logger.error).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'product.published', entityId: 'product-1' }),
        'Audit trail write failed; the change it describes is NOT recorded',
      );
    });

    it('reports failure rather than throwing when the repository throws', async () => {
      repository.append.mockRejectedValue(new Error('unexpected'));

      await expect(service.record(context())).resolves.toBe(false);
    });
  });

  describe('listEntries', () => {
    /** The one entry of a page holding just this row. */
    const entryOf = async (row = auditRowFixture()) => {
      repository.findPage.mockResolvedValue({ items: [row], total: 1 });
      const result = await service.listEntries(new AuditLogQueryDto());
      return result.ok ? result.data.items[0] : result;
    };

    it('returns the mapped page', async () => {
      repository.findPage.mockResolvedValue({ items: [auditRowFixture()], total: 1 });
      recordNames.findNames.mockResolvedValue(
        new Map([['product-1', { type: 'Product', id: 'product-1', label: 'Miniket Rice' }]]),
      );

      await expect(service.listEntries(new AuditLogQueryDto())).resolves.toEqual({
        ok: true,
        data: {
          items: [
            {
              id: 'audit-1',
              actorId: 'user-1',
              actorName: 'Rahim Uddin',
              actorEmail: 'ops@barakahbazaar.com.bd',
              actorRole: 'SUPER_ADMIN',
              action: 'product.published',
              entityType: 'Product',
              entityId: 'product-1',
              targetType: 'Product',
              targetId: 'product-1',
              targetLabel: 'Miniket Rice',
              before: null,
              after: null,
              requestId: 'trace-1',
              createdAt: new Date('2026-08-30T00:00:00.000Z'),
            },
          ],
          meta: { page: 1, limit: 20, totalItems: 1, totalPages: 1, hasNextPage: false },
        },
      });
    });

    it('calls an actor with no name by their email', async () => {
      const row = auditRowFixture({
        actor: { fullName: null, email: 'rahim@barakahbazaar.com.bd' },
      });

      await expect(entryOf(row)).resolves.toMatchObject({
        actorName: 'rahim@barakahbazaar.com.bd',
      });
    });

    it('leads a pack to its product', async () => {
      recordNames.findNames.mockResolvedValue(
        new Map([['variant-1', { type: 'Product', id: 'product-1', label: 'Rice, 5 kg' }]]),
      );

      await expect(
        entryOf(auditRowFixture({ entityType: 'ProductVariant', entityId: 'variant-1' })),
      ).resolves.toMatchObject({
        entityType: 'ProductVariant',
        entityId: 'variant-1',
        targetType: 'Product',
        targetId: 'product-1',
        targetLabel: 'Rice, 5 kg',
      });
    });

    it.each([
      ['a payment', 'PaymentTransaction', { after: { orderId: 'order-1' } }, 'Order', 'order-1'],
      ['a new image', 'ProductImage', { after: { productId: 'p-1' } }, 'Product', 'p-1'],
      ['a removed image', 'ProductImage', { before: { productId: 'p-1' } }, 'Product', 'p-1'],
      ['a payment with no order kept', 'PaymentTransaction', { after: ['x'] }, 'Order', null],
      [
        'an image whose id is no text',
        'ProductImage',
        { after: { productId: 7 } },
        'Product',
        null,
      ],
    ])('names what %s belongs to', async (_what, entityType, sides, targetType, targetId) => {
      const row = auditRowFixture({ entityType, entityId: 'own-id', ...sides });

      await expect(entryOf(row)).resolves.toMatchObject({
        entityId: 'own-id',
        targetType,
        targetId,
        targetLabel: null,
      });
      expect(recordNames.findNames).toHaveBeenCalledWith([{ targetType, targetId }]);
    });

    it('still shows the log, without names, when the names could not be read', async () => {
      recordNames.findNames.mockResolvedValue(null);

      await expect(entryOf()).resolves.toMatchObject({
        action: 'product.published',
        targetId: 'product-1',
        targetLabel: null,
      });
    });

    it('returns an empty page rather than a 404 when nothing matches', async () => {
      repository.findPage.mockResolvedValue({ items: [], total: 0 });

      const result = await service.listEntries(new AuditLogQueryDto());

      expect(result.ok && result.data.items).toEqual([]);
    });

    it('answers 503 when the read failed', async () => {
      repository.findPage.mockResolvedValue(null);

      const result = await service.listEntries(new AuditLogQueryDto());

      expect(!result.ok && result.status).toBe(HttpStatus.SERVICE_UNAVAILABLE);
    });

    it('answers 500 and logs when the repository throws', async () => {
      const failure = new Error('unexpected');
      repository.findPage.mockRejectedValue(failure);

      const result = await service.listEntries(new AuditLogQueryDto());

      expect(!result.ok && result.status).toBe(HttpStatus.INTERNAL_SERVER_ERROR);
      expect(logger.error).toHaveBeenCalledWith(
        expect.objectContaining({ err: failure }),
        'Exception occurred in AuditLogService.listEntries',
      );
    });
  });
});
