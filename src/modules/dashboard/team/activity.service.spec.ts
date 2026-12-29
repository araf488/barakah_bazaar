import { PinoLogger } from 'nestjs-pino';
import { createMockLogger } from '../../../../test/support/mocks';
import { RecordNamesRepository } from '../../admin/record-names.repository';
import { decodeCursor } from './activity-cursor';
import { ActivityRepository } from './activity.repository';
import { ActivityService } from './activity.service';

const ACTOR = '7d3f3f0e-6f0a-4c53-9f0e-0c9a4b6f3a11';
const rowId = (n: number): string => `00000000-0000-4000-8000-00000000000${n}`;

describe('ActivityService', () => {
  let repository: { findPage: jest.Mock };
  let recordNames: { findNames: jest.Mock };
  let logger: jest.Mocked<PinoLogger>;
  let service: ActivityService;

  const row = (n: number, overrides = {}): object => ({
    id: rowId(n),
    source: 'stock',
    at: new Date(`2026-12-28T02:3${n}:00.000Z`),
    actorId: ACTOR,
    actorName: 'Rahim Uddin',
    action: 'stock.receipt',
    targetType: 'ProductVariant',
    targetId: 'variant-1',
    quantity: 40,
    ...overrides,
  });

  beforeEach(() => {
    repository = { findPage: jest.fn().mockResolvedValue([]) };
    recordNames = { findNames: jest.fn().mockResolvedValue(new Map()) };
    logger = createMockLogger();
    service = new ActivityService(
      repository as unknown as ActivityRepository,
      recordNames as unknown as RecordNamesRepository,
      logger,
    );
  });

  it('points a row at what its target leads to, by name', async () => {
    repository.findPage.mockResolvedValue([row(1)]);
    recordNames.findNames.mockResolvedValue(
      new Map([['variant-1', { type: 'Product', id: 'product-1', label: 'Miniket Rice, 5 kg' }]]),
    );

    await expect(service.getFeed({ limit: 30 })).resolves.toEqual({
      ok: true,
      data: {
        items: [
          {
            id: rowId(1),
            source: 'stock',
            at: '2026-12-28T02:31:00.000Z',
            actorId: ACTOR,
            actorName: 'Rahim Uddin',
            action: 'stock.receipt',
            targetType: 'Product',
            targetId: 'product-1',
            targetLabel: 'Miniket Rice, 5 kg',
            quantity: 40,
          },
        ],
        nextCursor: null,
      },
    });
  });

  it.each([
    ['is gone', 'variant-1'],
    ['never was', null],
  ])('keeps the row, without a name, when its target %s', async (_case, targetId) => {
    repository.findPage.mockResolvedValue([row(1, { targetId })]);

    await expect(service.getFeed({ limit: 30 })).resolves.toMatchObject({
      data: { items: [{ targetType: 'ProductVariant', targetId, targetLabel: null }] },
    });
  });

  it('asks for one row more than the page, and points the cursor at the last one shown', async () => {
    repository.findPage.mockResolvedValue([row(3), row(2), row(1)]);

    const page = await service.getFeed({ limit: 2 });

    expect(repository.findPage).toHaveBeenCalledWith({ after: null, actorId: null, kind: null }, 3);
    expect(page).toMatchObject({ data: { items: [{ id: rowId(3) }, { id: rowId(2) }] } });
    expect(page.ok && decodeCursor(page.data.nextCursor ?? '')).toEqual({
      at: new Date('2026-12-28T02:32:00.000Z'),
      source: 'stock',
      id: rowId(2),
    });
    expect(recordNames.findNames.mock.calls[0][0]).toHaveLength(2);
  });

  it('gives no cursor when the last page is exactly full', async () => {
    repository.findPage.mockResolvedValue([row(2), row(1)]);

    await expect(service.getFeed({ limit: 2 })).resolves.toMatchObject({
      data: { nextCursor: null },
    });
  });

  it('passes the filters and the place on', async () => {
    const cursor = Buffer.from(`2026-12-28T02:30:00.000Z|audit|${rowId(1)}`).toString('base64url');

    await service.getFeed({ cursor, limit: 10, actorId: ACTOR, kind: 'orders' });

    expect(repository.findPage).toHaveBeenCalledWith(
      {
        after: { at: new Date('2026-12-28T02:30:00.000Z'), source: 'audit', id: rowId(1) },
        actorId: ACTOR,
        kind: 'orders',
      },
      11,
    );
  });

  it.each(['', 'made-up'])('answers 400 to the unknown cursor "%s"', async (cursor) => {
    await expect(service.getFeed({ cursor, limit: 30 })).resolves.toEqual({
      ok: false,
      status: 400,
      message: 'That place in the activity list does not exist. Start again from the newest.',
    });
    expect(repository.findPage).not.toHaveBeenCalled();
  });

  it.each([
    ['the page', () => repository.findPage],
    ['the names', () => recordNames.findNames],
  ])('answers 503 when %s could not be read', async (_what, read) => {
    read().mockResolvedValue(null);

    await expect(service.getFeed({ limit: 30 })).resolves.toEqual({
      ok: false,
      status: 503,
      message: 'Could not load this part of the dashboard. Please try again.',
    });
  });

  it('turns an unexpected fault into a logged 500', async () => {
    repository.findPage.mockRejectedValue(new Error('boom'));

    await expect(service.getFeed({ limit: 30 })).resolves.toEqual({
      ok: false,
      status: 500,
      message: 'Something went wrong on our end. Please try again.',
    });
    expect(logger.error).toHaveBeenCalledTimes(1);
  });
});
